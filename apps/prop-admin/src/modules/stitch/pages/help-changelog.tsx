"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { usePlatform } from "@/lib/platform/platform-context";

interface ChangelogRelease {
  id: string;
  version: string;
  family: "v2.4.x" | "v2.3.x" | "v2.2.x";
  badge: string;
  tone: "Major" | "Minor" | "Patch";
  timeframe: "30d" | "90d" | "2025";
  dateLabel: string;
  dateTime: string;
  summary: string;
  commitHash: string;
  signedBy: string;
  categories: Array<"features" | "fixes" | "security" | "breaking">;
  features: Array<{ area: string; title: string; detail: string }>;
  fixes: Array<{ title: string; detail: string }>;
  security: Array<{ title: string; detail: string }>;
  breaking: Array<{ title: string; detail: string; code?: string }>;
  fullNotes: string[];
  hasMigrationGuide?: boolean;
}

const RELEASES: ChangelogRelease[] = [
  {
    id: "rel-2.4.2",
    version: "v2.4.2",
    family: "v2.4.x",
    badge: "Latest · Live in Production",
    tone: "Minor",
    timeframe: "30d",
    dateLabel: "May 18, 2025 (10:14 UTC)",
    dateTime: "2025-05-18T10:14:00Z",
    summary:
      "Multi-tenant FIX 4.4 Bridge failover latency optimizations, institutional KYC Sumsub Webhook replay sandbox, and double-entry ledger audit verification.",
    commitHash: "#8f2a4b88",
    signedBy: "Marcus Vance (Principal Eng)",
    categories: ["features", "fixes", "security"],
    features: [
      {
        area: "Core Trading",
        title: "Dynamic SL/TP modification without socket reconnect",
        detail:
          "The MT5 bridge adapter now handles on-the-fly stop loss and take profit parameter revisions in a zero-downtime hot pipe, lowering tick-lock latency from 42ms to <2ms.",
      },
      {
        area: "KYC",
        title: "Real-time Sumsub identity document OCR parity check",
        detail:
          "Automated cross-referencing between passport MRZ data and user payout billing address directly inside the KYC Record Detail inspector view.",
      },
      {
        area: "Affiliates",
        title: "Tiered payout sub-allocation splits",
        detail:
          "Proprietary multi-tier affiliate tracking allows institutional IB partner chains with customizable commission splits across multi-account challenges.",
      },
      {
        area: "Risk Engine",
        title: "Trailing max drawdown recalculation tick buffer",
        detail:
          "Eliminated false liquidation calls during extreme market opening spreads by introducing high-water mark floating tick smoothing.",
      },
    ],
    fixes: [
      {
        title: "Resolved edge-case tick discrepancy in XAUUSD",
        detail:
          "Fixed rounding artifact occurring specifically during the London/NY session overlap window when bridging synthetic liquidity pools.",
      },
      {
        title: "Corrected coupon code uppercase normalization",
        detail:
          "White-label checkout flow now reliably sanitizes whitespace and enforces strict alphanumeric casing before challenge token generation.",
      },
      {
        title: "Fixed trader timeline timestamp drift on high-DPI displays",
        detail: "Resolved SVG canvas alignment jitter on 4K multi-monitor trading terminals.",
      },
    ],
    security: [
      {
        title: "mTLS Cipher Upgrade for LD4 Equinix",
        detail: "Upgraded mTLS cipher suite for cross-connect enclaves to TLS 1.3 strict with ephemeral ECDHE keys.",
      },
      {
        title: "SEC Rule 17a-4 WORM Merkle Root Stamp",
        detail: "Enforced immutable cryptographic proof hashing on all bulk institutional payout batch approvals.",
      },
    ],
    breaking: [],
    fullNotes: [
      "FIX 4.4 Bridge failover latency dropped from 42ms p99 to 1.8ms across Equinix LD4 and NY4 cross-connects.",
      "Sumsub webhook sandbox replay now supports deterministic payload signing with HMAC-SHA256 verification.",
      "Double-entry ledger verification runs continuously at 30-second checkpoints with zero reconciliation drift.",
    ],
  },
  {
    id: "rel-2.4.1",
    version: "v2.4.1",
    family: "v2.4.x",
    badge: "Patch Release",
    tone: "Patch",
    timeframe: "30d",
    dateLabel: "May 11, 2025 (16:45 UTC)",
    dateTime: "2025-05-11T16:45:00Z",
    summary: "FIX Heartbeat calibration, Stripe dispute webhook idempotency, and Sentinel connection leak remediation.",
    commitHash: "#3d1c9902",
    signedBy: "PFAAS Release Bot",
    categories: ["fixes", "security"],
    features: [],
    fixes: [
      {
        title: "FIX Heartbeat ping timeout calibration",
        detail:
          "Adjusted ping tolerance threshold to 4,500ms on secondary NY4 cross-links to prevent transient connection drops during high volatility spikes.",
      },
      {
        title: "Stripe dispute webhook signature idempotency",
        detail:
          "Ensured multi-tenant webhook handler suppresses duplicate chargeback notices within a 300-second window.",
      },
      {
        title: "Trader comparison chart legend rendering fix",
        detail:
          "Corrected color swatches overlapping on high contrast displays when tracking over 5 simultaneous prop account challenges.",
      },
      {
        title: "Redis memory leak patch",
        detail: "Resolved connection leak in Redis Sentinel cluster orchestrator under tenant telemetry streaming load.",
      },
    ],
    security: [
      {
        title: "Session cookie rotation hardening",
        detail:
          "Enforced immediate invalidation of legacy auth tokens upon Level-5 Super-Admin tenant impersonation termination.",
      },
    ],
    breaking: [],
    fullNotes: [
      "Applied hotfix patch 2.4.1 across all primary production nodes with zero downtime rolling restart.",
      "Session cookie key rotation verified under NIST SP 800-63B compliance checks.",
    ],
  },
  {
    id: "rel-2.4.0",
    version: "v2.4.0",
    family: "v2.4.x",
    badge: "Major Architecture Milestone",
    tone: "Major",
    timeframe: "30d",
    dateLabel: "Apr 28, 2025 (09:00 UTC)",
    dateTime: "2025-04-28T09:00:00Z",
    summary:
      "Launch of Modular Micro-Frontend Runtime (Nitro Engine) and Event Bus streaming ring. Tenants can now deploy isolated trading desk modules without whole-canvas cold redeployments.",
    commitHash: "#a7184ef1",
    signedBy: "PFAAS Architecture Council",
    categories: ["features", "breaking", "security"],
    hasMigrationGuide: true,
    features: [
      {
        area: "Runtime",
        title: "Micro-frontend Independent Bundling",
        detail: "Webpack 5 Module Federation integration allows tenant risk teams to ship desk-level extensions within 90-second CI/CD pipelines.",
      },
      {
        area: "Event Bus",
        title: "ZeroMQ Ultra-Low Latency Event Ring",
        detail: "Replaced HTTP poller with high-throughput circular IPC buffer handling >1.8M trade events per second across all 8 live prop tenants.",
      },
      {
        area: "Branding",
        title: "Unified Design Token Resolver",
        detail: "Native CSS Custom Property injection pipeline for real-time multi-tenant whitelabel branding overrides.",
      },
      {
        area: "Ledger",
        title: "Institutional Ledger Double-Entry Engine",
        detail: "Continuous cryptographic reconciliation of payouts, challenge fees, and refund debits with zero drift.",
      },
    ],
    fixes: [],
    security: [
      {
        title: "Nitro Enclave Hardware Memory Isolation",
        detail:
          "Cryptographic memory isolation enabled across AWS c6i.metal nodes hosting isolated tenant ledger databases, preventing cross-tenant memory inspection.",
      },
    ],
    breaking: [
      {
        title: "REST /v1/traders/sync Endpoint Deprecated",
        detail: "Legacy REST polling endpoint has entered the 90-day sunset cycle. All broker bridges must migrate to the bidirectional gRPC StreamBridge service.",
        code: "gRPC StreamBridge",
      },
      {
        title: "Granular 142-Scope RBAC Schema Migration",
        detail: "Role permissions schema updated from monolithic tiers to granular permission scopes. Run the automated tenant migration script in the Institutional Protocols portal.",
      },
    ],
    fullNotes: [
      "Migration Guide: Run `npx pfaas-rbac migrate --schema v2.4` on legacy tenants prior to enabling granular scope overrides.",
      "gRPC StreamBridge clients must pass TLS client cert CN matching tenant enclave ID.",
    ],
  },
  {
    id: "rel-2.3.4",
    version: "v2.3.4",
    family: "v2.3.x",
    badge: "Patch Release",
    tone: "Patch",
    timeframe: "90d",
    dateLabel: "Apr 14, 2025",
    dateTime: "2025-04-14T12:00:00Z",
    summary: "Equinix LD4 Fiber Switch Overlap Auto-Reroute",
    commitHash: "#9e410b7c",
    signedBy: "Infrastructure Mesh Ops",
    categories: ["fixes"],
    features: [],
    fixes: [
      {
        title: "LD4 optical switch failover",
        detail: "Eliminated sub-second packet reordering across dual dark-fiber trunks during NY/London session handoff.",
      },
      {
        title: "5 stability bug fixes",
        detail: "Addressed edge-case payout webhook retry backoff jitter and CSV header escaping for UTF-8 BOM.",
      },
    ],
    security: [],
    breaking: [],
    fullNotes: ["Verified sub-2ms optical switch reroute across Equinix LD4 primary/backup fiber pairs."],
  },
  {
    id: "rel-2.3.3",
    version: "v2.3.3",
    family: "v2.3.x",
    badge: "Minor Release",
    tone: "Minor",
    timeframe: "2025",
    dateLabel: "Mar 29, 2025",
    dateTime: "2025-03-29T14:30:00Z",
    summary: "Payout Batch Export for Deel & Wise API v3 Integration",
    commitHash: "#6b1920aa",
    signedBy: "Treasury Automation Team",
    categories: ["features", "fixes"],
    features: [
      {
        area: "Payouts",
        title: "Wise API v3 & Deel Mass Payout Batch Export",
        detail: "Direct SEPA/SWIFT & USDC settlement batch reconciliation with automated webhook state syncing.",
      },
    ],
    fixes: [
      {
        title: "2 settlement reporting fixes",
        detail: "Corrected FX mid-market rounding on EUR-denominated trader disbursements.",
      },
    ],
    security: [],
    breaking: [],
    fullNotes: ["Includes automated batch CSV + JSON payload signer for Deel and Wise v3 payout rails."],
  },
];

