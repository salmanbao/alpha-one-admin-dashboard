"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";

type AttributionModelId = "last-touch" | "first-touch" | "linear" | "time-decay" | "position-based";

interface PartnerAttribution {
  id: string;
  initials: string;
  name: string;
  handle: string;
  tier: "Platinum Institutional" | "VIP Hedge" | "Gold Affiliate";
  conversions: number;
  firstTouch: number;
  lastTouch: number;
  linear: number;
  timeDecay: number;
  positionBased: number;
  deltaLabel: string;
  positiveDelta: boolean;
  recommendedModel: string;
  flag?: string;
}

const PARTNERS: PartnerAttribution[] = [
  {
    id: "AFF-77209",
    initials: "AC",
    name: "Alpha Capital Media",
    handle: "@alphacap",
    tier: "Platinum Institutional",
    conversions: 892,
    firstTouch: 480000,
    lastTouch: 560000,
    linear: 515000,
    timeDecay: 542000,
    positionBased: 528000,
    deltaLabel: "+$80,000 (+16.7%)",
    positiveDelta: true,
    recommendedModel: "Position-Based (40/20/40)",
  },
  {
    id: "AFF-64102",
    initials: "LT",
    name: "London Trading Desk",
    handle: "@londondesk",
    tier: "VIP Hedge",
    conversions: 645,
    firstTouch: 390000,
    lastTouch: 340000,
    linear: 362000,
    timeDecay: 351000,
    positionBased: 368000,
    deltaLabel: "-$50,000 (-12.8%)",
    positiveDelta: false,
    recommendedModel: "Position-Based (40/20/40)",
  },
  {
    id: "AFF-51820",
    initials: "AF",
    name: "Apex Forex Reviews",
    handle: "@apexforex",
    tier: "Gold Affiliate",
    conversions: 512,
    firstTouch: 210000,
    lastTouch: 310000,
    linear: 258000,
    timeDecay: 289000,
    positionBased: 262000,
    deltaLabel: "+$100,000 (+47.6%)",
    positiveDelta: true,
    recommendedModel: "Time-Decay (7d)",
    flag: "High Arbitrage",
  },
  {
    id: "AFF-49014",
    initials: "SS",
    name: "Scalper Syndicate",
    handle: "@scalpersyn",
    tier: "VIP Hedge",
    conversions: 420,
    firstTouch: 290000,
    lastTouch: 245000,
    linear: 265000,
    timeDecay: 252000,
    positionBased: 270000,
    deltaLabel: "-$45,000 (-15.5%)",
    positiveDelta: false,
    recommendedModel: "Position-Based (40/20/40)",
  },
  {
    id: "AFF-38192",
    initials: "PM",
    name: "PipMasters Academy",
    handle: "@pipmasters",
    tier: "Gold Affiliate",
    conversions: 315,
    firstTouch: 185000,
    lastTouch: 140000,
    linear: 160000,
    timeDecay: 148000,
    positionBased: 166000,
    deltaLabel: "-$45,000 (-24.3%)",
    positiveDelta: false,
    recommendedModel: "First-Touch Protected",
    flag: "High Attrition Risk",
  },
  {
    id: "AFF-29840",
    initials: "FA",
    name: "FX Algo Labs",
    handle: "@fxalgolabs",
    tier: "Platinum Institutional",
    conversions: 280,
    firstTouch: 145000,
    lastTouch: 190000,
    linear: 168000,
    timeDecay: 181000,
    positionBased: 169000,
    deltaLabel: "+$45,000 (+31.0%)",
    positiveDelta: true,
    recommendedModel: "Position-Based (40/20/40)",
  },
];

const MODEL_STATS: Record<
  AttributionModelId,
  { name: string; totalRevenue: string; variance: string; riskPartners: string; gaining: string; losing: string }
> = {
  "last-touch": {
    name: "Last-Touch Model",
    totalRevenue: "$1,842,590.00",
    variance: "+$48,200.00 (+2.7%)",
    riskPartners: "14 Partners",
    gaining: "38 Affiliates",
    losing: "29 Affiliates",
  },
  "first-touch": {
    name: "First-Touch Model",
    totalRevenue: "$1,794,390.00",
    variance: "Baseline (0.0%)",
    riskPartners: "11 Partners",
    gaining: "29 Affiliates",
    losing: "38 Affiliates",
  },
  linear: {
    name: "Linear Split",
    totalRevenue: "$1,818,440.00",
    variance: "+$24,050.00 (+1.3%)",
    riskPartners: "5 Partners",
    gaining: "33 Affiliates",
    losing: "34 Affiliates",
  },
  "time-decay": {
    name: "Time-Decay (7d)",
    totalRevenue: "$1,831,200.00",
    variance: "+$36,810.00 (+2.1%)",
    riskPartners: "8 Partners",
    gaining: "36 Affiliates",
    losing: "31 Affiliates",
  },
  "position-based": {
    name: "Position-Based (40/20/40)",
    totalRevenue: "$1,824,900.00",
    variance: "+$30,510.00 (+1.7%)",
    riskPartners: "2 Partners",
    gaining: "41 Affiliates",
    losing: "26 Affiliates",
  },
};

const DATE_RANGES = [
  { id: "30d", label: "Last 30 Days", span: "Apr 18, 2025 – May 18, 2025" },
  { id: "7d", label: "Last 7 Days", span: "May 11, 2025 – May 18, 2025" },
  { id: "90d", label: "Last 90 Days", span: "Feb 17, 2025 – May 18, 2025" },
];

