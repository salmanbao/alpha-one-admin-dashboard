"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { useToast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { exportToCsv } from "@/lib/platform/export-utils";
import { usePlatform } from "@/lib/platform/platform-context";

type ProviderRole = "primary" | "failover" | "available";
type CategoryKey = "all" | "identity" | "biometric" | "ocr" | "aml" | "watchlist";

interface KycProvider {
  id: string;
  name: string;
  badgeText: string;
  badgeBg: string;
  tagline: string;
  role: ProviderRole;
  approvalRate: number;
  latencySec: number;
  thirdMetricLabel: string;
  thirdMetricValue: string;
  priceLabel: string;
  pricingModel: "per-check" | "subscription" | "hybrid";
  coverageLabel: string;
  coverageRegion: "eu" | "us" | "apac" | "emerging";
  integrationType: "sdk" | "rest" | "hosted";
  categories: CategoryKey[];
  attributes: string[];
  bullets: string[];
  sdkVersion: string;
}

const INITIAL_PROVIDERS: KycProvider[] = [
  {
    id: "sumsub",
    name: "Sumsub",
    badgeText: "S●",
    badgeBg: "bg-[#001736] text-white",
    tagline: "Identity & AML All-in-One",
    role: "primary",
    approvalRate: 98.4,
    latencySec: 24,
    thirdMetricLabel: "Fraud Catch",
    thirdMetricValue: "99.9%",
    priceLabel: "$1.15 / verification (Tiered volume)",
    pricingModel: "per-check",
    coverageLabel: "Global (220+ Countries & Territories)",
    coverageRegion: "eu",
    integrationType: "sdk",
    categories: ["identity", "biometric", "ocr", "aml", "watchlist"],
    attributes: ["iBeta L2", "FATF Travel Rule", "SOC 2 Type II", "Continuous AML"],
    bullets: [
      "Sub-30s AI document OCR + iBeta certified 3D Liveness",
      "Automated ongoing AML watchlist & sanction screening",
      "Built-in crypto wallet proofing & FATF Travel Rule",
    ],
    sdkVersion: "v4.2 SDK",
  },
  {
    id: "onfido",
    name: "Onfido",
    badgeText: "ONF",
    badgeBg: "bg-stone-900 text-white",
    tagline: "Document & Biometric Specialist",
    role: "available",
    approvalRate: 97.8,
    latencySec: 32,
    thirdMetricLabel: "Fraud Catch",
    thirdMetricValue: "99.8%",
    priceLabel: "$1.40 / verification (Annual Commit)",
    pricingModel: "subscription",
    coverageLabel: "Global (195+ Countries)",
    coverageRegion: "us",
    integrationType: "sdk",
    categories: ["identity", "biometric", "ocr"],
    attributes: ["iBeta L2", "SOC 2 Type II"],
    bullets: [
      "Proprietary hybrid AI + human expert forensic document review",
      "FIDO2 Level 2 biometric certified passive liveness engine",
      "Deep institutional UK / EU & North American regulatory compliance",
    ],
    sdkVersion: "v3.8 SDK",
  },
  {
    id: "veriff",
    name: "Veriff",
    badgeText: "V",
    badgeBg: "bg-[#1b3a2a] text-primary-fixed",
    tagline: "High-Velocity Video Liveness",
    role: "failover",
    approvalRate: 98.1,
    latencySec: 19,
    thirdMetricLabel: "Video Proof",
    thirdMetricValue: "100%",
    priceLabel: "$1.25 / verification (Hybrid)",
    pricingModel: "hybrid",
    coverageLabel: "Global (230+ Countries & 48 Lngs)",
    coverageRegion: "eu",
    integrationType: "hosted",
    categories: ["identity", "biometric", "ocr", "aml"],
    attributes: ["iBeta L2", "SOC 2 Type II"],
    bullets: [
      "Real-time background video forensics & device fingerprinting",
      "Autonomous decision engine with 95% straight-through processing",
      "Zero-friction mobile camera live web-capture flow",
    ],
    sdkVersion: "v5.1 SDK",
  },
  {
    id: "jumio",
    name: "Jumio",
    badgeText: "JUM",
    badgeBg: "bg-secondary-container text-primary",
    tagline: "Biometrics & AML Orchestration",
    role: "available",
    approvalRate: 96.9,
    latencySec: 45,
    thirdMetricLabel: "Audit Cert",
    thirdMetricValue: "SOC 2 II",
    priceLabel: "$1.55 / check (Enterprise contract)",
    pricingModel: "subscription",
    coverageLabel: "Global (200+ Countries)",
    coverageRegion: "us",
    integrationType: "rest",
    categories: ["identity", "biometric", "aml"],
    attributes: ["iBeta L2", "SOC 2 Type II", "Continuous AML"],
    bullets: [
      "Multi-modal biometric face matching & ISO 30107-3 compliant liveness",
      "KYX platform with continuous transaction risk scoring integration",
      "Full SOC 2 Type II, ISO 27001, PCI-DSS Level 1 certified infrastructure",
    ],
    sdkVersion: "v4.0 SDK",
  },
  {
    id: "identitypass",
    name: "IdentityPass",
    badgeText: "IDP",
    badgeBg: "bg-emerald-900 text-primary-fixed",
    tagline: "Africa & Frontier Markets Lead",
    role: "available",
    approvalRate: 95.4,
    latencySec: 18,
    thirdMetricLabel: "Cost Rank",
    thirdMetricValue: "Lowest",
    priceLabel: "$0.85 / check (Pay-as-you-go)",
    pricingModel: "per-check",
    coverageLabel: "Africa & MENA (45+ Jurisdictions)",
    coverageRegion: "emerging",
    integrationType: "rest",
    categories: ["identity", "ocr"],
    attributes: ["FATF Travel Rule"],
    bullets: [
      "Direct sovereign database integration (NIN, BVN, Voter Registers, CAC)",
      "High-tolerance document OCR on variable quality camera feeds",
      "Ultra low-bandwidth SDK footprint optimized for mobile browsers",
    ],
    sdkVersion: "v2.6 REST",
  },
  {
    id: "trulioo",
    name: "Trulioo",
    badgeText: "TRU",
    badgeBg: "bg-[#2e3230] text-primary-fixed-dim",
    tagline: "Watchlists & Global Business KYC",
    role: "available",
    approvalRate: 97.2,
    latencySec: 28,
    thirdMetricLabel: "eIDV Profiles",
    thirdMetricValue: "5.2B+",
    priceLabel: "Custom / Hybrid (Tiered by volume)",
    pricingModel: "hybrid",
    coverageLabel: "Global (195+ Countries)",
    coverageRegion: "apac",
    integrationType: "rest",
    categories: ["aml", "watchlist", "identity"],
    attributes: ["SOC 2 Type II", "Continuous AML", "FATF Travel Rule"],
    bullets: [
      "Electronic identity verification (eIDV) across 5B+ citizen identity files",
      "Comprehensive Business KYB verification for proprietary trading entities",
      "Sanction, PEP, and adverse media real-time watchlist with continuous delta",
    ],
    sdkVersion: "v3.4 API",
  },
];