function triggerDownload(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function HelpChangelogStitchPage() {
  const { navigate } = usePlatform();
  const [so0, setSo0] = React.useState(false);

  const [search, setSearch] = React.useState("");
  const [versionFamily, setVersionFamily] = React.useState("all");
  const [categoryFilter, setCategoryFilter] = React.useState("all");
  const [toneFilter, setToneFilter] = React.useState("all");
  const [timeframeFilter, setTimeframeFilter] = React.useState("90d");

  const [readIds, setReadIds] = React.useState<string[]>(["rel-2.4.1"]);
  const [expandedNotesId, setExpandedNotesId] = React.useState<string | null>(null);
  const [inspectRelease, setInspectRelease] = React.useState<ChangelogRelease | null>(null);

  // Subscribe drawer state
  const [emailEnabled, setEmailEnabled] = React.useState(true);
  const [emails, setEmails] = React.useState<string[]>(["dev-ops@alphacapital.io", "cto-desk@alphacapital.io"]);
  const [newEmail, setNewEmail] = React.useState("");
  const [cadence, setCadence] = React.useState<"instant" | "weekly">("instant");
  const [slackEnabled, setSlackEnabled] = React.useState(true);
  const [slackUrl, setSlackUrl] = React.useState("https://hooks.slack.com/services/T04G/B092A/9841829...");
  const [slackChannel, setSlackChannel] = React.useState("#platform-engineering-releases");
  const [discordEnabled, setDiscordEnabled] = React.useState(false);
  const [discordUrl, setDiscordUrl] = React.useState("");
  const [discordSecret, setDiscordSecret] = React.useState("");
  const [rssCopied, setRssCopied] = React.useState(false);
  const [subCategories, setSubCategories] = React.useState<string[]>([
    "features",
    "fixes",
    "breaking",
    "security",
  ]);
  const [releaseToneSub, setReleaseToneSub] = React.useState<"all" | "major_minor" | "critical">("all");

  useEscapeKey(so0, () => setSo0(false));
  useEscapeKey(Boolean(inspectRelease), () => setInspectRelease(null));

  const filteredReleases = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return RELEASES.filter((r) => {
      if (versionFamily !== "all" && r.family !== versionFamily) return false;
      if (categoryFilter !== "all" && !r.categories.includes(categoryFilter as ChangelogRelease["categories"][number])) {
        return false;
      }
      if (toneFilter !== "all" && r.tone.toLowerCase() !== toneFilter) return false;
      if (timeframeFilter === "30d" && r.timeframe !== "30d") return false;
      if (timeframeFilter === "90d" && r.timeframe === "2025") return false;
      if (!q) return true;
      const haystack = [
        r.version,
        r.summary,
        r.commitHash,
        r.signedBy,
        ...r.features.map((f) => `${f.area} ${f.title} ${f.detail}`),
        ...r.fixes.map((f) => `${f.title} ${f.detail}`),
        ...r.security.map((s) => `${s.title} ${s.detail}`),
        ...r.breaking.map((b) => `${b.title} ${b.detail}`),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [search, versionFamily, categoryFilter, toneFilter, timeframeFilter]);

  const toggleMarkRead = (id: string, version: string) => {
    const wasRead = readIds.includes(id);
    setReadIds((prev) => (wasRead ? prev.filter((x) => x !== id) : [...prev, id]));
    toast({
      title: wasRead ? `${version} marked unread` : `${version} marked as read`,
      description: wasRead ? "Restored to active release review list." : "Acknowledged by operator in changelog ledger.",
    });
  };

  const handleDownloadArchive = () => {
    triggerDownload(
      "platform-changelog-archive.json",
      JSON.stringify({ exportedAt: new Date().toISOString(), releases: filteredReleases }, null, 2),
      "application/json",
    );
    recordAudit({
      action: "Downloaded changelog JSON archive",
      entity: "documentation",
      entityId: "changelog-archive",
      summary: `Exported ${filteredReleases.length} platform release notes to JSON.`,
    });
    toast({ title: "Archive downloaded", description: `Saved ${filteredReleases.length} release entries (.json).` });
  };

  const handleDownloadRss = () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>Prop-Admin Platform Changelog</title>${RELEASES.map(
      (r) => `<item><title>${r.version} (${r.tone})</title><pubDate>${r.dateTime}</pubDate><description>${r.summary}</description></item>`,
    ).join("")}</channel></rss>`;
    triggerDownload("platform-changelog-feed.xml", xml, "application/rss+xml");
    toast({ title: "RSS feed exported", description: "Downloaded changelog XML feed for aggregators & CI." });
  };

  const handleCopyRssUrl = async () => {
    const url = "https://api.terradesk.io/v1/changelog/feed.xml?token=rss_94a7c88b";
    try {
      await navigator.clipboard?.writeText(url);
    } catch {
      // Fallback
    }
    setRssCopied(true);
    window.setTimeout(() => setRssCopied(false), 2000);
    toast({ title: "RSS feed URL copied", description: url });
  };

  const handleAddEmail = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      const val = newEmail.trim().replace(/,$/, "");
      if (val && val.includes("@") && !emails.includes(val)) {
        setEmails((prev) => [...prev, val]);
        setNewEmail("");
      }
    }
  };

  const toggleSubCategory = (cat: string) => {
    setSubCategories((prev) =>
      prev.includes(cat) ? (prev.length > 1 ? prev.filter((c) => c !== cat) : prev) : [...prev, cat],
    );
  };

  const configuredChannels = [emailEnabled, slackEnabled, discordEnabled].filter(Boolean).length;

  return (
    <>
      <div className="flex flex-col w-full">
        <div className="px-8 py-8 max-w-7xl mx-auto w-full space-y-10">
          <header className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <nav className="flex items-center gap-2 text-xs text-on-surface-variant font-medium">
                <button
                  type="button"
                  onClick={() => navigate("overview")}
                  className="hover:text-primary transition-colors cursor-pointer"
                >
                  Platform Governance
                </button>
                <span className="text-muted-foreground/60">/</span>
                <button
                  type="button"
                  onClick={() => navigate("help")}
                  className="hover:text-primary transition-colors cursor-pointer"
                >
                  Documentation &amp; Help
                </button>
                <span className="text-muted-foreground/60">/</span>
                <span className="text-on-surface font-semibold">What's New &amp; Changelog</span>
              </nav>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-secondary-container text-on-secondary-container text-[11px] font-semibold tracking-wide">
                <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>
                <span>PLATFORM RELEASE CHANNEL: Production LD4/NY4 Mesh · Kernel v4.2.8 · SemVer Validated</span>
              </div>
            </div>
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pt-2">
              <div className="space-y-2 max-w-3xl">
                <h1 className="font-headline text-3xl sm:text-4xl font-bold tracking-tight text-on-surface">
                  What's New &amp; Platform Changelog
                </h1>
                <p className="text-on-surface-variant text-sm sm:text-base leading-relaxed">
                  Chronological ledger of platform updates, micro-frontend runtime enhancements, liquidity bridge optimizations, security patches, and regulatory compliance updates.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface text-xs font-semibold shadow-sm transition-all"
                  onClick={() => setSo0(true)}
                >
                  <PortalIcon name="notifications_active" className="text-[18px] text-primary" />
                  <span>Subscribe to Updates</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadRss}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold shadow-sm transition-all"
                >
                  <PortalIcon name="rss_feed" className="text-[17px] text-tertiary" />
                  <span>RSS Feed ↗</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadArchive}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface text-xs font-semibold shadow-sm transition-all"
                >
                  <PortalIcon name="data_object" className="text-[17px]" />
                  <span>Archive (.json)</span>
                </button>
              </div>
            </div>
          </header>

          <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="relative overflow-hidden p-6 rounded-xl bg-surface-container shadow-sm flex flex-col justify-between">
              <div className="flex items-start justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">Releases (Last 30 Days)</span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-primary/10 text-primary">
                  <PortalIcon name="trending_up" className="text-[14px]" />
                  +2 vs prev period
                </span>
              </div>
              <div className="mt-4 flex items-baseline gap-3">
                <span className="font-headline text-3xl font-bold text-on-surface">{RELEASES.length} Releases</span>
                <span className="text-xs text-on-surface-variant">1 Major · 2 Minor · 2 Patch</span>
              </div>
              <div className="mt-4 pt-4 border-t-0 flex items-center justify-between text-xs text-on-surface-variant">
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-primary"></span>
                  SemVer Cadence Normal
                </span>
                <span className="font-medium text-on-surface">{readIds.length} / {RELEASES.length} Marked Read</span>
              </div>
            </div>
            <div className="relative overflow-hidden p-6 rounded-xl bg-surface-container shadow-sm flex flex-col justify-between">
              <div className="flex items-start justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">Features Deployed</span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-primary/10 text-primary">
                  <PortalIcon name="speed" className="text-[14px]" />
                  +12% velocity
                </span>
              </div>
              <div className="mt-4 flex items-baseline gap-3">
                <span className="font-headline text-3xl font-bold text-on-surface">28 Features</span>
                <span className="text-xs text-on-surface-variant">Trading · Risk · KYC</span>
              </div>
              <div className="mt-4 pt-4 flex items-center justify-between text-xs text-on-surface-variant">
                <span>Sprint Cycle: Bi-Weekly</span>
                <span className="font-semibold text-primary">Nitro MFE Engine</span>
              </div>
            </div>
            <div className="relative overflow-hidden p-6 rounded-xl bg-surface-container shadow-sm flex flex-col justify-between">
              <div className="flex items-start justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">Fixes &amp; Stability</span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-primary/15 text-primary">
                  <PortalIcon name="verified" className="text-[14px]" />
                  99.99% Deploy Success
                </span>
              </div>
              <div className="mt-4 flex items-baseline gap-3">
                <span className="font-headline text-3xl font-bold text-on-surface">49 Items Resolved</span>
              </div>
              <div className="mt-4 pt-4 flex items-center justify-between text-xs text-on-surface-variant">
                <span>Zero Critical Regressions</span>
                <span className="font-medium text-on-surface">Avg MTTR: 14m</span>
              </div>
            </div>
          </section>

          <section className="sticky top-16 z-30 p-4 rounded-xl bg-surface-container-low shadow-md backdrop-blur-md">
            <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[260px]">
                <PortalIcon name="search" className="absolute start-3.5 top-1/2 -translate-y-1/2 text-[18px] text-on-surface-variant" />
                <input
                  className="w-full bg-surface-container ps-10 pe-4 py-2.5 rounded-xl text-xs text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:ring-1 focus:ring-primary shadow-inner"
                  id="changelog-search"
                  placeholder="Search release notes, PR references, commit hashes..."
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <div className="relative">
                  <select
                    value={versionFamily}
                    onChange={(e) => setVersionFamily(e.target.value)}
                    className="appearance-none bg-surface-container hover:bg-surface-container-high text-on-surface ps-3 pe-8 py-2.5 rounded-xl font-medium focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer shadow-sm"
                  >
                    <option value="all">All Versions (v2.0 – v2.4.2)</option>
                    <option value="v2.4.x">v2.4.x Family</option>
                    <option value="v2.3.x">v2.3.x Family</option>
                    <option value="v2.2.x">v2.2.x Family</option>
                  </select>
                  <PortalIcon name="expand_more" className="absolute end-2.5 top-1/2 -translate-y-1/2 text-[16px] text-on-surface-variant pointer-events-none" />
                </div>
                <div className="relative">
                  <select
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className="appearance-none bg-surface-container hover:bg-surface-container-high text-on-surface ps-3 pe-8 py-2.5 rounded-xl font-medium focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer shadow-sm"
                  >
                    <option value="all">All Categories</option>
                    <option value="features">Features Only</option>
                    <option value="fixes">Bug Fixes Only</option>
                    <option value="security">Security &amp; Compliance</option>
                    <option value="breaking">Breaking Changes</option>
                  </select>
                  <PortalIcon name="expand_more" className="absolute end-2.5 top-1/2 -translate-y-1/2 text-[16px] text-on-surface-variant pointer-events-none" />
                </div>
                <div className="relative">
                  <select
                    value={toneFilter}
                    onChange={(e) => setToneFilter(e.target.value)}
                    className="appearance-none bg-surface-container hover:bg-surface-container-high text-on-surface ps-3 pe-8 py-2.5 rounded-xl font-medium focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer shadow-sm"
                  >
                    <option value="all">All Tones</option>
                    <option value="major">Major Releases</option>
                    <option value="minor">Minor Releases</option>
                    <option value="patch">Patches</option>
                  </select>
                  <PortalIcon name="expand_more" className="absolute end-2.5 top-1/2 -translate-y-1/2 text-[16px] text-on-surface-variant pointer-events-none" />
                </div>
                <div className="relative">
                  <select
                    value={timeframeFilter}
                    onChange={(e) => setTimeframeFilter(e.target.value)}
                    className="appearance-none bg-surface-container hover:bg-surface-container-high text-on-surface ps-3 pe-8 py-2.5 rounded-xl font-medium focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer shadow-sm"
                  >
                    <option value="90d">Past 90 Days</option>
                    <option value="30d">Past 30 Days</option>
                    <option value="all">All-Time Archive</option>
                  </select>
                  <PortalIcon name="expand_more" className="absolute end-2.5 top-1/2 -translate-y-1/2 text-[16px] text-on-surface-variant pointer-events-none" />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setVersionFamily("all");
                    setCategoryFilter("all");
                    setToneFilter("all");
                    setTimeframeFilter("all");
                  }}
                  className="px-3 py-2 text-xs font-semibold text-on-surface-variant hover:text-error transition-colors"
                >
                  Clear
                </button>
              </div>
            </div>
            <div className="mt-3 pt-3 flex items-center justify-between text-[11px] text-on-surface-variant">
              <span className="font-medium">
                Displaying <strong className="text-on-surface font-bold">{filteredReleases.length} releases</strong>
              </span>
              <div className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                <span>Feed Synchronized with GitHub Enterprise Mesh (Tag: refs/tags/v2.4.2)</span>
              </div>
            </div>
          </section>

          <section className="relative space-y-10 ps-4 sm:ps-8">
            <div className="absolute start-4 sm:start-8 top-6 bottom-6 w-0.5 bg-surface-container-highest -translate-x-1/2"></div>
            {filteredReleases.length === 0 ? (
              <div className="p-8 rounded-xl bg-surface-container text-center space-y-2 ms-8">
                <p className="text-sm font-semibold text-on-surface">No changelog entries match your filter criteria</p>
                <p className="text-xs text-on-surface-variant">Clear or broaden version, category, or search keywords.</p>
              </div>
            ) : (
              filteredReleases.map((rel) => {
                const isRead = readIds.includes(rel.id);
                const isExpanded = expandedNotesId === rel.id;
                const isCompact = rel.version === "v2.3.4" || rel.version === "v2.3.3";

                if (isCompact) {
                  return (
                    <article
                      key={rel.id}
                      className="relative flex items-center justify-between p-4 rounded-xl bg-surface-container hover:bg-surface-container-high transition-colors"
                    >
                      <div className="absolute -start-3.5 sm:-start-3.5 w-7 h-7 rounded-full bg-surface-container-highest text-on-surface-variant flex items-center justify-center text-[12px] font-bold ring-4 ring-surface">
                        ·
                      </div>
                      <div className="flex flex-wrap items-center gap-3 ps-8 sm:ps-10 text-xs">
                        <span className="font-bold text-on-surface bg-surface-container-highest px-2 py-0.5 rounded">{rel.version}</span>
                        <span className="text-on-surface font-medium">{rel.summary}</span>
                        <span className="text-on-surface-variant text-[11px]">· {rel.dateLabel}</span>
                      </div>
                      <div className="flex items-center gap-3 text-xs">
                        <span className="text-on-surface-variant hidden sm:inline text-[11px]">
                          {rel.features.length} features · {rel.fixes.length} fixes
                        </span>
                        <button
                          type="button"
                          onClick={() => setInspectRelease(rel)}
                          className="text-primary hover:underline font-semibold flex items-center gap-1"
                        >
                          <span>Notes</span>
                          <PortalIcon name="arrow_forward" className="text-[14px]" />
                        </button>
                      </div>
                    </article>
                  );
                }

                return (
                  <article key={rel.id} className="relative flex flex-col gap-6 ps-8 sm:ps-10">
                    <div
                      className={`absolute -left-3.5 sm:-left-3.5 top-5 w-7 h-7 rounded-full flex items-center justify-center shadow-md ring-4 ring-surface ${
                        rel.tone === "Major"
                          ? "bg-tertiary text-on-tertiary"
                          : rel.version === "v2.4.2"
                            ? "bg-primary text-primary-foreground"
                            : "bg-surface-container-high text-on-surface-variant"
                      }`}
                    >
                      <PortalIcon
                        name={rel.tone === "Major" ? "stars" : rel.version === "v2.4.2" ? "check" : "build"}
                        className="text-[16px]"
                      />
                    </div>
                    <div className="p-6 sm:p-8 rounded-xl bg-surface-container shadow-md space-y-6">
                      <div
                        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 p-4 rounded-xl ${
                          rel.tone === "Major" ? "bg-tertiary-container/20" : "bg-surface-container-high/40"
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-3">
                          <span
                            className={`px-3 py-1 rounded-lg font-bold text-sm tracking-wide ${
                              rel.tone === "Major"
                                ? "bg-tertiary text-on-tertiary"
                                : rel.version === "v2.4.2"
                                  ? "bg-primary text-primary-foreground"
                                  : "bg-surface-container-highest text-on-surface"
                            }`}
                          >
                            {rel.version}
                          </span>
                          <span className="px-2.5 py-0.5 rounded-full bg-primary-fixed text-primary-foreground-fixed text-[11px] font-bold">
                            {rel.badge}
                          </span>
                          <span className="px-2.5 py-0.5 rounded-full bg-surface-container-highest text-on-surface-variant text-[11px] font-semibold">
                            {rel.tone} Release
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-xs text-on-surface-variant">
                          <PortalIcon name="calendar_today" className="text-[16px]" />
                          <time className="font-medium" dateTime={rel.dateTime}>
                            {rel.dateLabel}
                          </time>
                        </div>
                      </div>

                      <div className="p-4 rounded-xl bg-surface-container-low">
                        <p className="text-sm text-on-surface leading-relaxed font-medium">{rel.summary}</p>
                      </div>

                      {rel.features.length > 0 && (
                        <div className="space-y-3">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold tracking-wider uppercase text-primary">Features &amp; Capabilities</span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-primary/10 text-primary">
                              {rel.features.length} updates
                            </span>
                          </div>
                          <ul className="space-y-2.5">
                            {rel.features.map((f) => (
                              <li key={f.title} className="p-3 rounded-lg bg-surface-container-lowest/80 flex items-start gap-3 text-xs leading-relaxed">
                                <span className="px-2 py-0.5 rounded bg-surface-container-high text-on-surface text-[10px] font-bold shrink-0 mt-0.5">
                                  {f.area}
                                </span>
                                <div className="flex-1">
                                  <span className="font-semibold text-on-surface">{f.title}</span>
                                  <p className="text-on-surface-variant mt-0.5">{f.detail}</p>
                                </div>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {rel.fixes.length > 0 && (
                        <div className="space-y-3">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold tracking-wider uppercase text-on-surface-variant">Bug Fixes &amp; Stability</span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-surface-container-highest text-on-surface-variant">
                              {rel.fixes.length} fixes
                            </span>
                          </div>
                          <ul className="space-y-2.5">
                            {rel.fixes.map((fx) => (
                              <li key={fx.title} className="p-3 rounded-lg bg-surface-container-lowest/80 flex items-start gap-3 text-xs leading-relaxed">
                                <PortalIcon name="check_circle" className="text-[16px] text-on-surface-variant mt-0.5" />
                                <div className="flex-1">
                                  <span className="font-semibold text-on-surface">{fx.title}</span>
                                  <p className="text-on-surface-variant mt-0.5">{fx.detail}</p>
                                </div>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {rel.breaking.length > 0 && (
                        <div className="space-y-3">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold tracking-wider uppercase text-error">Breaking Changes &amp; Deprecations</span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-error-container text-destructive-foreground-container">
                              {rel.breaking.length} actions required
                            </span>
                          </div>
                          <div className="space-y-2 text-xs">
                            {rel.breaking.map((b) => (
                              <div key={b.title} className="p-3.5 rounded-xl bg-error-container/30 text-on-surface space-y-1">
                                <div className="flex items-center gap-2 font-bold text-error">
                                  <PortalIcon name="warning" className="text-[16px]" />
                                  <span>{b.title}</span>
                                </div>
                                <p className="text-on-surface-variant leading-relaxed">{b.detail}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {rel.security.length > 0 && (
                        <div className="space-y-3">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold tracking-wider uppercase text-tertiary">Security &amp; Compliance Enforcements</span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-fixed">
                              {rel.security.length} verified
                            </span>
                          </div>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {rel.security.map((s) => (
                              <div key={s.title} className="p-3.5 rounded-xl bg-surface-container-low flex items-start gap-3 text-xs">
                                <PortalIcon name="shield" className="text-[20px] text-primary shrink-0 mt-0.5" />
                                <div>
                                  <span className="font-bold text-on-surface">{s.title}</span>
                                  <p className="text-on-surface-variant mt-1 leading-relaxed">{s.detail}</p>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {isExpanded && (
                        <div className="p-4 rounded-xl bg-surface-container-lowest space-y-2 border border-primary/20">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-primary">Expanded Verification Notes</div>
                          <ul className="space-y-1.5 text-xs text-on-surface-variant list-disc ps-4">
                            {rel.fullNotes.map((line) => (
                              <li key={line}>{line}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      <div className="pt-4 flex flex-wrap items-center justify-between gap-4 text-xs text-on-surface-variant">
                        <div className="flex flex-wrap items-center gap-3">
                          <button
                            type="button"
                            onClick={() => setExpandedNotesId(isExpanded ? null : rel.id)}
                            className="px-3.5 py-1.5 rounded-lg bg-surface-container-highest hover:bg-surface-dim text-on-surface font-semibold transition-colors"
                          >
                            {isExpanded ? "Hide full release notes" : "View full release notes"}
                          </button>
                          {rel.hasMigrationGuide && (
                            <button
                              type="button"
                              onClick={() => {
                                triggerDownload(
                                  `${rel.version}-migration-guide.md`,
                                  `# ${rel.version} Migration Guide\n\n${rel.breaking.map((b) => `## ${b.title}\n${b.detail}\n`).join("\n")}`,
                                  "text/markdown",
                                );
                                toast({ title: "Migration guide downloaded", description: `${rel.version}-migration-guide.md saved.` });
                              }}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-tertiary text-on-tertiary font-bold hover:bg-tertiary/90 transition-colors"
                            >
                              <PortalIcon name="article" className="text-[16px]" />
                              <span>Migration Guide (.md)</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setInspectRelease(rel)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-container-high hover:bg-surface-container-highest text-on-surface font-medium transition-colors"
                          >
                            <span>Commit Manifest ({rel.commitHash}) ↗</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleMarkRead(rel.id, rel.version)}
                            className={`inline-flex items-center gap-1 font-semibold hover:underline ${
                              isRead ? "text-on-surface-variant" : "text-primary"
                            }`}
                          >
                            <PortalIcon name={isRead ? "done" : "check_circle"} className="text-[16px]" />
                            <span>{isRead ? "Marked as Read" : "Mark as Read"}</span>
                          </button>
                        </div>
                        <div className="flex items-center gap-2 text-[11px] font-mono">
                          <span className="bg-surface-container-high px-2 py-0.5 rounded text-on-surface">commit {rel.commitHash}</span>
                          <span>·</span>
                          <span>
                            Signed by: <strong className="text-on-surface font-sans">{rel.signedBy}</strong>
                          </span>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })
            )}
          </section>

          <section className="mt-12 p-8 rounded-xl bg-surface-container-high relative overflow-hidden shadow-sm">
            <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="space-y-2 max-w-xl">
                <div className="flex items-center gap-2">
                  <PortalIcon name="mark_email_read" className="text-primary text-[22px]" />
                  <h2 className="font-headline text-xl font-bold text-on-surface">Stay synchronized with platform releases</h2>
                </div>
                <p className="text-xs sm:text-sm text-on-surface-variant leading-relaxed">
                  Configure automated change notifications directly into your engineering Slack channels, Discord webhooks, or institutional email distribution lists.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setSo0(true)}
                  className="px-4 py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-semibold shadow-sm transition-all flex items-center gap-2"
                >
                  <PortalIcon name="add_alert" className="text-[18px]" />
                  <span>Configure Webhook Channel</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate("help-module-detail")}
                  className="px-4 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-highest text-on-surface text-xs font-semibold transition-all"
                >
                  API Documentation &amp; SDKs ↗
                </button>
              </div>
            </div>
            <div className="mt-6 pt-6 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-on-surface-variant">
              <div className="flex items-center gap-2">
                <PortalIcon name="code" className="text-primary text-[18px]" />
                <button
                  type="button"
                  onClick={() => setInspectRelease(RELEASES[0])}
                  className="hover:text-primary transition-colors text-start"
                >
                  Release Manifest &amp; Signatures
                </button>
              </div>
              <div className="flex items-center gap-2">
                <PortalIcon name="rss_feed" className="text-tertiary text-[18px]" />
                <button type="button" onClick={handleDownloadRss} className="hover:text-tertiary transition-colors text-start">
                  API Changelog RSS Feed
                </button>
              </div>
              <div className="flex items-center gap-2">
                <PortalIcon name="account_tree" className="text-on-surface-variant text-[18px]" />
                <button type="button" onClick={() => navigate("help")} className="hover:text-primary transition-colors text-start">
                  Platform Architecture &amp; Help Center
                </button>
              </div>
            </div>
          </section>
        </div>
      </div>

      {inspectRelease && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl bg-surface-container-lowest p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-primary">Cryptographic Release Manifest</span>
                <h3 className="text-lg font-headline font-bold text-on-surface mt-0.5">
                  {inspectRelease.version} · {inspectRelease.badge}
                </h3>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  {inspectRelease.commitHash} · Signed by {inspectRelease.signedBy}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close release notes"
                onClick={() => setInspectRelease(null)}
                className="p-1.5 rounded-lg hover:bg-surface-container text-on-surface-variant"
              >
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>
            <p className="text-xs text-on-surface leading-relaxed bg-surface-container-low p-3 rounded-xl">
              {inspectRelease.summary}
            </p>
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">Verified Release Checkpoints</div>
              <ul className="space-y-1.5 text-xs text-on-surface list-disc ps-4">
                {inspectRelease.fullNotes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  triggerDownload(`${inspectRelease.version}-notes.json`, JSON.stringify(inspectRelease, null, 2), "application/json");
                  toast({ title: "Release manifest downloaded", description: `${inspectRelease.version}-notes.json saved.` });
                }}
                className="px-3.5 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface"
              >
                Download JSON
              </button>
              <button
                type="button"
                onClick={() => setInspectRelease(null)}
                className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {so0 && (
        <div className="fixed inset-0 z-50 flex justify-end overflow-hidden">
          <div className="fixed inset-0 bg-stone-900/40 backdrop-blur-sm transition-opacity" onClick={() => setSo0(false)}></div>
          <div className="relative w-full max-w-xl bg-[#faf8f5] shadow-2xl border-s border-stone-200 z-50 h-full flex flex-col justify-between">
            <div className="px-6 py-5 border-b border-stone-200/80 bg-[#f5f1ea] shrink-0">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <span className="inline-block px-2.5 py-0.5 rounded-full bg-primary/10 text-primary text-[10px] font-bold tracking-wider uppercase mb-1.5">
                    RELEASE NOTIFICATIONS &amp; WEBHOOKS
                  </span>
                  <h2 className="font-headline text-xl font-bold text-on-surface tracking-tight">Subscribe to Platform Updates</h2>
                  <p className="text-xs text-on-surface-variant leading-relaxed mt-1">
                    Configure automated changelog broadcasts and notifications across engineering Slack channels, Discord webhooks, or institutional email distribution lists.
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close subscription sheet"
                  className="p-1.5 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
                  onClick={() => setSo0(false)}
                >
                  <PortalIcon name="close" className="text-[20px]" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              <div className="space-y-4">
                <div className="flex items-center justify-between pb-1 border-b border-stone-200">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface">Notification Channels</h3>
                  <span className="text-[11px] font-semibold text-primary">{configuredChannels} Channels Active</span>
                </div>
                <div className="p-4 rounded-xl bg-surface-container border border-stone-200/60 space-y-3.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <PortalIcon name="mail" className="text-[20px] text-primary" />
                      <div>
                        <span className="text-xs font-bold text-on-surface block">Email Digest</span>
                        <span className="text-[11px] text-on-surface-variant">Formatted HTML summary to platform engineers</span>
                      </div>
                    </div>
                    <input
                      checked={emailEnabled}
                      onChange={(e) => setEmailEnabled(e.target.checked)}
                      className="w-4 h-4 rounded text-primary focus:ring-primary accent-primary cursor-pointer"
                      type="checkbox"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold text-on-surface-variant">Recipient Emails (press Enter to add)</label>
                    <div className="flex flex-wrap items-center gap-1.5 p-2 rounded-lg bg-surface-container-lowest border border-stone-200 text-xs">
                      {emails.map((email) => (
                        <span
                          key={email}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-primary/10 text-primary text-[11px] font-medium"
                        >
                          {email}
                          <button
                            type="button"
                            aria-label={`Remove ${email}`}
                            onClick={() => setEmails((prev) => prev.filter((x) => x !== email))}
                            className="hover:text-error"
                          >
                            <PortalIcon name="close" className="text-[13px]" />
                          </button>
                        </span>
                      ))}
                      <input
                        value={newEmail}
                        onChange={(e) => setNewEmail(e.target.value)}
                        onKeyDown={handleAddEmail}
                        className="flex-1 min-w-[120px] bg-transparent text-[11px] text-on-surface focus:outline-none placeholder:text-on-surface-variant/70"
                        placeholder="Add email & press Enter..."
                        type="text"
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold text-on-surface-variant">Dispatch Cadence</label>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <label className="flex items-center gap-2 p-2 rounded-lg bg-surface-container-low border border-primary/40 cursor-pointer">
                        <input
                          checked={cadence === "instant"}
                          onChange={() => setCadence("instant")}
                          className="text-primary accent-primary focus:ring-primary w-3.5 h-3.5"
                          name="email-cadence"
                          type="radio"
                        />
                        <span className="text-[11px] font-semibold text-on-surface">Instant (Per Release)</span>
                      </label>
                      <label className="flex items-center gap-2 p-2 rounded-lg bg-surface-container-low border border-stone-200/80 cursor-pointer">
                        <input
                          checked={cadence === "weekly"}
                          onChange={() => setCadence("weekly")}
                          className="text-primary accent-primary focus:ring-primary w-3.5 h-3.5"
                          name="email-cadence"
                          type="radio"
                        />
                        <span className="text-[11px] font-medium text-on-surface-variant">Weekly Summary Digest</span>
                      </label>
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-surface-container border border-stone-200/60 space-y-3.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <PortalIcon name="forum" className="text-[20px] text-tertiary" />
                      <div>
                        <span className="text-xs font-bold text-on-surface block">Slack Webhook</span>
                        <span className="text-[11px] text-on-surface-variant">Post interactive deployment cards in channel</span>
                      </div>
                    </div>
                    <input
                      checked={slackEnabled}
                      onChange={(e) => setSlackEnabled(e.target.checked)}
                      className="w-4 h-4 rounded text-primary focus:ring-primary accent-primary cursor-pointer"
                      type="checkbox"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold text-on-surface-variant">Incoming Webhook URL</label>
                    <div className="flex items-center gap-2">
                      <input
                        value={slackUrl}
                        onChange={(e) => setSlackUrl(e.target.value)}
                        className="flex-1 bg-surface-container-lowest border border-stone-200 rounded-lg px-2.5 py-1.5 text-[11px] font-mono text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
                        type="text"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          toast({
                            title: "Slack webhook verified (200 OK)",
                            description: `Posted test deployment card to ${slackChannel}.`,
                          })
                        }
                        className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-surface-container-high hover:bg-surface-container-highest text-on-surface text-[11px] font-semibold transition-colors"
                      >
                        <span className="text-amber-600">⚡</span>Test Ping
                      </button>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold text-on-surface-variant">Target Channel</label>
                    <select
                      value={slackChannel}
                      onChange={(e) => setSlackChannel(e.target.value)}
                      className="w-full bg-surface-container-lowest border border-stone-200 rounded-lg px-2.5 py-1.5 text-xs text-on-surface font-mono focus:outline-none focus:ring-1 focus:ring-primary"
                    >
                      <option value="#platform-engineering-releases">#platform-engineering-releases</option>
                      <option value="#ops-alerts">#ops-alerts</option>
                      <option value="#dev-core-sync">#dev-core-sync</option>
                    </select>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-surface-container/70 border border-stone-200/60 space-y-3.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <PortalIcon name="webhook" className="text-[20px] text-on-surface-variant" />
                      <div>
                        <span className="text-xs font-bold text-on-surface block">Discord / Custom JSON Webhook</span>
                        <span className="text-[11px] text-on-surface-variant">HMAC SHA256 authenticated raw payloads</span>
                      </div>
                    </div>
                    <input
                      checked={discordEnabled}
                      onChange={(e) => setDiscordEnabled(e.target.checked)}
                      className="w-4 h-4 rounded text-primary focus:ring-primary accent-primary cursor-pointer"
                      type="checkbox"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <input
                      value={discordUrl}
                      onChange={(e) => setDiscordUrl(e.target.value)}
                      disabled={!discordEnabled}
                      className="bg-surface-container-lowest border border-stone-200 rounded-lg px-2.5 py-1.5 text-[11px] text-on-surface placeholder:text-on-surface-variant focus:outline-none disabled:opacity-60"
                      placeholder="https://discord.com/api/webhooks/..."
                      type="text"
                    />
                    <input
                      value={discordSecret}
                      onChange={(e) => setDiscordSecret(e.target.value)}
                      disabled={!discordEnabled}
                      className="bg-surface-container-lowest border border-stone-200 rounded-lg px-2.5 py-1.5 text-[11px] text-on-surface placeholder:text-on-surface-variant focus:outline-none disabled:opacity-60"
                      placeholder="Secret HMAC signing token"
                      type="password"
                    />
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-surface-container border border-stone-200/60 space-y-2">
                  <div className="flex items-center gap-2.5">
                    <PortalIcon name="rss_feed" className="text-[20px] text-primary" />
                    <div>
                      <span className="text-xs font-bold text-on-surface block">Public &amp; Private RSS Feed</span>
                      <span className="text-[11px] text-on-surface-variant">Signed token XML stream for aggregators &amp; CI triggers</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      className="flex-1 bg-surface-container-lowest border border-stone-200 rounded-lg px-2.5 py-1.5 text-[11px] font-mono text-on-surface-variant select-all focus:outline-none"
                      readOnly
                      type="text"
                      value="https://api.terradesk.io/v1/changelog/feed.xml?token=rss_94a7c88b"
                    />
                    <button
                      type="button"
                      onClick={handleCopyRssUrl}
                      className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-primary/10 text-primary hover:bg-primary/20 text-[11px] font-bold transition-colors"
                    >
                      <PortalIcon name={rssCopied ? "check" : "content_copy"} className="text-[14px]" />
                      {rssCopied ? "Copied!" : "Copy URL"}
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-4 pt-2">
                <div className="flex items-center justify-between pb-1 border-b border-stone-200">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface">Subscription Filters &amp; Scopes</h3>
                </div>
                <div className="space-y-2">
                  <label className="text-[11px] font-semibold text-on-surface-variant">Release Categories</label>
                  <div className="flex flex-wrap gap-1.5 text-xs">
                    {[
                      { id: "features", label: "Features & Capabilities" },
                      { id: "fixes", label: "Bug Fixes & Stability" },
                      { id: "breaking", label: "Breaking Changes" },
                      { id: "security", label: "Security & Compliance" },
                    ].map((cat) => {
                      const active = subCategories.includes(cat.id);
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => toggleSubCategory(cat.id)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-medium text-[11px] cursor-pointer shadow-sm transition-colors ${
                            active ? "bg-primary text-primary-foreground" : "bg-surface-container text-on-surface-variant"
                          }`}
                        >
                          <PortalIcon name={active ? "check" : "add"} className="text-[13px]" />
                          {cat.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="space-y-2 pt-1">
                  <label className="text-[11px] font-semibold text-on-surface-variant">Minimum Severity / Release Tone</label>
                  <div className="space-y-1.5">
                    {[
                      {
                        id: "all" as const,
                        title: "All Releases (Major, Minor & Patch)",
                        desc: "Receive all continuous deployment updates and hotfixes",
                      },
                      {
                        id: "major_minor" as const,
                        title: "Major & Minor Releases Only",
                        desc: "Suppress minor patch notifications and telemetry tune-ups",
                      },
                      {
                        id: "critical" as const,
                        title: "Critical Security & Breaking Only",
                        desc: "Only alert when architectural action or token migration is required",
                      },
                    ].map((opt) => (
                      <label
                        key={opt.id}
                        className={`flex items-center gap-2 p-2.5 rounded-lg bg-surface-container border cursor-pointer ${
                          releaseToneSub === opt.id ? "border-primary/40" : "border-stone-200/70"
                        }`}
                      >
                        <input
                          checked={releaseToneSub === opt.id}
                          onChange={() => setReleaseToneSub(opt.id)}
                          className="text-primary accent-primary focus:ring-primary w-3.5 h-3.5"
                          name="release-tone"
                          type="radio"
                        />
                        <div>
                          <span className="text-xs font-bold text-on-surface block leading-none">{opt.title}</span>
                          <span className="text-[10px] text-on-surface-variant mt-0.5 block">{opt.desc}</span>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            </div>
            <div className="p-4 border-t border-stone-200/80 bg-[#f5f1ea] shrink-0 flex items-center justify-between gap-3">
              <button
                type="button"
                className="px-3.5 py-2 rounded-lg text-xs font-semibold text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors"
                onClick={() => setSo0(false)}
              >
                Cancel
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    recordAudit({
                      action: "Sent sample changelog release ping",
                      entity: "documentation",
                      entityId: "changelog-webhook",
                      summary: `Dispatched sample v2.4.2 ping across ${configuredChannels} active release channel(s).`,
                    });
                    toast({
                      title: "Sample release ping sent",
                      description: `Delivered v2.4.2 preview across ${configuredChannels} active channel(s).`,
                    });
                  }}
                  className="px-3.5 py-2 rounded-lg bg-surface-container-high hover:bg-surface-container-highest text-on-surface text-xs font-semibold shadow-sm transition-colors"
                >
                  Send Sample Release Ping
                </button>
                <button
                  type="button"
                  className="bg-[#4a7c59] hover:bg-[#3d6749] text-white font-medium px-5 py-2.5 rounded-lg shadow-sm text-xs transition-colors flex items-center gap-1.5"
                  onClick={() => {
                    recordAudit({
                      action: "Activated changelog webhook subscription",
                      entity: "documentation",
                      entityId: "changelog-subscription",
                      summary: `Enabled ${configuredChannels} channel(s) (${emails.length} email recipients, tone: ${releaseToneSub}).`,
                    });
                    setSo0(false);
                    toast({
                      title: "Subscription activated",
                      description: `${configuredChannels} channel(s) subscribed for ${subCategories.length} release scopes.`,
                    });
                  }}
                >
                  <PortalIcon name="check_circle" className="text-[15px]" />
                  Save &amp; Activate Subscription ✓
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