export function CookieAttributionStitchPage() {
  const [so0, setSo0] = React.useState(false);
  const [so1, setSo1] = React.useState(false);
  const [townhallOpen, setTownhallOpen] = React.useState(false);
  const [methodologyOpen, setMethodologyOpen] = React.useState(false);

  const [activeModel, setActiveModel] = React.useState<AttributionModelId>("last-touch");
  const [dateRangeIdx, setDateRangeIdx] = React.useState(0);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [tierFilter, setTierFilter] = React.useState("All Partner Tiers");
  const [page, setPage] = React.useState(1);
  const pageSize = 4;

  const [selectedPartner, setSelectedPartner] = React.useState<PartnerAttribution>(PARTNERS[0]);

  // Model parameter controls (so1)
  const [lookbackWindow, setLookbackWindow] = React.useState("30");
  const [gracePeriod, setGracePeriod] = React.useState(24);
  const [multiTier, setMultiTier] = React.useState(true);
  const [firstWeight, setFirstWeight] = React.useState(40);
  const [middleWeight, setMiddleWeight] = React.useState(20);
  const [lastWeight, setLastWeight] = React.useState(40);
  const [minThreshold, setMinThreshold] = React.useState("5");
  const [selfReferralGuard, setSelfReferralGuard] = React.useState(true);
  const [crossDeviceGraph, setCrossDeviceGraph] = React.useState(true);

  const [townhallDate, setTownhallDate] = React.useState("2025-05-25T15:00");
  const [townhallAgenda, setTownhallAgenda] = React.useState("Position-Based 40/20/40 migration & arbitrage clamping SLA review");

  useEscapeKey(so0, () => setSo0(false));
  useEscapeKey(so1, () => setSo1(false));
  useEscapeKey(townhallOpen, () => setTownhallOpen(false));

  const filteredPartners = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return PARTNERS.filter((p) => {
      const tierOk = tierFilter === "All Partner Tiers" || p.tier === tierFilter;
      const queryOk = !q || p.name.toLowerCase().includes(q) || p.handle.toLowerCase().includes(q) || p.tier.toLowerCase().includes(q);
      return tierOk && queryOk;
    });
  }, [searchQuery, tierFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredPartners.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedPartners = filteredPartners.slice((safePage - 1) * pageSize, safePage * pageSize);

  const weightSum = firstWeight + middleWeight + lastWeight;
  const activeStats = MODEL_STATS[activeModel];
  const currentRange = DATE_RANGES[dateRangeIdx];

  const handleExportCsv = (rows = filteredPartners, label = "cookie-attribution-model") => {
    exportToCsv(
      `${label}.csv`,
      rows.map((p) => ({
        id: p.id,
        partner: p.name,
        handle: p.handle,
        tier: p.tier,
        conversions: p.conversions,
        firstTouchUsd: p.firstTouch,
        lastTouchUsd: p.lastTouch,
        linearUsd: p.linear,
        timeDecayUsd: p.timeDecay,
        positionBasedUsd: p.positionBased,
        recommendedModel: p.recommendedModel,
      })),
    );
    recordAudit({
      action: "Exported cookie attribution CSV",
      entity: "attribution",
      summary: `Exported ${rows.length} partner attribution rows (${activeModel})`,
    });
    toast({ title: "Attribution CSV exported", description: `${rows.length} rows saved to ${label}.csv.` });
  };

  const handleCopyHash = async () => {
    const hash = "sha256:7f9b8c04e10a9942a8b2e33104102d";
    try {
      await navigator.clipboard?.writeText(hash);
    } catch {
      // ignore
    }
    toast({ title: "Audit hash copied", description: hash });
  };

  const handleOpenPartner = (partner: PartnerAttribution) => {
    setSelectedPartner(partner);
    setSo0(true);
  };

  const handleResetDefaults = () => {
    setLookbackWindow("30");
    setGracePeriod(24);
    setMultiTier(true);
    setFirstWeight(40);
    setMiddleWeight(20);
    setLastWeight(40);
    setMinThreshold("5");
    setSelfReferralGuard(true);
    setCrossDeviceGraph(true);
    toast({ title: "Parameters reset", description: "Restored production U-Shape (40/20/40) defaults." });
  };

  const handleSaveModelParams = () => {
    if (weightSum !== 100) {
      toast({ title: "Invalid weighting sum", description: `Weights sum to ${weightSum}%. Adjust First/Middle/Last to equal 100%.` });
      return;
    }
    setSo1(false);
    recordAudit({
      action: "Saved attribution model parameters",
      entity: "attribution-config",
      summary: `Lookback ${lookbackWindow}d, Grace ${gracePeriod}h, Position ${firstWeight}/${middleWeight}/${lastWeight}`,
    });
    toast({
      title: "Model parameters applied",
      description: `Saved ${lookbackWindow}d lookback and ${firstWeight}/${middleWeight}/${lastWeight} split.`,
    });
  };

  const handleScheduleTownhall = (e: React.FormEvent) => {
    e.preventDefault();
    setTownhallOpen(false);
    recordAudit({
      action: "Scheduled affiliate partner townhall",
      entity: "attribution",
      summary: `Scheduled townhall for ${townhallDate}: ${townhallAgenda}`,
    });
    toast({ title: "Partner townhall scheduled", description: `Invites queued for ${townhallDate.replace("T", " ")} UTC.` });
  };

  return (
    <>
      <div className="flex flex-col w-full">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-6">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2 text-[11px] font-semibold tracking-wider uppercase text-muted-foreground">
              <span>OPERATIONS CORE</span>
              <span>/</span>
              <span>GROWTH &amp; ECOSYSTEM</span>
              <span>/</span>
              <span>AFFILIATES</span>
              <span>/</span>
              <span className="text-primary font-bold">ATTRIBUTION ENGINE</span>
            </div>
            <div className="flex items-baseline gap-3 flex-wrap">
              <h1 className="font-headline text-3xl font-bold tracking-tight text-on-surface">Cookie Attribution Report</h1>
              <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-surface-container-high text-muted-foreground">MODEL_V4_PROD_REVISION_88c</span>
            </div>
            <p className="text-xs text-muted-foreground max-w-3xl leading-relaxed">
              First-touch vs. last-touch attribution comparative variance, multi-touch payout modeling, and revenue shift simulation across institutional
              affiliate tiers.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-surface-container text-[11px] font-mono text-on-surface-variant shadow-sm">
                <PortalIcon name="verified_user" className="text-[14px] text-primary" />
                <span className="font-bold">SEC 17a-4 / WORM</span>
                <span className="text-[9px] text-muted-foreground">#a8f9c2</span>
              </div>
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-surface-container text-[11px] font-medium text-muted-foreground shadow-sm">
                <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>
                <span>{activeStats.name.toUpperCase()}</span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-surface-container text-xs font-semibold text-on-surface-variant hover:bg-surface-container-high transition-colors shadow-sm cursor-pointer"
                id="toggle-settings-btn"
                onClick={() => setSo1(true)}
              >
                <PortalIcon name="tune" className="text-[16px]" />
                <span>Model Settings</span>
              </button>
              <button
                type="button"
                onClick={() => handleExportCsv(filteredPartners, "cookie-attribution-model")}
                className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-all shadow-md cursor-pointer"
              >
                <PortalIcon name="download" className="text-[16px]" />
                <span>Export Model CSV</span>
              </button>
            </div>
          </div>
        </div>

        <div className="bg-surface-container-low rounded-xl p-3.5 mb-6 flex flex-wrap items-center justify-between gap-4 shadow-sm">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setDateRangeIdx((i) => (i + 1) % DATE_RANGES.length)}
              className="flex items-center gap-2 px-3 py-1.5 bg-surface-container-lowest rounded-lg text-xs font-medium text-on-surface shadow-sm cursor-pointer hover:bg-surface-container transition-colors"
            >
              <PortalIcon name="calendar_today" className="text-[16px] text-primary" />
              <span className="font-semibold">{currentRange.label}</span>
              <span className="text-muted-foreground">({currentRange.span})</span>
              <PortalIcon name="expand_more" className="text-[14px] text-muted-foreground ms-1" />
            </button>
            <div className="h-4 w-px bg-surface-variant hidden sm:block"></div>
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="font-medium">Lookback Window:</span>
              <span className="px-2 py-0.5 rounded bg-surface-container font-mono text-[11px] text-on-surface font-semibold">
                {lookbackWindow} Days (Rolling)
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="font-medium">Direct Ingress Grace:</span>
              <span className="px-2 py-0.5 rounded bg-surface-container font-mono text-[11px] text-on-surface font-semibold">
                {gracePeriod} Hours
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-mono text-muted-foreground">AUDIT HASH:</span>
            <code className="text-[10px] font-mono bg-surface-container px-2 py-0.5 rounded text-on-surface-variant font-semibold">
              sha256:7f9b8c0...4102d
            </code>
            <button type="button" onClick={handleCopyHash} className="p-1 text-muted-foreground hover:text-on-surface transition-colors cursor-pointer" title="Copy Hash">
              <PortalIcon name="content_copy" className="text-[14px]" />
            </button>
          </div>
        </div>

        <div className="bg-surface-container-lowest rounded-xl p-5 mb-6 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-surface-container-low flex items-center justify-center text-primary">
                <PortalIcon name="account_tree" className="text-[18px]" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-on-surface font-headline tracking-tight">Active Attribution Model Simulation</h2>
                <p className="text-[11px] text-muted-foreground">
                  Switch dynamic attribution algorithms to re-weight gross pipeline conversion and calculate partner variance in real time.
                </p>
              </div>
            </div>
            <div className="relative">
              <button
                type="button"
                onClick={() => setMethodologyOpen((v) => !v)}
                className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-surface-container-low text-xs font-semibold text-muted-foreground hover:text-primary transition-colors cursor-pointer"
              >
                <PortalIcon name="info" className="text-[16px] text-primary" />
                <span>Methodology &amp; Rule Weighting</span>
              </button>
              {methodologyOpen && (
                <div className="absolute end-0 top-full mt-2 w-80 p-3.5 bg-surface-container-lowest rounded-xl shadow-xl z-30 border border-surface-container">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-xs font-bold font-headline text-on-surface">Model Definitions</h3>
                    <button type="button" onClick={() => setMethodologyOpen(false)} className="text-muted-foreground hover:text-on-surface cursor-pointer">
                      <PortalIcon name="close" className="text-[14px]" />
                    </button>
                  </div>
                  <ul className="text-[11px] text-muted-foreground space-y-1.5 leading-snug">
                    <li>
                      <strong className="text-on-surface">First-Touch:</strong> 100% credit to the discovery campaign introducing the trader.
                    </li>
                    <li>
                      <strong className="text-on-surface">Last-Touch:</strong> 100% credit to the closing touchpoint prior to fee settlement.
                    </li>
                    <li>
                      <strong className="text-on-surface">Linear:</strong> Disperses 1/N fractional weighting uniformly across cookie pings.
                    </li>
                    <li>
                      <strong className="text-on-surface">Time-Decay:</strong> Exponential 7-day half-life decay function.
                    </li>
                    <li>
                      <strong className="text-on-surface">Position-Based ({firstWeight}/{middleWeight}/{lastWeight}):</strong> U-Shape discovery,
                      nurture, and closure split.
                    </li>
                  </ul>
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-3 pt-2" id="attribution-models-group">
            {(
              [
                {
                  id: "last-touch",
                  badge: "ACTIVE PROD",
                  title: "Last-Touch Model",
                  desc: "100% allocation to the final affiliate ingress touchpoint prior to evaluation purchase.",
                  formula: "W_last = 1.0",
                },
                {
                  id: "first-touch",
                  badge: "DISCOVERY",
                  title: "First-Touch Model",
                  desc: "100% allocation to original top-of-funnel ingress channel bringing trader to domain.",
                  formula: "W_first = 1.0",
                },
                {
                  id: "linear",
                  badge: "EQUAL WEIGHT",
                  title: "Linear Split",
                  desc: "Equally balances multi-touch credit across each authenticated cookie timestamp.",
                  formula: "W_i = 1 / N",
                },
                {
                  id: "time-decay",
                  badge: "7D RECENCY",
                  title: "Time-Decay (7d)",
                  desc: "Exponentially weights touchpoints based on exponential 7-day half-life proximity.",
                  formula: "2^(-t/7) / Σ",
                },
                {
                  id: "position-based",
                  badge: "RECOMMENDED",
                  title: `Position-Based (${firstWeight}/${middleWeight}/${lastWeight})`,
                  desc: `${firstWeight}% first discovery, ${lastWeight}% closing conversion, ${middleWeight}% shared mid-funnel.`,
                  formula: `${(firstWeight / 100).toFixed(1)} / ${(middleWeight / 100).toFixed(1)} / ${(lastWeight / 100).toFixed(1)}`,
                },
              ] as const
            ).map((m) => {
              const selected = activeModel === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setActiveModel(m.id);
                    toast({ title: `Simulated ${m.title}`, description: `Recomputed variance metrics for ${m.title}.` });
                  }}
                  className={`text-left cursor-pointer p-3.5 rounded-xl transition-all relative shadow-sm hover:shadow-md ${
                    selected ? "bg-surface-container-low/90 ring-2 ring-primary" : "bg-surface-container-lowest hover:bg-surface-container-low/50"
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span
                      className={`text-[9px] font-bold tracking-wider uppercase px-2 py-0.5 rounded-full ${
                        selected
                          ? "bg-primary text-primary-foreground"
                          : m.id === "position-based"
                            ? "bg-tertiary-container text-on-tertiary-container"
                            : "bg-surface-container text-muted-foreground"
                      }`}
                    >
                      {m.badge}
                    </span>
                    <PortalIcon
                      name={selected ? "radio_button_checked" : "radio_button_unchecked"}
                      className={`text-[18px] ${selected ? "text-primary" : "text-muted-foreground"}`}
                      fill={selected}
                    />
                  </div>
                  <div className="text-xs font-bold text-on-surface">{m.title}</div>
                  <div className="text-[11px] text-muted-foreground mt-1 leading-snug">{m.desc}</div>
                  <div className="mt-3 pt-2 flex items-center justify-between text-[10px] font-mono text-muted-foreground">
                    <span>Formula</span>
                    <span className={`font-bold ${m.id === "position-based" || selected ? "text-primary" : "text-on-surface"}`}>{m.formula}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <div className="bg-surface-container-lowest p-5 rounded-xl shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Total Attributed Revenue</span>
              <PortalIcon name="payments" className="text-[18px] text-primary" />
            </div>
            <div className="my-3">
              <div className="text-2xl font-bold font-mono text-on-surface tracking-tight" id="kpi-total-revenue">
                {activeStats.totalRevenue}
              </div>
              <div className="flex items-center gap-1.5 mt-1.5">
                <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-primary px-2 py-0.5 rounded-full bg-primary-fixed/30">
                  <PortalIcon name="trending_up" className="text-[12px]" />
                  {activeStats.variance}
                </span>
                <span className="text-[11px] text-muted-foreground">vs. First-Touch</span>
              </div>
            </div>
            <div className="pt-2 text-[11px] text-muted-foreground flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
              <span>Based on 3,428 qualified challenge orders</span>
            </div>
          </div>

          <div className="bg-surface-container-lowest p-5 rounded-xl shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Payout Discrepancy Risk</span>
              <PortalIcon name="warning" className="text-[18px] text-tertiary" />
            </div>
            <div className="my-3">
              <div className="text-2xl font-bold font-mono text-on-surface tracking-tight">{activeStats.riskPartners}</div>
              <div className="flex items-center gap-1.5 mt-1.5">
                <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-tertiary px-2 py-0.5 rounded-full bg-tertiary-fixed/40">
                  <PortalIcon name="priority_high" className="text-[12px]" />
                  High Variance (&gt;10%)
                </span>
              </div>
            </div>
            <div className="pt-2 text-[11px] text-muted-foreground flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-tertiary"></span>
              <span>Model: {activeStats.name}</span>
            </div>
          </div>

          <div className="bg-surface-container-lowest p-5 rounded-xl shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Affiliates Gaining</span>
              <PortalIcon name="north_east" className="text-[18px] text-primary" />
            </div>
            <div className="my-3">
              <div className="text-2xl font-bold font-mono text-on-surface tracking-tight">{activeStats.gaining}</div>
              <div className="flex items-center gap-1.5 mt-1.5">
                <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-primary px-2 py-0.5 rounded-full bg-primary-fixed/30">
                  +$114,350.00 Net Swing
                </span>
              </div>
            </div>
            <div className="pt-2 text-[11px] text-muted-foreground flex items-center gap-1.5">
              <PortalIcon name="arrow_upward" className="text-[13px] text-primary" />
              <span>Closers, review portals &amp; promo bots</span>
            </div>
          </div>

          <div className="bg-surface-container-lowest p-5 rounded-xl shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Affiliates Losing</span>
              <PortalIcon name="south_east" className="text-[18px] text-error" />
            </div>
            <div className="my-3">
              <div className="text-2xl font-bold font-mono text-on-surface tracking-tight">{activeStats.losing}</div>
              <div className="flex items-center gap-1.5 mt-1.5">
                <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-error px-2 py-0.5 rounded-full bg-error-container">
                  -$66,150.00 Loss
                </span>
              </div>
            </div>
            <div className="pt-2 text-[11px] text-muted-foreground flex items-center gap-1.5">
              <PortalIcon name="arrow_downward" className="text-[13px] text-error" />
              <span>YouTubers, trading coaches &amp; discovery hubs</span>
            </div>
          </div>
        </div>

        <div className="bg-surface-container-lowest rounded-xl shadow-sm mb-6 overflow-hidden">
          <div className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex flex-col gap-1">
              <h2 className="text-base font-bold font-headline text-on-surface">Affiliate Multi-Model Ledger</h2>
              <span className="text-xs text-muted-foreground">Click any partner row to inspect touchpoint attribution audit trail.</span>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative w-64">
                <PortalIcon name="search" className="absolute start-3 top-1/2 -translate-y-1/2 text-[16px] text-outline" />
                <input
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPage(1);
                  }}
                  className="w-full bg-surface-container-low ps-9 pe-3 py-1.5 rounded-lg text-xs text-on-surface placeholder-tsc focus:outline-none focus:ring-1 focus:ring-primary"
                  id="partner-search-input"
                  placeholder="Filter partner, tier, or slug..."
                  type="text"
                />
              </div>
              <select
                value={tierFilter}
                onChange={(e) => {
                  setTierFilter(e.target.value);
                  setPage(1);
                }}
                className="bg-surface-container-low px-3 py-1.5 rounded-lg text-xs font-medium text-on-surface focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
              >
                <option>All Partner Tiers</option>
                <option>Platinum Institutional</option>
                <option>VIP Hedge</option>
                <option>Gold Affiliate</option>
              </select>
              <button
                type="button"
                onClick={() => handleExportCsv(filteredPartners, "affiliate-multi-model-ledger")}
                className="p-1.5 rounded-lg bg-surface-container-low text-muted-foreground hover:text-on-surface transition-colors cursor-pointer"
                title="Export Ledger"
              >
                <PortalIcon name="file_download" className="text-[18px]" />
              </button>
            </div>
          </div>

          <div className="w-full overflow-x-auto">
            <table className="w-full text-start border-collapse" id="attribution-table">
              <thead>
                <tr className="bg-surface-container-low/70 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                  <th className="py-3 px-5">Affiliate Partner</th>
                  <th className="py-3 px-4 text-end">Conversions</th>
                  <th className="py-3 px-4 text-end">First-Touch</th>
                  <th className="py-3 px-4 text-end">Last-Touch</th>
                  <th className="py-3 px-4 text-end">Linear (1/N)</th>
                  <th className="py-3 px-4 text-end">Time-Decay (7d)</th>
                  <th className="py-3 px-4 text-end">Delta (FT vs LT)</th>
                  <th className="py-3 px-4 text-center">Recommended Model</th>
                  <th className="py-3 px-5 text-end">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-container-low text-xs">
                {pagedPartners.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-muted-foreground">
                      No partners match current filters.{" "}
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery("");
                          setTierFilter("All Partner Tiers");
                        }}
                        className="text-primary font-semibold hover:underline cursor-pointer"
                      >
                        Reset Filters
                      </button>
                    </td>
                  </tr>
                ) : (
                  pagedPartners.map((partner) => (
                    <tr
                      key={partner.id}
                      className="hover:bg-surface-container-low/40 transition-colors partner-row cursor-pointer"
                      onClick={() => handleOpenPartner(partner)}
                    >
                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-3">
                          <div className="w-7 h-7 rounded-lg bg-primary-container/30 text-primary flex items-center justify-center font-bold text-xs">
                            {partner.initials}
                          </div>
                          <div className="flex flex-col">
                            <div className="font-bold text-on-surface flex items-center gap-1.5">
                              <span>{partner.name}</span>
                              <span className="text-[10px] font-mono text-muted-foreground">{partner.handle}</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] font-semibold text-primary uppercase">{partner.tier}</span>
                              {partner.flag && (
                                <span className="text-[9px] font-semibold px-1.5 py-0.2 rounded bg-tertiary-fixed/40 text-on-tertiary-fixed">
                                  {partner.flag}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-end font-mono font-medium text-on-surface">{partner.conversions}</td>
                      <td className="py-3.5 px-4 text-end font-mono text-muted-foreground">${partner.firstTouch.toLocaleString()}</td>
                      <td className="py-3.5 px-4 text-end font-mono font-bold text-on-surface">${partner.lastTouch.toLocaleString()}</td>
                      <td className="py-3.5 px-4 text-end font-mono text-muted-foreground">${partner.linear.toLocaleString()}</td>
                      <td className="py-3.5 px-4 text-end font-mono text-muted-foreground">${partner.timeDecay.toLocaleString()}</td>
                      <td className="py-3.5 px-4 text-end font-mono font-bold">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[11px] ${
                            partner.positiveDelta ? "bg-primary-fixed/40 text-primary" : "bg-error-container text-error"
                          }`}
                        >
                          {partner.deltaLabel}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-surface-container text-on-surface-variant">
                          {partner.recommendedModel}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-end">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenPartner(partner);
                          }}
                          className="px-2.5 py-1 rounded-md bg-surface-container-low text-[11px] font-semibold text-primary hover:bg-primary hover:text-primary-foreground transition-all cursor-pointer"
                        >
                          Audit Trail
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="p-4 bg-surface-container-low/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-muted-foreground">
            <div className="flex items-center gap-2">
              <span>
                Showing{" "}
                <strong className="text-on-surface">
                  {filteredPartners.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, filteredPartners.length)}
                </strong>{" "}
                of <strong className="text-on-surface">{filteredPartners.length}</strong> filtered institutional affiliates
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 rounded-md bg-surface-container-lowest text-on-surface text-xs font-semibold hover:bg-surface-container transition-colors shadow-sm disabled:opacity-50 cursor-pointer"
              >
                Previous
              </button>
              <div className="flex items-center gap-1 font-mono text-xs">
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setPage(n)}
                    className={`w-7 h-7 flex items-center justify-center rounded-md font-bold cursor-pointer ${
                      n === safePage ? "bg-primary text-primary-foreground" : "bg-surface-container-lowest text-on-surface hover:bg-surface-container"
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1.5 rounded-md bg-surface-container-lowest text-on-surface text-xs font-semibold hover:bg-surface-container transition-colors shadow-sm disabled:opacity-50 cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        </div>

        <div className="bg-surface-container-lowest rounded-xl p-6 mb-8 shadow-sm">
          <div className="flex flex-col md:flex-row md:items-center justify-between pb-4 gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-tertiary-container/30 text-tertiary flex items-center justify-center">
                <PortalIcon name="psychology" className="text-[24px]" />
              </div>
              <div>
                <span className="text-[10px] font-bold tracking-widest uppercase px-2 py-0.5 rounded bg-tertiary-fixed text-on-tertiary-fixed">
                  EXECUTIVE RISK ADVISORY
                </span>
                <h2 className="text-base font-bold font-headline text-on-surface mt-1">
                  Recommended Transition: Position-Based ({firstWeight}/{middleWeight}/{lastWeight}) Model
                </h2>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setTownhallOpen(true)}
                className="px-3.5 py-1.5 rounded-lg bg-surface-container-low text-xs font-bold text-on-surface hover:bg-surface-container transition-colors cursor-pointer"
              >
                Schedule Partner Townhall
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveModel("position-based");
                  toast({ title: "Transition impact simulated", description: "Switched simulation matrix to Position-Based (40/20/40)." });
                }}
                className="px-3.5 py-1.5 rounded-lg bg-primary text-xs font-bold text-primary-foreground hover:bg-primary/90 transition-all shadow-sm cursor-pointer"
              >
                Simulate Transition Impact
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
            <div className="p-4 rounded-xl bg-surface-container-low/60 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 text-error text-xs font-bold mb-1.5">
                  <PortalIcon name="trending_down" className="text-[16px]" />
                  <span>Top-of-Funnel Attrition Risk</span>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Educational creators (<strong className="text-on-surface">PipMasters Academy</strong>,{" "}
                  <strong className="text-on-surface">London Trading Desk</strong>) lose{" "}
                  <span className="font-mono text-error font-semibold">-$161,200/mo</span> under Last-Touch.
                </p>
              </div>
              <div className="mt-4 pt-3 flex items-center justify-between text-[11px] text-muted-foreground">
                <span>Partner Churn Hazard:</span>
                <span className="font-bold text-error">High (72% at risk)</span>
              </div>
            </div>
            <div className="p-4 rounded-xl bg-surface-container-low/60 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 text-tertiary text-xs font-bold mb-1.5">
                  <PortalIcon name="content_cut" className="text-[16px]" />
                  <span>Coupon &amp; Aggregator Arbitrage</span>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Promo extensions (<strong className="text-on-surface">Apex Forex Reviews</strong>) capture{" "}
                  <span className="font-mono text-tertiary font-semibold">+$100,000</span> via late-checkout cookie injection.
                </p>
              </div>
              <div className="mt-4 pt-3 flex items-center justify-between text-[11px] text-muted-foreground">
                <span>Arbitrage Factor:</span>
                <span className="font-bold text-tertiary">3.4x organic baseline</span>
              </div>
            </div>
            <div className="p-4 rounded-xl bg-surface-container-low/60 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 text-primary text-xs font-bold mb-1.5">
                  <PortalIcon name="balance" className="text-[16px]" />
                  <span>Equilibrium Modeling ({firstWeight}/{middleWeight}/{lastWeight})</span>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Balanced U-shape allocation reduces monthly payout disputes from <strong className="text-on-surface">14 down to 2</strong> partners.
                </p>
              </div>
              <div className="mt-4 pt-3 flex items-center justify-between text-[11px] text-muted-foreground">
                <span>Projected Dispute Reduction:</span>
                <span className="font-bold text-primary">-85.7%</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {townhallOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-inverse-surface/50 backdrop-blur-sm">
          <form onSubmit={handleScheduleTownhall} className="w-full max-w-md bg-surface-container-lowest rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-headline font-bold text-lg text-on-surface">Schedule Partner Townhall</h3>
              <button type="button" onClick={() => setTownhallOpen(false)} className="text-muted-foreground hover:text-on-surface cursor-pointer">
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-on-surface block mb-1">Session Date &amp; Time (UTC)</label>
                <input
                  type="datetime-local"
                  value={townhallDate}
                  onChange={(e) => setTownhallDate(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-surface-container-low text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
              <div>
                <label className="font-bold text-on-surface block mb-1">Briefing Agenda</label>
                <textarea
                  rows={3}
                  value={townhallAgenda}
                  onChange={(e) => setTownhallAgenda(e.target.value)}
                  className="w-full p-3 rounded-xl bg-surface-container-low text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setTownhallOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-muted-foreground hover:bg-surface-container cursor-pointer"
              >
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold cursor-pointer">
                Dispatch Calendar Invites
              </button>
            </div>
          </form>
        </div>
      )}

      {so0 && (
        <aside
          aria-labelledby="sheet-title"
          aria-modal="true"
          className="fixed end-0 top-0 bottom-0 w-full md:w-[700px] bg-surface-container-lowest shadow-2xl z-50 overflow-y-auto flex flex-col"
          id="attribution-sheet"
          role="dialog"
        >
          <div className="sticky top-0 bg-surface-container-lowest/95 backdrop-blur-md px-7 pt-6 pb-5 shadow-sm z-20">
            <div className="flex items-center justify-between pb-3">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-primary"></span>
                <span className="text-[11px] font-mono font-bold tracking-widest uppercase text-primary">
                  Attribution Audit // Partner Inspection
                </span>
                <span className="text-xs text-muted-foreground">•</span>
                <span className="text-[11px] font-mono text-muted-foreground">SEC 17a-4 Verified</span>
              </div>
              <button
                aria-label="Close sheet"
                className="w-8 h-8 rounded-full flex items-center justify-center text-muted-foreground hover:bg-surface-container hover:text-on-surface transition-colors cursor-pointer"
                id="btn-close-sheet"
                title="Close sheet (Esc)"
                type="button"
                onClick={() => setSo0(false)}
              >
                <PortalIcon name="close" className="text-[20px]" />
              </button>
            </div>
            <div className="flex items-start justify-between gap-4 pt-1">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-xl bg-primary-container text-primary-foreground-container font-headline font-bold text-lg flex items-center justify-center shadow-sm shrink-0">
                  {selectedPartner.initials}
                </div>
                <div>
                  <div className="flex items-center gap-2.5">
                    <h2 className="font-headline font-bold text-xl text-on-surface" id="sheet-title">
                      {selectedPartner.name}
                    </h2>
                    <span className="text-[10px] font-mono font-semibold uppercase px-2 py-0.5 rounded-full bg-primary-fixed text-primary-foreground-fixed-variant">
                      {selectedPartner.tier}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
                    <span className="font-mono text-on-surface-variant font-medium">{selectedPartner.handle}</span>
                    <span>•</span>
                    <span>
                      Account ID: <span className="font-mono">{selectedPartner.id}</span>
                    </span>
                    <span>•</span>
                    <span>{lookbackWindow}-Day Cookie Lifetime</span>
                  </div>
                </div>
              </div>
              <div className="hidden sm:flex flex-col items-end text-end">
                <span className="text-[11px] uppercase tracking-wider font-semibold text-muted-foreground">Assigned Settlement</span>
                <span className="text-xs font-mono font-bold text-primary bg-primary/10 px-2 py-1 rounded mt-0.5">NET-7 Automated</span>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mt-4 pt-4 bg-surface-container-low p-3 rounded-xl">
              <div className="flex flex-col">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Total Conv.</span>
                <span className="text-base font-bold font-headline text-on-surface mt-0.5">{selectedPartner.conversions}</span>
              </div>
              <div className="flex flex-col">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">First-Touch</span>
                <span className="text-sm font-semibold font-mono text-on-surface mt-0.5">${selectedPartner.firstTouch.toLocaleString()}</span>
              </div>
              <div className="flex flex-col">
                <span className="text-[10px] font-bold uppercase tracking-wider text-primary">Last-Touch (Act.)</span>
                <span className="text-sm font-bold font-mono text-primary mt-0.5">${selectedPartner.lastTouch.toLocaleString()}</span>
              </div>
              <div className="flex flex-col">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Position ({firstWeight}/{middleWeight}/{lastWeight})</span>
                <span className="text-sm font-semibold font-mono text-on-surface mt-0.5">
                  ${selectedPartner.positionBased.toLocaleString()}
                </span>
              </div>
              <div className="flex flex-col col-span-2 sm:col-span-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Dispute Risk</span>
                <span className="text-xs font-bold text-primary flex items-center gap-1 mt-0.5">
                  <PortalIcon name="verified_user" className="text-[14px]" />
                  {selectedPartner.flag || "Low (0.4%)"}
                </span>
              </div>
            </div>
          </div>

          <div className="flex-1 px-7 py-6 space-y-7">
            <section className="bg-surface-container-low p-5 rounded-xl space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-headline font-bold text-sm text-on-surface">Model Weight Comparison Matrix</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">Simulated credit across {selectedPartner.conversions} partner transactions</p>
                </div>
                <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-surface-container text-muted-foreground font-semibold">
                  Recommended: {selectedPartner.recommendedModel}
                </span>
              </div>
              {[
                { label: "Last-Touch (Active Standard)", val: selectedPartner.lastTouch, color: "bg-primary" },
                { label: "Time-Decay Half-Life (7-Day)", val: selectedPartner.timeDecay, color: "bg-tertiary-container" },
                { label: `Position-Based (${firstWeight}/${middleWeight}/${lastWeight})`, val: selectedPartner.positionBased, color: "bg-secondary-fixed-dim" },
                { label: "Linear Equal Distribution", val: selectedPartner.linear, color: "bg-surface-variant" },
                { label: "First-Touch (Discovery Origin)", val: selectedPartner.firstTouch, color: "bg-border" },
              ].map((bar) => {
                const maxVal = Math.max(selectedPartner.lastTouch, selectedPartner.firstTouch, 1);
                const pct = Math.round((bar.val / maxVal) * 100);
                return (
                  <div key={bar.label} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-on-surface">{bar.label}</span>
                      <span className="font-mono font-bold text-on-surface">${bar.val.toLocaleString()}</span>
                    </div>
                    <div className="w-full h-2.5 bg-surface-container rounded-full overflow-hidden">
                      <div className={`h-full rounded-full ${bar.color}`} style={{ width: `${pct}%` }}></div>
                    </div>
                  </div>
                );
              })}
            </section>
          </div>

          <div className="sticky bottom-0 bg-surface-container-lowest/95 backdrop-blur-md px-7 py-4 shadow-[0_-4px_20px_rgba(46,50,48,0.06)] flex flex-wrap items-center justify-between gap-3 z-20">
            <button
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-surface-container text-xs font-semibold text-on-surface hover:bg-surface-container-high transition-colors cursor-pointer"
              type="button"
              onClick={() => handleExportCsv([selectedPartner], `attribution-${selectedPartner.id.toLowerCase()}`)}
            >
              <PortalIcon name="download" className="text-[16px] text-primary" />
              <span>Export CSV Audit Log</span>
            </button>
            <div className="flex items-center gap-2.5">
              <button
                className="px-4 py-2 rounded-xl bg-surface-container text-xs font-semibold text-on-surface hover:bg-surface-container-high transition-colors cursor-pointer"
                id="btn-footer-close"
                type="button"
                onClick={() => setSo0(false)}
              >
                Close Sheet
              </button>
              <button
                onClick={() => {
                  setSo0(false);
                  setSo1(true);
                }}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-xs font-bold text-primary-foreground hover:opacity-90 shadow-sm transition-all cursor-pointer"
                type="button"
              >
                <PortalIcon name="tune" className="text-[16px]" />
                <span>Simulate Custom Weighting</span>
              </button>
            </div>
          </div>
        </aside>
      )}

      {so1 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 md:p-8 bg-inverse-surface/60 backdrop-blur-[6px]">
          <div
            aria-labelledby="modalTitle"
            aria-modal="true"
            className="w-full max-w-2xl bg-surface-container-lowest text-on-surface rounded-2xl shadow-[0_20px_60px_-15px_rgba(46,50,48,0.25)] flex flex-col max-h-[92vh] overflow-hidden"
            id="attributionModal"
            role="dialog"
          >
            <div className="px-6 pt-6 pb-4 bg-surface-container-low flex flex-col gap-2 relative">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-widest uppercase bg-surface-container-highest text-muted-foreground">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                  ATTRIBUTION ENGINE // CONFIGURATION &amp; METHODOLOGY
                </span>
                <button
                  aria-label="Close dialog"
                  className="w-8 h-8 rounded-full bg-surface-container hover:bg-surface-container-high text-muted-foreground hover:text-on-surface flex items-center justify-center transition-colors cursor-pointer"
                  type="button"
                  onClick={() => setSo1(false)}
                >
                  <PortalIcon name="close" className="text-[18px]" />
                </button>
              </div>
              <div>
                <h2 className="font-headline text-xl font-bold text-on-surface tracking-tight" id="modalTitle">
                  Attribution Engine Parameters &amp; Model Weights
                </h2>
                <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                  Configure lookback attribution windows, edge-redirect grace periods, and custom position-based ratio parameters.
                </p>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
              <div className="space-y-4">
                <div className="flex items-center justify-between pb-1">
                  <div className="flex items-center gap-2">
                    <PortalIcon name="schedule" className="text-[18px] text-primary" />
                    <span className="text-xs font-bold tracking-wider uppercase text-muted-foreground">Section A: Ingress &amp; Cookie Windows</span>
                  </div>
                  <span className="text-[11px] font-mono text-tertiary">RULESET v4.8-LIVE</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="bg-surface-container-low p-3.5 rounded-xl flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-on-surface" htmlFor="lookbackWindow">
                      Lookback Cookie Window
                    </label>
                    <select
                      value={lookbackWindow}
                      onChange={(e) => setLookbackWindow(e.target.value)}
                      className="w-full bg-surface-container-lowest text-xs text-on-surface font-medium py-2 px-3 rounded-lg focus:outline-none focus:ring-1 focus:ring-primary shadow-sm cursor-pointer"
                      id="lookbackWindow"
                    >
                      <option value="7">7 Days (Short Horizon)</option>
                      <option value="14">14 Days (Fast Track)</option>
                      <option value="30">30 Days (Rolling Default)</option>
                      <option value="60">60 Days (Extended Evaluator)</option>
                      <option value="90">90 Days (Institutional Maximum)</option>
                    </select>
                  </div>
                  <div className="bg-surface-container-low p-3.5 rounded-xl flex flex-col gap-1.5">
                    <label className="text-xs font-semibold text-on-surface" htmlFor="gracePeriod">
                      Direct Ingress Grace Period (Hours)
                    </label>
                    <input
                      value={gracePeriod}
                      onChange={(e) => setGracePeriod(Math.max(1, Math.min(168, Number(e.target.value) || 1)))}
                      className="w-full bg-surface-container-lowest text-xs text-on-surface font-medium py-2 px-3 rounded-lg focus:outline-none focus:ring-1 focus:ring-primary shadow-sm"
                      id="gracePeriod"
                      max={168}
                      min={1}
                      type="number"
                    />
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-surface-container-low flex items-center justify-between gap-4">
                  <div>
                    <span className="text-xs font-semibold text-on-surface block">Sub-Affiliate / Referral Chain Attribution</span>
                    <span className="text-[11px] text-muted-foreground">Enable Multi-Tier Ingress Pass-Through (5% parent override).</span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input checked={multiTier} onChange={(e) => setMultiTier(e.target.checked)} className="sr-only peer" type="checkbox" />
                    <div className="w-9 h-5 bg-surface-variant rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary"></div>
                  </label>
                </div>
              </div>

              <div className="space-y-3 pt-1">
                <div className="flex items-center justify-between pb-1">
                  <div className="flex items-center gap-2">
                    <PortalIcon name="linear_scale" className="text-[18px] text-primary" />
                    <span className="text-xs font-bold tracking-wider uppercase text-muted-foreground">Section B: Position-Based Weighting Ratios</span>
                  </div>
                  <div
                    className={`flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[10px] font-bold ${
                      weightSum === 100 ? "bg-primary-fixed text-primary-foreground-fixed-variant" : "bg-error-container text-error"
                    }`}
                  >
                    <PortalIcon name={weightSum === 100 ? "check_circle" : "error"} className="text-[12px]" />
                    <span>Total Allocation: {weightSum}% {weightSum === 100 ? "(Balanced)" : "(Must equal 100%)"}</span>
                  </div>
                </div>
                <div className="bg-surface-container-low p-4 rounded-xl space-y-4">
                  <div className="h-3 w-full rounded-full bg-surface-variant overflow-hidden flex shadow-inner">
                    <div className="bg-primary transition-all duration-300" style={{ width: `${firstWeight}%` }}></div>
                    <div className="bg-tertiary-container transition-all duration-300" style={{ width: `${middleWeight}%` }}></div>
                    <div className="bg-primary-container transition-all duration-300" style={{ width: `${lastWeight}%` }}></div>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="bg-surface-container-lowest p-3 rounded-lg shadow-sm">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-primary block">First-Touch (%)</span>
                      <input
                        value={firstWeight}
                        onChange={(e) => setFirstWeight(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                        className="mt-2 w-full bg-surface-container-low text-xs font-mono font-bold text-on-surface text-center py-1 rounded"
                        max={100}
                        min={0}
                        type="number"
                      />
                    </div>
                    <div className="bg-surface-container-lowest p-3 rounded-lg shadow-sm">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-tertiary block">Middle-Touch (%)</span>
                      <input
                        value={middleWeight}
                        onChange={(e) => setMiddleWeight(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                        className="mt-2 w-full bg-surface-container-low text-xs font-mono font-bold text-on-surface text-center py-1 rounded"
                        max={100}
                        min={0}
                        type="number"
                      />
                    </div>
                    <div className="bg-surface-container-lowest p-3 rounded-lg shadow-sm">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-primary block">Last-Touch (%)</span>
                      <input
                        value={lastWeight}
                        onChange={(e) => setLastWeight(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                        className="mt-2 w-full bg-surface-container-low text-xs font-mono font-bold text-on-surface text-center py-1 rounded"
                        max={100}
                        min={0}
                        type="number"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-3 pt-1">
                <div className="flex items-center gap-2">
                  <PortalIcon name="security" className="text-[18px] text-primary" />
                  <span className="text-xs font-bold tracking-wider uppercase text-muted-foreground">Section C: Arbitrage &amp; Hijacking Guardrails</span>
                </div>
                <div className="bg-surface-container-low p-4 rounded-xl space-y-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold text-on-surface">Minimum Interaction Time Threshold</span>
                    <select
                      value={minThreshold}
                      onChange={(e) => setMinThreshold(e.target.value)}
                      className="bg-surface-container-lowest text-xs text-on-surface font-medium py-1.5 px-3 rounded-lg shadow-sm cursor-pointer"
                    >
                      <option value="none">Disabled (0m)</option>
                      <option value="2">2 Minutes</option>
                      <option value="5">5 Minutes</option>
                      <option value="15">15 Minutes</option>
                    </select>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-xs font-semibold text-on-surface">Self-Referral &amp; Collusion Prevention</span>
                    <label className="relative inline-flex items-center cursor-pointer shrink-0">
                      <input
                        checked={selfReferralGuard}
                        onChange={(e) => setSelfReferralGuard(e.target.checked)}
                        className="sr-only peer"
                        type="checkbox"
                      />
                      <div className="w-9 h-5 bg-surface-variant rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary"></div>
                    </label>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-xs font-semibold text-on-surface">Cross-Device Graph Attribution</span>
                    <label className="relative inline-flex items-center cursor-pointer shrink-0">
                      <input
                        checked={crossDeviceGraph}
                        onChange={(e) => setCrossDeviceGraph(e.target.checked)}
                        className="sr-only peer"
                        type="checkbox"
                      />
                      <div className="w-9 h-5 bg-surface-variant rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary"></div>
                    </label>
                  </div>
                </div>
              </div>
            </div>

            <div className="px-6 py-4 bg-surface-container-low flex flex-col sm:flex-row items-center justify-between gap-3">
              <button
                className="text-xs font-semibold text-muted-foreground hover:text-on-surface flex items-center gap-1.5 transition-colors cursor-pointer"
                type="button"
                onClick={handleResetDefaults}
              >
                <PortalIcon name="restart_alt" className="text-[16px]" />
                <span>Reset to Production Defaults</span>
              </button>
              <div className="flex items-center gap-3">
                <button
                  className="px-4 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold transition-colors cursor-pointer"
                  type="button"
                  onClick={() => setSo1(false)}
                >
                  Cancel
                </button>
                <button
                  disabled={weightSum !== 100}
                  className="px-5 py-2 rounded-xl bg-primary hover:bg-on-primary-fixed-variant disabled:opacity-40 text-primary-foreground text-xs font-semibold flex items-center gap-2 shadow-sm transition-colors cursor-pointer"
                  id="saveBtn"
                  type="button"
                  onClick={handleSaveModelParams}
                >
                  <PortalIcon name="check" className="text-[16px]" />
                  <span>Save &amp; Apply Model Parameters</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