export function KycProviderMarketplaceStitchPage() {
  const { navigate } = usePlatform();
  const { toast } = useToast();

  const [providers, setProviders] = React.useState<KycProvider[]>(INITIAL_PROVIDERS);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [activeCategory, setActiveCategory] = React.useState<CategoryKey>("all");
  const [showAdvancedAttrs, setShowAdvancedAttrs] = React.useState(false);
  const [selectedAttrs, setSelectedAttrs] = React.useState<string[]>([]);
  const [sortMode, setSortMode] = React.useState<"sla" | "latency" | "approval">("sla");
  const [pricingFilter, setPricingFilter] = React.useState("all");
  const [coverageFilter, setCoverageFilter] = React.useState("all");
  const [integrationFilter, setIntegrationFilter] = React.useState("all");
  const [compareMode, setCompareMode] = React.useState(true);
  const [compareIds, setCompareIds] = React.useState<string[]>(["sumsub", "onfido"]);
  const [trayDismissed, setTrayDismissed] = React.useState(false);

  // Overlays
  const [connectProviderId, setConnectProviderId] = React.useState<string | null>(null);
  const [detailProviderId, setDetailProviderId] = React.useState<string | null>(null);
  const [specModalOpen, setSpecModalOpen] = React.useState(false);

  // Connect Drawer Form State
  const [envMode, setEnvMode] = React.useState<"prod" | "sandbox">("prod");
  const [apiToken, setApiToken] = React.useState("live_api_tok_99187a4bbd01129f8c09a82");
  const [revealToken, setRevealToken] = React.useState(false);
  const [routingRole, setRoutingRole] = React.useState<ProviderRole>("failover");
  const [latencyThreshold, setLatencyThreshold] = React.useState("45,000 ms");
  const [dailyThrottle, setDailyThrottle] = React.useState("500 verifications / hour");
  const [sovereignRegion, setSovereignRegion] = React.useState(
    "EU-West-1 (Dublin, Ireland) — GDPR Compliant Sovereign Partition"
  );
  const [hsmAttested, setHsmAttested] = React.useState(true);
  const [lastPingMs, setLastPingMs] = React.useState(28);

  useEscapeKey(Boolean(connectProviderId || detailProviderId || specModalOpen), () => {
    setConnectProviderId(null);
    setDetailProviderId(null);
    setSpecModalOpen(false);
  });

  const primaryProvider = providers.find((p) => p.role === "primary") ?? providers[0];
  const failoverProvider = providers.find((p) => p.role === "failover") ?? providers[2];
  const connectProvider = providers.find((p) => p.id === connectProviderId) ?? null;
  const detailProvider = providers.find((p) => p.id === detailProviderId) ?? null;

  const comparedProviders = React.useMemo(() => {
    const picked = compareIds
      .map((id) => providers.find((p) => p.id === id))
      .filter((p): p is KycProvider => Boolean(p));
    return picked.length >= 2 ? picked : [providers[0], providers[1]];
  }, [compareIds, providers]);

  const categoryCounts = React.useMemo(
    () => ({
      all: providers.length,
      identity: providers.filter((p) => p.categories.includes("identity")).length,
      biometric: providers.filter((p) => p.categories.includes("biometric")).length,
      ocr: providers.filter((p) => p.categories.includes("ocr")).length,
      aml: providers.filter((p) => p.categories.includes("aml")).length,
      watchlist: providers.filter((p) => p.categories.includes("watchlist")).length,
    }),
    [providers]
  );

  const filteredProviders = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = providers.filter((p) => {
      if (activeCategory !== "all" && !p.categories.includes(activeCategory)) return false;
      if (pricingFilter !== "all" && p.pricingModel !== pricingFilter) return false;
      if (coverageFilter !== "all" && p.coverageRegion !== coverageFilter) return false;
      if (integrationFilter !== "all" && p.integrationType !== integrationFilter) return false;
      if (selectedAttrs.length > 0 && !selectedAttrs.every((a) => p.attributes.includes(a))) return false;
      if (q) {
        const hay = `${p.name} ${p.tagline} ${p.coverageLabel} ${p.bullets.join(" ")} ${p.attributes.join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return [...list].sort((a, b) => {
      if (sortMode === "latency") return a.latencySec - b.latencySec;
      if (sortMode === "approval") return b.approvalRate - a.approvalRate;
      const rank = (r: ProviderRole) => (r === "primary" ? 0 : r === "failover" ? 1 : 2);
      return rank(a.role) - rank(b.role);
    });
  }, [
    providers,
    activeCategory,
    pricingFilter,
    coverageFilter,
    integrationFilter,
    selectedAttrs,
    searchQuery,
    sortMode,
  ]);

  const toggleCompareProvider = (id: string) => {
    setTrayDismissed(false);
    setCompareIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((item) => item !== id);
      }
      if (prev.length >= 2) {
        return [prev[1], id];
      }
      return [...prev, id];
    });
  };

  const openConnectDrawer = (p: KycProvider) => {
    setConnectProviderId(p.id);
    setRoutingRole(p.role === "available" ? "failover" : p.role);
    setApiToken(`live_api_tok_${p.id}_99187a4bbd01`);
    setDetailProviderId(null);
  };

  const handleSaveProvider = () => {
    if (!connectProvider) return;
    if (!hsmAttested) {
      toast({
        title: "Compliance Attestation Required",
        description: "Confirm FINRA Rule 4511 & SEC 17a-4 authorization before deploying credentials.",
        variant: "destructive",
      });
      return;
    }
    setProviders((prev) =>
      prev.map((item) => {
        if (item.id === connectProvider.id) return { ...item, role: routingRole };
        if (routingRole === "primary" && item.role === "primary") return { ...item, role: "available" };
        if (routingRole === "failover" && item.role === "failover") return { ...item, role: "available" };
        return item;
      })
    );
    setConnectProviderId(null);
    recordAudit({
      action: "kyc.provider.configured",
      entity: "KycProvider",
      entityId: connectProvider.id,
      summary: `Deployed ${connectProvider.name} (${envMode}) as ${routingRole} adapter in ${sovereignRegion.split(" ")[0]}.`,
      severity: "info",
    });
    toast({
      title: `${connectProvider.name} Adapter Deployed`,
      description: `Set as ${routingRole === "primary" ? "Primary Active" : "Secondary Failover"} (${latencyThreshold}).`,
    });
  };

  const handleSwitchPrimary = (target: KycProvider) => {
    setProviders((prev) =>
      prev.map((p) => {
        if (p.id === target.id) return { ...p, role: "primary" };
        if (p.role === "primary") return { ...p, role: "failover" };
        return p;
      })
    );
    setSpecModalOpen(false);
    recordAudit({
      action: "kyc.provider.primary_switched",
      entity: "KycProvider",
      entityId: target.id,
      summary: `Switched primary KYC orchestration engine to ${target.name}.`,
      severity: "warning",
    });
    toast({
      title: `Primary Provider Switched to ${target.name}`,
      description: "Live onboarding traffic routed to new primary enclave adapter.",
    });
  };

  const handleDownloadSpecDiff = () => {
    exportToCsv(
      comparedProviders.map((p) => ({
        provider: p.name,
        role: p.role,
        approvalRate: `${p.approvalRate}%`,
        latency: `${p.latencySec}s`,
        pricing: p.priceLabel,
        coverage: p.coverageLabel,
        sdkVersion: p.sdkVersion,
      })),
      [
        { key: "provider", label: "Provider" },
        { key: "role", label: "Orchestration Role" },
        { key: "approvalRate", label: "Approval Rate" },
        { key: "latency", label: "P95 Latency" },
        { key: "pricing", label: "Pricing Model" },
        { key: "coverage", label: "Jurisdictions" },
        { key: "sdkVersion", label: "Adapter SDK" },
      ],
      "kyc_provider_spec_diff.csv"
    );
    recordAudit({
      action: "kyc.spec_diff.exported",
      entity: "KycProvider",
      summary: `Exported side-by-side specification diff for ${comparedProviders.map((p) => p.name).join(" vs ")}.`,
      severity: "info",
    });
    toast({
      title: "Spec Comparison Exported",
      description: `Downloaded technical matrix for ${comparedProviders[0].name} vs ${comparedProviders[1].name}.`,
    });
  };

  return (
    <>
      <div className="flex flex-col w-full pb-28 space-y-6">
        <div className="bg-surface-container-lowest rounded-2xl p-6 sm:p-8 shadow-sm flex flex-col gap-6 relative overflow-hidden">
          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-[11px] font-bold tracking-widest text-muted-foreground uppercase font-label">
                <button type="button" onClick={() => navigate("kyc")} className="hover:text-primary transition-colors">
                  Compliance &amp; Risk Governance
                </button>
                <span>/</span>
                <button
                  type="button"
                  onClick={() => navigate("kyc-providers")}
                  className="hover:text-primary transition-colors"
                >
                  KYC &amp; AML Infrastructure
                </button>
                <span>/</span>
                <span className="text-primary font-semibold">Vendor Ecosystem</span>
              </div>
              <div className="flex flex-wrap items-center gap-3 mt-2">
                <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
                  <PortalIcon name="verified_user" className="text-[24px]" />
                </div>
                <h1 className="text-2xl sm:text-3xl font-headline font-bold text-on-surface tracking-tight">
                  KYC Provider Marketplace
                </h1>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary-fixed text-primary-foreground-fixed text-xs font-bold font-label tracking-wide">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary animate-ping" />
                  {providers.length} CERTIFIED ADAPTERS
                </span>
              </div>
              <p className="text-sm text-on-surface-variant max-w-3xl mt-2 leading-relaxed">
                Browse, evaluate, and integrate institutional-grade identity verification, biometric liveness, PEP &amp;
                Sanction watchlists, and algorithmic fraud detection engines with direct failover orchestration.
              </p>
            </div>

            <div className="flex items-center gap-3 shrink-0 self-start lg:self-center">
              <div className="flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-surface-container-low text-xs text-on-surface-variant shadow-sm">
                <PortalIcon name="dns" className="text-primary text-[18px]" />
                <div className="text-[12px] leading-tight">
                  <span className="text-muted-foreground text-[10px] block uppercase font-bold tracking-wider">Active Routing</span>
                  <span className="font-semibold text-on-surface font-body">
                    <strong className="text-primary font-bold">{primaryProvider.name}</strong> (Primary) +{" "}
                    <strong className="text-tertiary font-bold">{failoverProvider.name}</strong> (Failover)
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => navigate("kyc-providers")}
                title="Back to KYC Providers"
                className="w-10 h-10 rounded-xl bg-surface-container hover:bg-surface-container-high transition-colors flex items-center justify-center text-muted-foreground hover:text-on-surface"
              >
                <PortalIcon name="close" className="text-[20px]" />
              </button>
            </div>
          </div>

          <div className="relative z-10 flex flex-col md:flex-row gap-3 pt-2">
            <div className="relative flex-1">
              <PortalIcon name="manage_search" className="absolute start-4 top-1/2 -translate-y-1/2 text-muted-foreground text-[20px]" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-12 ps-12 pe-4 rounded-xl bg-surface-container-low text-sm text-on-surface placeholder:text-on-surface-variant/70 focus:outline-none focus:bg-surface-container focus:ring-2 focus:ring-primary/40 transition-all font-body"
                placeholder="Search providers by name, features, or country coverage (e.g. 'FIDO2', 'Sumsub', 'Biometrics')..."
                type="text"
              />
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowAdvancedAttrs((v) => !v)}
                className={`h-12 px-4 rounded-xl text-xs font-semibold flex items-center gap-2 transition-colors ${
                  showAdvancedAttrs || selectedAttrs.length > 0
                    ? "bg-primary text-primary-foreground"
                    : "bg-surface-container hover:bg-surface-container-high text-on-surface"
                }`}
              >
                <PortalIcon name="tune" className="text-[18px]" />
                <span>Advanced Attributes {selectedAttrs.length > 0 ? `(${selectedAttrs.length})` : ""}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setSortMode((m) => (m === "sla" ? "latency" : m === "latency" ? "approval" : "sla"))
                }
                className="h-12 px-4 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface flex items-center gap-2 transition-colors"
              >
                <PortalIcon name="swap_vert" className="text-[18px]" />
                <span>
                  Sort:{" "}
                  {sortMode === "sla" ? "Enterprise SLA" : sortMode === "latency" ? "Lowest Latency" : "Approval Rate"}
                </span>
              </button>
            </div>
          </div>

          {showAdvancedAttrs && (
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-surface-container-high/60">
              <span className="text-xs font-bold text-muted-foreground uppercase">Required Compliance Badges:</span>
              {["iBeta L2", "FATF Travel Rule", "SOC 2 Type II", "Continuous AML"].map((attr) => {
                const active = selectedAttrs.includes(attr);
                return (
                  <button
                    key={attr}
                    type="button"
                    onClick={() =>
                      setSelectedAttrs((prev) =>
                        active ? prev.filter((item) => item !== attr) : [...prev, attr]
                      )
                    }
                    className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                      active
                        ? "bg-primary text-primary-foreground"
                        : "bg-surface-container-low text-on-surface hover:bg-surface-container"
                    }`}
                  >
                    {attr}
                  </button>
                );
              })}
              {selectedAttrs.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedAttrs([])}
                  className="text-xs font-semibold text-error ms-2"
                >
                  Clear Attributes
                </button>
              )}
            </div>
          )}
        </div>

        <div className="bg-surface-container-lowest rounded-2xl p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs font-medium no-scrollbar">
            {(
              [
                { key: "all" as const, icon: "grid_view", label: "All Providers", count: categoryCounts.all },
                { key: "identity" as const, icon: "badge", label: "Identity Verification", count: categoryCounts.identity },
                { key: "biometric" as const, icon: "face", label: "Biometric & Liveness", count: categoryCounts.biometric },
                { key: "ocr" as const, icon: "document_scanner", label: "Document OCR", count: categoryCounts.ocr },
                { key: "aml" as const, icon: "shield", label: "AML & PEP Screening", count: categoryCounts.aml },
                { key: "watchlist" as const, icon: "public", label: "Watchlist & Adverse Media", count: categoryCounts.watchlist },
              ] as const
            ).map((cat) => {
              const active = activeCategory === cat.key;
              return (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => setActiveCategory(cat.key)}
                  className={`px-3.5 py-2 rounded-xl flex items-center gap-2 whitespace-nowrap transition-all ${
                    active
                      ? "bg-primary text-primary-foreground font-bold shadow-sm"
                      : "bg-surface-container-low text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
                  }`}
                >
                  <PortalIcon name={cat.icon} className="text-[16px]" />
                  <span>{cat.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                      active ? "bg-white/20 text-white" : "bg-surface-container text-muted-foreground"
                    }`}
                  >
                    {cat.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-surface-container-high/60">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-surface-container-low text-on-surface">
                <span className="text-muted-foreground font-medium">Pricing:</span>
                <select
                  value={pricingFilter}
                  onChange={(e) => setPricingFilter(e.target.value)}
                  className="bg-transparent font-semibold text-on-surface focus:outline-none cursor-pointer"
                >
                  <option value="all">All Models</option>
                  <option value="per-check">Per-verification only</option>
                  <option value="subscription">Monthly / Annual Commit</option>
                  <option value="hybrid">Hybrid / Tiered Volume</option>
                </select>
              </div>
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-surface-container-low text-on-surface">
                <span className="text-muted-foreground font-medium">Coverage:</span>
                <select
                  value={coverageFilter}
                  onChange={(e) => setCoverageFilter(e.target.value)}
                  className="bg-transparent font-semibold text-on-surface focus:outline-none cursor-pointer"
                >
                  <option value="all">All Regions (Global 220+)</option>
                  <option value="eu">EU &amp; EEA Focus</option>
                  <option value="us">US &amp; Americas</option>
                  <option value="apac">APAC Hubs</option>
                  <option value="emerging">Africa &amp; Emerging</option>
                </select>
              </div>
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-surface-container-low text-on-surface">
                <span className="text-muted-foreground font-medium">Integration:</span>
                <select
                  value={integrationFilter}
                  onChange={(e) => setIntegrationFilter(e.target.value)}
                  className="bg-transparent font-semibold text-on-surface focus:outline-none cursor-pointer"
                >
                  <option value="all">All Types</option>
                  <option value="sdk">Direct SDK (iOS / Android / Web)</option>
                  <option value="rest">REST API + Webhooks</option>
                  <option value="hosted">Hosted Zero-Code Flow</option>
                </select>
              </div>
            </div>

            <div className="flex items-center gap-3 bg-surface-container-low px-3.5 py-2 rounded-xl">
              <span className="text-xs font-semibold text-on-surface flex items-center gap-2">
                <PortalIcon name="compare_arrows" className="text-primary text-[18px]" />
                <span>
                  Compare Mode (<strong className="text-primary">{compareIds.length}</strong> selected)
                </span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={compareMode}
                onClick={() => {
                  setCompareMode((v) => !v);
                  setTrayDismissed(false);
                }}
                className={`w-10 h-5 rounded-full relative p-0.5 transition-colors flex items-center ${
                  compareMode ? "bg-primary" : "bg-surface-container-highest"
                }`}
              >
                <span
                  className={`w-4 h-4 rounded-full bg-white shadow-sm transform transition-transform ${
                    compareMode ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {filteredProviders.map((p) => {
            const isCompared = compareIds.includes(p.id);
            return (
              <div
                key={p.id}
                className="group bg-surface-container-lowest rounded-2xl p-6 shadow-sm hover:shadow-md transition-all duration-200 flex flex-col justify-between relative overflow-hidden"
              >
                {p.role !== "available" && (
                  <div
                    className={`absolute left-0 top-0 bottom-0 w-1.5 ${
                      p.role === "primary" ? "bg-primary" : "bg-tertiary"
                    }`}
                  />
                )}
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-12 h-12 rounded-xl flex items-center justify-center font-headline font-bold text-lg shadow-sm ${p.badgeBg}`}
                      >
                        {p.badgeText}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="font-headline font-bold text-lg text-on-surface">{p.name}</h3>
                          {p.role === "primary" && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary/10 text-primary text-[10px] font-extrabold uppercase">
                              Primary Live
                            </span>
                          )}
                          {p.role === "failover" && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-fixed text-[10px] font-extrabold uppercase">
                              Failover Active
                            </span>
                          )}
                          {p.role === "available" && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-[10px] font-extrabold uppercase">
                              Certified
                            </span>
                          )}
                        </div>
                        <span className="text-xs text-muted-foreground font-medium block mt-0.5">{p.tagline}</span>
                      </div>
                    </div>

                    {compareMode && (
                      <label className="flex items-center gap-1.5 cursor-pointer bg-surface-container-low px-2 py-1 rounded-lg hover:bg-surface-container transition-colors">
                        <input
                          type="checkbox"
                          checked={isCompared}
                          onChange={() => toggleCompareProvider(p.id)}
                          className="w-4 h-4 rounded accent-primary cursor-pointer"
                        />
                        <span className="text-[11px] font-bold text-muted-foreground uppercase font-label">Compare</span>
                      </label>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2 mt-5 p-3 rounded-xl bg-surface-container-low/70 text-center">
                    <div>
                      <span className="text-[10px] text-muted-foreground uppercase font-label block font-semibold">Approval</span>
                      <span className="text-sm font-bold text-primary font-mono">{p.approvalRate}%</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-muted-foreground uppercase font-label block font-semibold">Latency</span>
                      <span className="text-sm font-bold text-on-surface font-mono">{p.latencySec}s</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-muted-foreground uppercase font-label block font-semibold">
                        {p.thirdMetricLabel}
                      </span>
                      <span className="text-sm font-bold text-primary font-mono">{p.thirdMetricValue}</span>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-col gap-1.5 text-xs text-on-surface-variant font-medium">
                    <div className="flex items-center gap-2">
                      <PortalIcon name="payments" className="text-[16px] text-muted-foreground" />
                      <span>{p.priceLabel}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <PortalIcon name="travel_explore" className="text-[16px] text-muted-foreground" />
                      <span>{p.coverageLabel}</span>
                    </div>
                  </div>

                  <ul className="mt-4 space-y-2 text-xs text-on-surface-variant">
                    {p.bullets.map((b) => (
                      <li key={b} className="flex items-start gap-2">
                        <PortalIcon name="check_circle" className="text-primary text-[16px] shrink-0 mt-0.5" />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-5 mt-5 border-t border-surface-container-high/60 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDetailProviderId(p.id)}
                    className="flex-1 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface transition-colors flex items-center justify-center gap-1.5"
                  >
                    <PortalIcon name="visibility" className="text-[16px]" />
                    <span>View Details</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openConnectDrawer(p)}
                    className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition-all shadow-sm flex items-center justify-center gap-1.5 ${
                      p.role === "failover"
                        ? "bg-tertiary-fixed text-on-tertiary-fixed hover:bg-tertiary-fixed-dim"
                        : "bg-primary text-primary-foreground hover:opacity-90"
                    }`}
                  >
                    <PortalIcon
                      name={p.role === "primary" ? "settings_ethernet" : p.role === "failover" ? "alt_route" : "add_link"}
                      className="text-[16px]"
                    />
                    <span>
                      {p.role === "primary"
                        ? "Configure"
                        : p.role === "failover"
                        ? "Manage Standby"
                        : "Connect Provider"}
                    </span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="bg-surface-container-lowest rounded-2xl p-6 shadow-sm flex flex-col md:flex-row items-center gap-5">
          <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center text-primary shrink-0">
            <PortalIcon name="gavel" className="text-[28px]" />
          </div>
          <div className="flex-1 text-xs text-on-surface-variant leading-relaxed">
            <div className="flex items-center gap-2 mb-1">
              <span className="font-headline font-bold text-sm text-on-surface">
                Institutional Compliance &amp; Data Residency Warranty
              </span>
              <span className="px-2 py-0.5 rounded bg-primary-container/40 text-on-surface text-[10px] font-mono font-semibold">
                Tier-4 Sovereign Enclave
              </span>
            </div>
            All marketplace adapters execute inside tenant-isolated cryptographic sandboxes complying with FINRA Rule
            4511, SEC Rule 17a-4, and GDPR Art 17. Provider secrets are stored in tenant AWS CloudHSM partitions.
          </div>
        </div>

        {compareMode && !trayDismissed && compareIds.length >= 2 && (
          <div className="fixed bottom-4 start-4 end-4 md:start-80 md:end-8 z-40">
            <div className="bg-surface-container-lowest/95 backdrop-blur-xl rounded-2xl shadow-xl p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center text-primary-foreground">
                  <PortalIcon name="compare" className="text-[20px]" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-headline font-bold text-sm text-on-surface">Side-by-Side Comparison</span>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-primary-fixed text-primary-foreground-fixed font-bold font-mono">
                      {comparedProviders[0].name} vs {comparedProviders[1].name}
                    </span>
                  </div>
                  <span className="text-[11px] text-muted-foreground">
                    2 Certified Providers ready for side-by-side technical evaluation
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setSpecModalOpen(true)}
                  className="px-3.5 py-1.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface flex items-center gap-1.5 transition-colors"
                >
                  <PortalIcon name="expand_less" className="text-[18px]" />
                  <span>Show Spec Matrix</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadSpecDiff}
                  className="px-3.5 py-1.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface hidden sm:flex items-center gap-1.5 transition-colors"
                >
                  <PortalIcon name="picture_as_pdf" className="text-[18px]" />
                  <span>Download Spec Diff</span>
                </button>
                <button
                  type="button"
                  onClick={() => openConnectDrawer(comparedProviders[1])}
                  className="px-3.5 py-1.5 rounded-xl bg-primary text-primary-foreground hover:opacity-90 text-xs font-bold transition-all flex items-center gap-1.5"
                >
                  <PortalIcon name="add_link" className="text-[18px]" />
                  <span>Connect {comparedProviders[1].name}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTrayDismissed(true)}
                  title="Dismiss Comparison"
                  className="w-8 h-8 rounded-lg bg-surface-container hover:bg-surface-container-high flex items-center justify-center text-muted-foreground"
                >
                  <PortalIcon name="close" className="text-[18px]" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Connect Provider Drawer */}
      {connectProvider && (
        <div
          onClick={() => setConnectProviderId(null)}
          className="fixed inset-0 z-50 bg-[#2e3230]/40 backdrop-blur-sm flex justify-end"
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl bg-surface-container-lowest h-full shadow-2xl flex flex-col justify-between overflow-hidden"
          >
            <div className="p-6 border-b border-surface-container-high/70 bg-surface-container-low/60 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1 rounded-full bg-primary/10 text-primary font-bold text-[11px] uppercase">
                    Provider Credentials Vault
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-surface-container text-on-surface-variant font-bold text-[11px] font-mono">
                    Enclave Encrypted
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setConnectProviderId(null)}
                  className="w-8 h-8 rounded-lg bg-surface-container hover:bg-surface-container-high flex items-center justify-center"
                >
                  <PortalIcon name="close" className="text-[20px]" />
                </button>
              </div>

              <div className="flex items-start gap-3.5 mt-1">
                <div
                  className={`w-12 h-12 rounded-xl flex items-center justify-center font-headline font-bold text-lg shrink-0 ${connectProvider.badgeBg}`}
                >
                  {connectProvider.badgeText}
                </div>
                <div>
                  <div className="flex items-center gap-2.5">
                    <h2 className="text-xl font-headline font-bold text-on-surface">
                      Connect {connectProvider.name} Enterprise
                    </h2>
                    <span className="px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-[10px] font-extrabold uppercase">
                      {connectProvider.sdkVersion}
                    </span>
                  </div>
                  <p className="text-xs text-on-surface-variant mt-1">
                    Configure API authentication, webhook signing secrets, and automated failover routing policy.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              <div className="space-y-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface">
                  API Key &amp; Hardware Security Module Binding
                </h3>
                <div className="grid grid-cols-2 gap-3">
                  <label
                    className={`flex items-center gap-2.5 p-3 rounded-xl border cursor-pointer ${
                      envMode === "prod" ? "border-primary bg-primary/5" : "border-surface-container-high"
                    }`}
                  >
                    <input
                      type="radio"
                      name="env"
                      checked={envMode === "prod"}
                      onChange={() => setEnvMode("prod")}
                      className="accent-primary"
                    />
                    <div className="text-xs">
                      <span className="font-bold block">Production (Live)</span>
                      <span className="text-[11px] text-muted-foreground">Direct sovereign routing</span>
                    </div>
                  </label>
                  <label
                    className={`flex items-center gap-2.5 p-3 rounded-xl border cursor-pointer ${
                      envMode === "sandbox" ? "border-primary bg-primary/5" : "border-surface-container-high"
                    }`}
                  >
                    <input
                      type="radio"
                      name="env"
                      checked={envMode === "sandbox"}
                      onChange={() => setEnvMode("sandbox")}
                      className="accent-primary"
                    />
                    <div className="text-xs">
                      <span className="font-semibold block">Sandbox / Test Run</span>
                      <span className="text-[11px] text-muted-foreground">Simulated test personas</span>
                    </div>
                  </label>
                </div>

                <div>
                  <label className="text-xs font-semibold text-on-surface block mb-1.5">
                    {connectProvider.name} Live API Token
                  </label>
                  <div className="relative">
                    <input
                      type={revealToken ? "text" : "password"}
                      value={apiToken}
                      onChange={(e) => setApiToken(e.target.value)}
                      className="w-full h-10 ps-3.5 pe-20 rounded-xl bg-surface-container-low border border-surface-container-high font-mono text-xs text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                    <button
                      type="button"
                      onClick={() => setRevealToken((r) => !r)}
                      className="absolute end-2 top-1/2 -translate-y-1/2 px-2 py-1 rounded-md text-[11px] font-semibold text-muted-foreground hover:bg-surface-container"
                    >
                      {revealToken ? "Hide" : "Reveal"}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-on-surface block mb-1.5">
                    Ingress Webhook Listener URL
                  </label>
                  <div className="flex gap-2">
                    <input
                      readOnly
                      value={`https://api.terradesk.trade/v2/webhooks/kyc/${connectProvider.id}`}
                      className="flex-1 h-10 px-3.5 rounded-xl bg-surface-container-low/70 border border-surface-container-high font-mono text-xs text-on-surface-variant"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(
                          `https://api.terradesk.trade/v2/webhooks/kyc/${connectProvider.id}`
                        );
                        toast({ title: "Webhook URL Copied" });
                      }}
                      className="px-3.5 h-10 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-semibold flex items-center gap-1.5"
                    >
                      <PortalIcon name="content_copy" className="text-[16px]" />
                      <span>Copy</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface">
                  Orchestration &amp; Failover Policy
                </h3>
                <label
                  className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer ${
                    routingRole === "primary" ? "border-primary bg-primary/5" : "border-surface-container-high"
                  }`}
                >
                  <input
                    type="radio"
                    name="routing_role"
                    checked={routingRole === "primary"}
                    onChange={() => setRoutingRole("primary")}
                    className="mt-0.5 accent-primary"
                  />
                  <div className="text-xs">
                    <span className="font-bold text-on-surface block">Primary Active Provider</span>
                    <span className="text-on-surface-variant text-[11px]">
                      Route 100% of new trader onboarding verification sessions to {connectProvider.name}.
                    </span>
                  </div>
                </label>
                <label
                  className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer ${
                    routingRole === "failover" ? "border-primary bg-primary/5" : "border-surface-container-high"
                  }`}
                >
                  <input
                    type="radio"
                    name="routing_role"
                    checked={routingRole === "failover"}
                    onChange={() => setRoutingRole("failover")}
                    className="mt-0.5 accent-primary"
                  />
                  <div className="text-xs">
                    <span className="font-bold text-primary block">Secondary Automatic Failover (Standby Guard)</span>
                    <span className="text-on-surface-variant text-[11px]">
                      Failover automatically when primary P95 latency exceeds threshold.
                    </span>
                  </div>
                </label>

                <div className="grid grid-cols-2 gap-4">
                  <div className="p-3 rounded-xl bg-surface-container-low">
                    <label className="text-[11px] font-semibold text-muted-foreground uppercase block mb-1">
                      Latency Threshold
                    </label>
                    <input
                      value={latencyThreshold}
                      onChange={(e) => setLatencyThreshold(e.target.value)}
                      className="w-full h-8 px-2.5 rounded-lg bg-surface-container font-mono text-xs font-bold"
                    />
                  </div>
                  <div className="p-3 rounded-xl bg-surface-container-low">
                    <label className="text-[11px] font-semibold text-muted-foreground uppercase block mb-1">
                      Daily Volume Throttle
                    </label>
                    <input
                      value={dailyThrottle}
                      onChange={(e) => setDailyThrottle(e.target.value)}
                      className="w-full h-8 px-2.5 rounded-lg bg-surface-container font-mono text-xs font-bold"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <label className="text-xs font-semibold text-on-surface block">
                  Cloud Region &amp; Biometric Vault Persistence
                </label>
                <select
                  value={sovereignRegion}
                  onChange={(e) => setSovereignRegion(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-surface-container-high text-xs font-semibold"
                >
                  <option>EU-West-1 (Dublin, Ireland) — GDPR Compliant Sovereign Partition</option>
                  <option>US-East-1 (N. Virginia) — SEC 17a-4 Enclave</option>
                  <option>AP-Southeast-1 (Singapore) — MAS Compliant Mesh</option>
                </select>
                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-surface-container-low/70 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hsmAttested}
                    onChange={(e) => setHsmAttested(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-primary"
                  />
                  <span className="text-[11px] text-on-surface-variant leading-relaxed">
                    I verify this provider key is authorized under FINRA Rule 4511 &amp; SEC Rule 17a-4.
                  </span>
                </label>
              </div>
            </div>

            <div className="p-6 border-t border-surface-container-high/70 bg-surface-container-low/60 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setConnectProviderId(null)}
                className="px-4 py-2.5 rounded-xl bg-surface-container text-xs font-semibold"
              >
                Cancel
              </button>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    const ms = Math.floor(18 + Math.random() * 19);
                    setLastPingMs(ms);
                    toast({
                      title: `${connectProvider.name} Handshake OK`,
                      description: `Mutual TLS 1.3 ping verified in ${ms}ms.`,
                    });
                  }}
                  className="px-4 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high border border-surface-container-high text-xs font-semibold flex items-center gap-2"
                >
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Test Ping ({lastPingMs}ms)</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveProvider}
                  className="px-6 py-2.5 rounded-xl bg-primary text-primary-foreground font-bold text-xs shadow-sm flex items-center gap-1.5"
                >
                  <PortalIcon name="check" className="text-[18px]" />
                  <span>Save &amp; Deploy Provider Adapter</span>
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Provider Details Drawer */}
      {detailProvider && (
        <div
          onClick={() => setDetailProviderId(null)}
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex justify-end"
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-surface-container-lowest h-full shadow-2xl flex flex-col justify-between p-6 overflow-y-auto"
          >
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center font-headline font-bold text-base ${detailProvider.badgeBg}`}
                  >
                    {detailProvider.badgeText}
                  </div>
                  <div>
                    <h2 className="font-headline font-bold text-xl text-on-surface">{detailProvider.name}</h2>
                    <p className="text-xs text-muted-foreground">{detailProvider.tagline}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailProviderId(null)}
                  className="w-8 h-8 rounded-full bg-surface-container flex items-center justify-center"
                >
                  <PortalIcon name="close" className="text-[18px]" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="p-3 rounded-xl bg-surface-container-low">
                  <span className="text-[10px] uppercase font-bold text-muted-foreground block">Approval</span>
                  <span className="text-base font-mono font-bold text-primary">{detailProvider.approvalRate}%</span>
                </div>
                <div className="p-3 rounded-xl bg-surface-container-low">
                  <span className="text-[10px] uppercase font-bold text-muted-foreground block">P95 Latency</span>
                  <span className="text-base font-mono font-bold">{detailProvider.latencySec}s</span>
                </div>
                <div className="p-3 rounded-xl bg-surface-container-low">
                  <span className="text-[10px] uppercase font-bold text-muted-foreground block">SDK Version</span>
                  <span className="text-base font-mono font-bold">{detailProvider.sdkVersion}</span>
                </div>
              </div>

              <div className="space-y-2">
                <span className="text-xs font-bold uppercase text-muted-foreground block">Certified Capabilities</span>
                <div className="flex flex-wrap gap-1.5">
                  {detailProvider.attributes.map((a) => (
                    <span key={a} className="px-2.5 py-1 rounded-full bg-primary/10 text-primary text-xs font-semibold">
                      {a}
                    </span>
                  ))}
                </div>
              </div>

              <ul className="space-y-2 text-xs text-on-surface">
                {detailProvider.bullets.map((b) => (
                  <li key={b} className="p-3 rounded-xl bg-surface-container-low flex items-start gap-2">
                    <PortalIcon name="check_circle" className="text-primary text-[16px] shrink-0 mt-0.5" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-4 border-t border-surface-container-high flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDetailProviderId(null)}
                className="px-4 py-2 rounded-xl bg-surface-container text-xs font-semibold"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => openConnectDrawer(detailProvider)}
                className="px-5 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold"
              >
                Configure Adapter
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Side-by-Side Comparison Spec Matrix Modal */}
      {specModalOpen && (
        <div
          onClick={() => setSpecModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-stone-900/60 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-5xl w-full bg-[#faf8f5] border border-[#e7e3dc] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
          >
            <div className="p-6 border-b border-[#e7e3dc] flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-1.5">
                  <span className="bg-[#eaf2ec] text-[#345c41] font-bold text-[11px] px-2.5 py-1 rounded-full uppercase">
                    Provider Head-to-Head Matrix
                  </span>
                </div>
                <h2 className="text-2xl font-headline font-bold text-on-surface">
                  {comparedProviders[0].name} vs. {comparedProviders[1].name} — Technical Comparison
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSpecModalOpen(false)}
                className="w-9 h-9 rounded-xl bg-surface-container flex items-center justify-center"
              >
                <PortalIcon name="close" className="text-[20px]" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              <table className="w-full text-start text-xs">
                <thead>
                  <tr className="border-b border-[#e7e3dc] text-muted-foreground uppercase text-[10px]">
                    <th className="py-3 px-4 w-1/3">Dimension</th>
                    <th className="py-3 px-4 w-1/3 text-primary font-bold">{comparedProviders[0].name}</th>
                    <th className="py-3 px-4 w-1/3 font-bold">{comparedProviders[1].name}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e7e3dc]">
                  <tr>
                    <td className="py-3 px-4 font-semibold text-muted-foreground">Approval Rate</td>
                    <td className="py-3 px-4 font-mono font-bold text-primary">
                      {comparedProviders[0].approvalRate}%
                    </td>
                    <td className="py-3 px-4 font-mono font-bold">{comparedProviders[1].approvalRate}%</td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-semibold text-muted-foreground">P95 Verification Latency</td>
                    <td className="py-3 px-4 font-mono">{comparedProviders[0].latencySec}s</td>
                    <td className="py-3 px-4 font-mono">{comparedProviders[1].latencySec}s</td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-semibold text-muted-foreground">Pricing Model</td>
                    <td className="py-3 px-4">{comparedProviders[0].priceLabel}</td>
                    <td className="py-3 px-4">{comparedProviders[1].priceLabel}</td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-semibold text-muted-foreground">Jurisdictional Coverage</td>
                    <td className="py-3 px-4">{comparedProviders[0].coverageLabel}</td>
                    <td className="py-3 px-4">{comparedProviders[1].coverageLabel}</td>
                  </tr>
                  <tr>
                    <td className="py-3 px-4 font-semibold text-muted-foreground">Compliance Attestations</td>
                    <td className="py-3 px-4">{comparedProviders[0].attributes.join(", ")}</td>
                    <td className="py-3 px-4">{comparedProviders[1].attributes.join(", ")}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="p-5 border-t border-[#e7e3dc] flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleDownloadSpecDiff}
                className="px-3.5 py-2 rounded-xl bg-surface-container text-xs font-semibold flex items-center gap-1.5 border border-[#e7e3dc]"
              >
                <PortalIcon name="download" className="text-[16px]" />
                <span>Download Spec Diff</span>
              </button>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setSpecModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-surface-container text-xs font-semibold"
                >
                  Keep Existing Primary ({primaryProvider.name})
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchPrimary(comparedProviders[1])}
                  className="px-5 py-2.5 rounded-xl bg-[#4a7c59] text-white text-xs font-bold flex items-center gap-2"
                >
                  <span>Switch Primary Provider to {comparedProviders[1].name}</span>
                  <PortalIcon name="arrow_forward" className="text-[16px]" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
