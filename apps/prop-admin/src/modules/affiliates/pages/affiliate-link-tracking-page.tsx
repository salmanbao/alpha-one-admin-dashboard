"use client";

/**
 * Affiliates — Link Tracking Page (UX Constitution §9, §22-24, §33).
 *
 * Spec section 72 — Phase 9. Operational view of every affiliate
 * tracking link in the tenant: clicks, unique clicks, conversions,
 * revenue, source attribution, geo distribution, and per-link click
 * analytics. Surfaces top affiliates by clicks so the partner team
 * can prioritize relationship management.
 *
 * Sections:
 *   1. KPI row — Total Clicks (30d), Total Conversions, Conversion
 *      Rate, Top Affiliate Clicks (with affiliate name in deltaLabel)
 *   2. Filter bar — affiliate Select / source Select / date range + Export CSV
 *   3. Link Performance DataTable — Code / Affiliate / Source / Clicks /
 *      Unique Clicks / Conversions / Conv Rate / Revenue / Status / Actions
 *   4. Create Link button + Link Analytics Sheet Drawer (view + create)
 *   5. Click Trend (30d) — AreaSeries
 *   6. Clicks by Source — DonutSeries (Direct / Email / Social / Paid Ad /
 *      Referral / Banner)
 *   7. Top Affiliates by Clicks — DataTable
 *   8. Geo Distribution — DataTable (top 10 countries)
 *   9. Recent Clicks DataTable inside the Sheet drawer
 *
 * Terra palette only — emerald / amber / rose / slate / sky.
 * No Math.random — deterministic patterns (Math.sin + seeded counters).
 */

import { useMemo, useState, useSyncExternalStore } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { useDetailOverlay } from "@/components/platform/detail-overlay";
import { openViewInNewTab } from "@/lib/platform/view-links";
import { makeTermResolver } from "@/lib/platform/terminology";
import { exportToCsv } from "@/lib/platform/export-utils";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge, formatCurrency, formatCompact } from "@/components/platform/status";
import { LabelWithHelp } from "@/components/platform/contextual-help";
import { AreaSeries, DonutSeries } from "@/components/platform/charts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import {
  Link as LinkIcon,
  Plus,
  Download,
  Copy,
  MousePointerClick,
  Filter,
  Users,
  Target,
  TrendingUp,
  Globe,
  Ban,
  ExternalLink,
  Mail,
  Share2,
  Megaphone,
  UserCheck,
  Image as ImageIcon,
  RotateCcw,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/* Types & mock data                                                  */
/* ------------------------------------------------------------------ */

type LinkSource = "Direct" | "Email" | "Social" | "Paid Ad" | "Referral" | "Banner";
type LinkStatus = "active" | "inactive" | "suspended";

export type { LinkSource, LinkStatus };

export interface AffiliateLink {
  id: string;
  url: string;
  refCode: string;
  affiliate: string;
  affiliateId: string;
  source: LinkSource;
  clicks: number;
  uniqueClicks: number;
  conversions: number;
  revenue: number;
  status: LinkStatus;
  createdAt: string;
  utmCampaign: string;
  utmSource?: string;
  utmMedium?: string;
  postbackUrl?: string;
}

interface PersistedLinkStore {
  created: AffiliateLink[];
  statusOverrides: Record<string, LinkStatus>;
}

const LINK_AFFILIATES = [
  { id: "AFF-001", name: "Alex Trader" },
  { id: "AFF-002", name: "Sarah Marketing" },
  { id: "AFF-003", name: "Maria Lopez" },
  { id: "AFF-004", name: "David Chen" },
  { id: "AFF-005", name: "Emma Wilson" },
] as const;

const linkListeners = new Set<() => void>();

function readPersistedLinks(): PersistedLinkStore {
  if (typeof window === "undefined") return { created: [], statusOverrides: {} };
  try {
    const raw = window.localStorage.getItem("pfaas:demo:affiliate-links");
    if (!raw) return { created: [], statusOverrides: {} };
    const parsed = JSON.parse(raw) as Partial<PersistedLinkStore>;
    return {
      created: Array.isArray(parsed.created) ? parsed.created : [],
      statusOverrides:
        parsed.statusOverrides && typeof parsed.statusOverrides === "object"
          ? parsed.statusOverrides
          : {},
    };
  } catch {
    return { created: [], statusOverrides: {} };
  }
}

function writePersistedLinks(next: PersistedLinkStore): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem("pfaas:demo:affiliate-links", JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  linkListeners.forEach((cb) => cb());
}

function getMergedAffiliateLinks(): AffiliateLink[] {
  const { created, statusOverrides } = readPersistedLinks();
  const merged = [...created, ...LINKS];
  return merged.map((l) => ({
    ...l,
    status: statusOverrides[l.id] ?? l.status,
  }));
}

function createPersistedAffiliateLink(link: AffiliateLink): void {
  const current = readPersistedLinks();
  writePersistedLinks({
    ...current,
    created: [link, ...current.created],
  });
}

function setPersistedAffiliateLinkStatus(id: string, status: LinkStatus): void {
  const current = readPersistedLinks();
  writePersistedLinks({
    ...current,
    statusOverrides: { ...current.statusOverrides, [id]: status },
  });
}

interface AffiliateRollup {
  rank: number;
  name: string;
  links: number;
  clicks: number;
  conversions: number;
  revenue: number;
  convRate: number;
  status: LinkStatus;
}

interface GeoRow {
  country: string;
  code: string;
  clicks: number;
  conversions: number;
  revenue: number;
}

interface RecentClick {
  timestamp: string;
  ip: string;
  country: string;
  device: "Desktop" | "Mobile" | "Tablet";
  converted: boolean;
}

export type { RecentClick };

/**
 * Look up a single tracking link by id (shared with
 * affiliate-link-detail-page — resolves both seed and newly created links).
 */
export function getAffiliateLink(id: string): AffiliateLink | undefined {
  return getMergedAffiliateLinks().find((l) => l.id === id);
}

const LINKS: AffiliateLink[] = [
  {
    id: "LNK-001",
    url: "https://propfirm.com/?ref=ACME24",
    refCode: "ACME24",
    affiliate: "Alex Trader",
    affiliateId: "AFF-001",
    source: "Direct",
    clicks: 1840,
    uniqueClicks: 1240,
    conversions: 47,
    revenue: 4700,
    status: "active",
    createdAt: "2026-01-12",
    utmCampaign: "q1_direct_push",
  },
  {
    id: "LNK-002",
    url: "https://propfirm.com/?ref=BETA50",
    refCode: "BETA50",
    affiliate: "Sarah Marketing",
    affiliateId: "AFF-002",
    source: "Email",
    clicks: 920,
    uniqueClicks: 720,
    conversions: 32,
    revenue: 3200,
    status: "active",
    createdAt: "2026-02-03",
    utmCampaign: "newsletter_feb",
  },
  {
    id: "LNK-003",
    url: "https://propfirm.com/?ref=GAMMA77",
    refCode: "GAMMA77",
    affiliate: "Maria Lopez",
    affiliateId: "AFF-003",
    source: "Social",
    clicks: 1340,
    uniqueClicks: 980,
    conversions: 28,
    revenue: 2800,
    status: "active",
    createdAt: "2026-02-14",
    utmCampaign: "ig_funded_stories",
  },
  {
    id: "LNK-004",
    url: "https://propfirm.com/?ref=DELTA12",
    refCode: "DELTA12",
    affiliate: "David Chen",
    affiliateId: "AFF-004",
    source: "Paid Ad",
    clicks: 2480,
    uniqueClicks: 1740,
    conversions: 64,
    revenue: 6400,
    status: "active",
    createdAt: "2026-01-22",
    utmCampaign: "google_branded",
  },
  {
    id: "LNK-005",
    url: "https://propfirm.com/?ref=ECHO88",
    refCode: "ECHO88",
    affiliate: "Emma Wilson",
    affiliateId: "AFF-005",
    source: "Referral",
    clicks: 640,
    uniqueClicks: 510,
    conversions: 19,
    revenue: 1900,
    status: "active",
    createdAt: "2026-03-01",
    utmCampaign: "friend_referral",
  },
  {
    id: "LNK-006",
    url: "https://propfirm.com/?ref=FOXTROT3",
    refCode: "FOXTROT3",
    affiliate: "Alex Trader",
    affiliateId: "AFF-001",
    source: "Banner",
    clicks: 410,
    uniqueClicks: 290,
    conversions: 9,
    revenue: 900,
    status: "inactive",
    createdAt: "2025-12-04",
    utmCampaign: "blog_sidebar",
  },
  {
    id: "LNK-007",
    url: "https://propfirm.com/?ref=GOLF55",
    refCode: "GOLF55",
    affiliate: "Sarah Marketing",
    affiliateId: "AFF-002",
    source: "Email",
    clicks: 1180,
    uniqueClicks: 860,
    conversions: 41,
    revenue: 4100,
    status: "active",
    createdAt: "2026-03-18",
    utmCampaign: "drip_onboarding",
  },
  {
    id: "LNK-008",
    url: "https://propfirm.com/?ref=HOTEL99",
    refCode: "HOTEL99",
    affiliate: "Maria Lopez",
    affiliateId: "AFF-003",
    source: "Social",
    clicks: 520,
    uniqueClicks: 380,
    conversions: 4,
    revenue: 400,
    status: "suspended",
    createdAt: "2026-04-02",
    utmCampaign: "tiktok_viral_test",
  },
];

const SERVER_LINKS_SNAPSHOT = JSON.stringify(LINKS);

function usePersistedAffiliateLinks(): AffiliateLink[] {
  const raw = useSyncExternalStore(
    (cb) => {
      linkListeners.add(cb);
      const onStorage = (e: StorageEvent) => {
        if (e.key === "pfaas:demo:affiliate-links") cb();
      };
      if (typeof window !== "undefined") {
        window.addEventListener("storage", onStorage);
      }
      return () => {
        linkListeners.delete(cb);
        if (typeof window !== "undefined") {
          window.removeEventListener("storage", onStorage);
        }
      };
    },
    () => JSON.stringify(getMergedAffiliateLinks()),
    () => SERVER_LINKS_SNAPSHOT,
  );
  return JSON.parse(raw) as AffiliateLink[];
}

/* Geo distribution baseline (30d) — top 10 countries */
const GEO: GeoRow[] = [
  { country: "United States", code: "US", clicks: 3120, conversions: 89, revenue: 8900 },
  { country: "United Kingdom", code: "GB", clicks: 1180, conversions: 34, revenue: 3400 },
  { country: "United Arab Emirates", code: "AE", clicks: 840, conversions: 28, revenue: 2800 },
  { country: "Singapore", code: "SG", clicks: 720, conversions: 22, revenue: 2200 },
  { country: "Germany", code: "DE", clicks: 640, conversions: 18, revenue: 1800 },
  { country: "Australia", code: "AU", clicks: 580, conversions: 14, revenue: 1400 },
  { country: "Canada", code: "CA", clicks: 510, conversions: 12, revenue: 1200 },
  { country: "France", code: "FR", clicks: 420, conversions: 9, revenue: 900 },
  { country: "Japan", code: "JP", clicks: 360, conversions: 7, revenue: 700 },
  { country: "India", code: "IN", clicks: 290, conversions: 5, revenue: 500 },
];

const DATE_RANGE_CONFIG: Record<string, { label: string; days: number; factor: number }> = {
  "7": { label: "7d", days: 7, factor: 0.26 },
  "30": { label: "30d", days: 30, factor: 1.0 },
  "90": { label: "90d", days: 90, factor: 2.85 },
};

function buildClickTrendSeries(days: number, totalClicks: number) {
  const pointCount = days === 7 ? 7 : days === 90 ? 13 : 30;
  const avgPerBucket = Math.max(20, Math.round(totalClicks / pointCount));
  return Array.from({ length: pointCount }, (_, i) => {
    const ramp = 0.85 + (i / Math.max(1, pointCount - 1)) * 0.3;
    const wave = Math.sin(i / 2.6) * 0.18 + Math.cos(i / 4.2) * 0.08;
    return {
      date: days === 90 ? `W${i + 1}` : `D${i + 1}`,
      value: Math.max(10, Math.round(avgPerBucket * (ramp + wave))),
    };
  });
}

/* Source palette — Terra only */
const SOURCE_COLORS: Record<LinkSource, string> = {
  Direct: "#475569",      // slate-600
  Email: "#059669",       // emerald
  Social: "#e11d48",      // rose
  "Paid Ad": "#d97706",   // amber
  Referral: "#15803d",   // green-700 (Terra-allowed; replaces sky-600)
  Banner: "#94a3b8",     // slate-400
};

/* Source icon for the Source column */
function sourceIcon(source: LinkSource) {
  switch (source) {
    case "Direct":
      return LinkIcon;
    case "Email":
      return Mail;
    case "Social":
      return Share2;
    case "Paid Ad":
      return Megaphone;
    case "Referral":
      return UserCheck;
    case "Banner":
      return ImageIcon;
  }
}

/* ------------------------------------------------------------------ */
/* Helpers                                                            */
/* ------------------------------------------------------------------ */

function linkStatusTone(status: LinkStatus): "success" | "muted" | "danger" {
  switch (status) {
    case "active":
      return "success";
    case "suspended":
      return "danger";
    case "inactive":
    default:
      return "muted";
  }
}

export function convRate(clicks: number, conversions: number): number {
  if (clicks === 0) return 0;
  return (conversions / clicks) * 100;
}

export function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
}

function copyToClipboard(text: string, label = "Link") {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).then(
      () => toast({ title: `${label} copied`, description: text }),
      () => toast({ title: "Copy failed", description: "Clipboard unavailable", variant: "destructive" }),
    );
  } else {
    toast({ title: "Copy failed", description: "Clipboard unavailable", variant: "destructive" });
  }
}

/* Deterministic per-link click series (30d) for the detail page's
 * mini AreaSeries. Same link id → same series every render. */
export function clickSeriesForLink(link: AffiliateLink) {
  // Seed from the link id (deterministic).
  let seed = 0;
  for (let i = 0; i < link.id.length; i++) seed = (seed * 31 + link.id.charCodeAt(i)) & 0x7fffffff;
  const dailyAvg = Math.max(8, Math.round(link.clicks / 30));
  return Array.from({ length: 30 }, (_, i) => {
    const v = (seed + i * 7) & 0x7fffffff;
    const wave = Math.sin((i + (seed % 12)) / 3) * 0.4 + 0.7; // 0.3..1.1
    return {
      date: `D${i + 1}`,
      value: Math.max(2, Math.round(dailyAvg * wave + (v % 5))),
    };
  });
}

/* Deterministic per-link recent clicks (10 entries) for the detail
 * page's Recent Clicks table. */
const COUNTRIES = ["US", "GB", "AE", "SG", "DE", "AU", "CA", "FR", "JP", "IN"];
const DEVICES: Array<"Desktop" | "Mobile" | "Tablet"> = ["Desktop", "Mobile", "Tablet"];
export function recentClicksForLink(link: AffiliateLink): RecentClick[] {
  let seed = 7;
  for (let i = 0; i < link.id.length; i++) seed = (seed * 17 + link.id.charCodeAt(i)) & 0x7fffffff;
  const baseConv = convRate(link.clicks, link.conversions) / 100;
  const out: RecentClick[] = [];
  for (let i = 0; i < 10; i++) {
    const v = (seed + i * 13) & 0x7fffffff;
    const dayOffset = i + 1;
    const d = new Date();
    d.setDate(d.getDate() - dayOffset);
    d.setHours(8 + (v % 14), (v * 3) % 60, 0, 0);
    out.push({
      timestamp: d.toISOString(),
      ip: `${100 + (v % 150)}.${(v * 7) % 250}.${(v * 11) % 250}.${(v * 13) % 250}`,
      country: COUNTRIES[v % COUNTRIES.length],
      device: DEVICES[v % DEVICES.length],
      converted: (v % 100) / 100 < baseConv,
    });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export function AffiliateLinkTrackingPage() {
  const { runtime, tenant } = usePlatform();
  const term = makeTermResolver(tenant);
  const currency = runtime.tenant?.currency ?? "USD";

  const { openPanel } = useDetailOverlay();
  const persistedLinks = usePersistedAffiliateLinks();
  const [affiliateFilter, setAffiliateFilter] = useState<string>("all");
  const [sourceFilter, setSourceFilter] = useState<string>("all");
  const [dateRange, setDateRange] = useState<string>("30");
  const [creating, setCreating] = useState(false);

  const rangeCfg = DATE_RANGE_CONFIG[dateRange] ?? DATE_RANGE_CONFIG["30"];
  const rangeFactor = rangeCfg.factor;

  const scaledLinks = useMemo<AffiliateLink[]>(() => {
    return persistedLinks.map((l) => ({
      ...l,
      clicks: Math.round(l.clicks * rangeFactor),
      uniqueClicks: Math.round(l.uniqueClicks * rangeFactor),
      conversions: Math.round(l.conversions * rangeFactor),
      revenue: Math.round(l.revenue * rangeFactor),
    }));
  }, [persistedLinks, rangeFactor]);

  const affiliateNames = useMemo(
    () => Array.from(new Set(persistedLinks.map((l) => l.affiliate))),
    [persistedLinks],
  );

  const filtered = useMemo(() => {
    return scaledLinks.filter((l) => {
      if (affiliateFilter !== "all" && l.affiliate !== affiliateFilter) return false;
      if (sourceFilter !== "all" && l.source !== sourceFilter) return false;
      return true;
    });
  }, [scaledLinks, affiliateFilter, sourceFilter]);

  const topAffiliates = useMemo<AffiliateRollup[]>(() => {
    return affiliateNames
      .map((name, i) => {
        const links = scaledLinks.filter((l) => l.affiliate === name);
        const clicks = links.reduce((s, l) => s + l.clicks, 0);
        const conversions = links.reduce((s, l) => s + l.conversions, 0);
        const revenue = links.reduce((s, l) => s + l.revenue, 0);
        const anySuspended = links.some((l) => l.status === "suspended");
        const anyActive = links.some((l) => l.status === "active");
        const status: LinkStatus = anySuspended ? "suspended" : anyActive ? "active" : "inactive";
        return {
          rank: i + 1,
          name,
          links: links.length,
          clicks,
          conversions,
          revenue,
          convRate: clicks === 0 ? 0 : (conversions / clicks) * 100,
          status,
        };
      })
      .sort((a, b) => b.clicks - a.clicks)
      .map((r, i) => ({ ...r, rank: i + 1 }));
  }, [affiliateNames, scaledLinks]);

  const sourceDistribution = useMemo(
    () =>
      (Object.keys(SOURCE_COLORS) as LinkSource[])
        .map((s) => ({
          label: s,
          value: filtered.filter((l) => l.source === s).reduce((sum, l) => sum + l.clicks, 0),
          color: SOURCE_COLORS[s],
        }))
        .filter((d) => d.value > 0),
    [filtered],
  );

  const scaledGeo = useMemo<GeoRow[]>(
    () =>
      GEO.map((g) => ({
        ...g,
        clicks: Math.round(g.clicks * rangeFactor),
        conversions: Math.round(g.conversions * rangeFactor),
        revenue: Math.round(g.revenue * rangeFactor),
      })),
    [rangeFactor],
  );

  // KPI roll-ups (scaled by active date range & filters)
  const totalClicks = filtered.reduce((s, l) => s + l.clicks, 0);
  const totalUniqueClicks = filtered.reduce((s, l) => s + l.uniqueClicks, 0);
  const totalConversions = filtered.reduce((s, l) => s + l.conversions, 0);
  const convRatePct = convRate(totalClicks, totalConversions);
  const topAffiliate = topAffiliates[0];
  const topAffiliateClicks = topAffiliate?.clicks ?? 0;

  const clickTrendSeries = useMemo(
    () => buildClickTrendSeries(rangeCfg.days, totalClicks),
    [rangeCfg.days, totalClicks],
  );

  const handleExport = () => {
    exportToCsv(
      filtered,
      [
        { key: "id", header: "Link ID", value: (l) => l.id },
        { key: "url", header: "URL", value: (l) => l.url },
        { key: "refCode", header: "Ref Code", value: (l) => l.refCode },
        { key: "affiliate", header: "Affiliate", value: (l) => l.affiliate },
        { key: "source", header: "Source", value: (l) => l.source },
        { key: "clicks", header: "Clicks", value: (l) => l.clicks },
        { key: "uniqueClicks", header: "Unique Clicks", value: (l) => l.uniqueClicks },
        { key: "conversions", header: "Conversions", value: (l) => l.conversions },
        {
          key: "convRate",
          header: "Conv Rate",
          value: (l) => `${convRate(l.clicks, l.conversions).toFixed(2)}%`,
        },
        { key: "revenue", header: "Revenue", value: (l) => l.revenue },
        { key: "status", header: "Status", value: (l) => l.status },
        { key: "createdAt", header: "Created", value: (l) => l.createdAt },
        { key: "utmCampaign", header: "UTM Campaign", value: (l) => l.utmCampaign },
        { key: "postbackUrl", header: "S2S Postback URL", value: (l) => l.postbackUrl ?? "" },
      ],
      `affiliate-link-tracking-${rangeCfg.label}-${Date.now()}.csv`,
    );
  };

  const linksColumns: Column<AffiliateLink>[] = [
    {
      key: "url",
      header: "Link",
      cell: (l) => (
        <div className="flex items-center gap-1.5">
          <span className="max-w-[240px] truncate font-mono text-xs text-foreground" title={l.url}>
            {l.url}
          </span>
          {l.postbackUrl ? (
            <Badge variant="outline" className="h-4 px-1 font-mono text-[9px]" title={l.postbackUrl}>
              S2S
            </Badge>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            className="h-6 w-6 p-0"
            onClick={(e) => {
              e.stopPropagation();
              copyToClipboard(l.url, "Link URL");
            }}
            aria-label={`Copy link URL for ${l.refCode}`}
          >
            <Copy className="h-3 w-3" />
          </Button>
        </div>
      ),
      sortValue: (l) => l.url,
    },
    {
      key: "affiliate",
      header: "Affiliate",
      cell: (l) => <span className="text-xs text-foreground">{l.affiliate}</span>,
      sortValue: (l) => l.affiliate,
    },
    {
      key: "source",
      header: "Source",
      cell: (l) => {
        const Icon = sourceIcon(l.source);
        const color = SOURCE_COLORS[l.source];
        return (
          <span className="inline-flex items-center gap-1.5 text-xs text-foreground">
            <Icon className="h-3 w-3" style={{ color }} />
            {l.source}
          </span>
        );
      },
      sortValue: (l) => l.source,
    },
    {
      key: "clicks",
      header: "Clicks",
      cell: (l) => <span className="tabular-nums">{formatCompact(l.clicks)}</span>,
      sortValue: (l) => l.clicks,
      numeric: true,
    },
    {
      key: "uniqueClicks",
      header: "Unique",
      cell: (l) => <span className="tabular-nums text-muted-foreground">{formatCompact(l.uniqueClicks)}</span>,
      sortValue: (l) => l.uniqueClicks,
      numeric: true,
    },
    {
      key: "conversions",
      header: "Conv.",
      cell: (l) => <span className="tabular-nums">{l.conversions}</span>,
      sortValue: (l) => l.conversions,
      numeric: true,
    },
    {
      key: "convRate",
      header: "Conv Rate",
      cell: (l) => {
        const pct = convRate(l.clicks, l.conversions);
        const tone = pct >= 4 ? "text-emerald-600" : pct >= 2 ? "text-amber-600" : "text-muted-foreground";
        return <span className={`tabular-nums ${tone}`}>{pct.toFixed(1)}%</span>;
      },
      sortValue: (l) => convRate(l.clicks, l.conversions),
      numeric: true,
    },
    {
      key: "revenue",
      header: "Revenue",
      cell: (l) => (
        <span className="tabular-nums font-medium text-emerald-600">
          {formatCurrency(l.revenue, currency)}
        </span>
      ),
      sortValue: (l) => l.revenue,
      numeric: true,
    },
    {
      key: "status",
      header: "Status",
      cell: (l) => (
        <StatusBadge tone={linkStatusTone(l.status)} className="capitalize">
          {l.status}
        </StatusBadge>
      ),
      sortValue: (l) => l.status,
    },
    {
      key: "actions",
      header: "Actions",
      cell: (l) => (
        <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs"
            onClick={() => openPanel("affiliate-link-detail", { id: l.id })}
            aria-label={`View analytics for ${l.refCode}`}
          >
            View
          </Button>
          {l.status === "active" ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs text-rose-600 hover:text-rose-700"
              onClick={() => {
                setPersistedAffiliateLinkStatus(l.id, "suspended");
                toast({
                  title: "Link suspended",
                  description: `${l.refCode} has been suspended and no longer attributes new traffic.`,
                  variant: "destructive",
                });
              }}
              aria-label={`Suspend link ${l.refCode}`}
            >
              <Ban className="h-3 w-3" />
            </Button>
          ) : (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs text-emerald-700 hover:text-emerald-800 dark:text-emerald-400"
              onClick={() => {
                setPersistedAffiliateLinkStatus(l.id, "active");
                toast({
                  title: "Link reactivated",
                  description: `${l.refCode} is active again and tracking clicks.`,
                });
              }}
              aria-label={`Reactivate link ${l.refCode}`}
            >
              <RotateCcw className="h-3 w-3" />
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            className="h-7 w-7 p-0"
            aria-label={`Open link ${l.refCode} in a new tab`}
            title="Open in new tab"
            onClick={() => openViewInNewTab("affiliate-link-detail", { id: l.id })}
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
      numeric: true,
    },
  ];

  const topAffiliatesColumns: Column<AffiliateRollup>[] = [
    {
      key: "rank",
      header: "Rank",
      cell: (r) => (
        <span className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${r.rank <= 3 ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400" : "bg-muted text-muted-foreground"}`}>
          {r.rank}
        </span>
      ),
      sortValue: (r) => r.rank,
      numeric: true,
    },
    {
      key: "name",
      header: "Affiliate",
      cell: (r) => <span className="text-sm font-medium text-foreground">{r.name}</span>,
      sortValue: (r) => r.name,
    },
    {
      key: "links",
      header: "Links",
      cell: (r) => <span className="tabular-nums">{r.links}</span>,
      sortValue: (r) => r.links,
      numeric: true,
    },
    {
      key: "clicks",
      header: "Clicks",
      cell: (r) => <span className="tabular-nums">{formatCompact(r.clicks)}</span>,
      sortValue: (r) => r.clicks,
      numeric: true,
    },
    {
      key: "conversions",
      header: "Conv.",
      cell: (r) => <span className="tabular-nums">{r.conversions}</span>,
      sortValue: (r) => r.conversions,
      numeric: true,
    },
    {
      key: "revenue",
      header: "Revenue",
      cell: (r) => (
        <span className="tabular-nums font-medium text-emerald-600">
          {formatCurrency(r.revenue, currency)}
        </span>
      ),
      sortValue: (r) => r.revenue,
      numeric: true,
    },
    {
      key: "convRate",
      header: "Conv Rate",
      cell: (r) => {
        const tone = r.convRate >= 4 ? "text-emerald-600" : r.convRate >= 2 ? "text-amber-600" : "text-muted-foreground";
        return <span className={`tabular-nums ${tone}`}>{r.convRate.toFixed(1)}%</span>;
      },
      sortValue: (r) => r.convRate,
      numeric: true,
    },
    {
      key: "status",
      header: "Status",
      cell: (r) => (
        <StatusBadge tone={linkStatusTone(r.status)} className="capitalize">
          {r.status}
        </StatusBadge>
      ),
      sortValue: (r) => r.status,
    },
  ];

  const geoColumns: Column<GeoRow>[] = [
    {
      key: "country",
      header: "Country",
      cell: (g) => (
        <span className="inline-flex items-center gap-2 text-xs text-foreground">
          <Globe className="h-3 w-3 text-muted-foreground" />
          {g.country}
          <Badge variant="outline" className="text-[10px]">{g.code}</Badge>
        </span>
      ),
      sortValue: (g) => g.country,
    },
    {
      key: "clicks",
      header: "Clicks",
      cell: (g) => <span className="tabular-nums">{formatCompact(g.clicks)}</span>,
      sortValue: (g) => g.clicks,
      numeric: true,
    },
    {
      key: "conversions",
      header: "Conv.",
      cell: (g) => <span className="tabular-nums">{g.conversions}</span>,
      sortValue: (g) => g.conversions,
      numeric: true,
    },
    {
      key: "convRate",
      header: "Conv Rate",
      cell: (g) => {
        const pct = convRate(g.clicks, g.conversions);
        const tone = pct >= 4 ? "text-emerald-600" : pct >= 2 ? "text-amber-600" : "text-muted-foreground";
        return <span className={`tabular-nums ${tone}`}>{pct.toFixed(1)}%</span>;
      },
      sortValue: (g) => convRate(g.clicks, g.conversions),
      numeric: true,
    },
    {
      key: "revenue",
      header: "Revenue",
      cell: (g) => (
        <span className="tabular-nums font-medium text-emerald-600">
          {formatCurrency(g.revenue, currency)}
        </span>
      ),
      sortValue: (g) => g.revenue,
      numeric: true,
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Link Tracking"
        description={`Monitor every affiliate tracking link — clicks, conversions, revenue, and source attribution for ${term("account").toLowerCase()} signups.`}
        icon={LinkIcon}
        term={`Attributable revenue · ${rangeCfg.days}-day window · ${term("account")} → funded conversion`}
        actions={
          <>
            <Button size="sm" variant="outline" onClick={handleExport}>
              <Download className="mr-1 h-4 w-4" /> Export
            </Button>
            <Button
              size="sm"
              onClick={() => setCreating(true)}
            >
              <Plus className="mr-1 h-4 w-4" /> Create Link
            </Button>
          </>
        }
      />
      <PageContent>
        {/* KPI row — §9 every metric carries context */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard
            label={`Total Clicks (${rangeCfg.label})`}
            value={formatCompact(totalClicks)}
            icon={MousePointerClick}
            tone="positive"
            deltaLabel={`${formatCompact(totalUniqueClicks)} unique`}
          />
          <MetricCard
            label="Total Conversions"
            value={formatCompact(totalConversions)}
            icon={Target}
            tone="positive"
            deltaLabel={`funded ${term("account").toLowerCase()} signups`}
          />
          <MetricCard
            label="Conversion Rate"
            value={`${convRatePct.toFixed(1)}%`}
            icon={TrendingUp}
            tone="positive"
            deltaLabel="industry benchmark: 2-4%"
          />
          <MetricCard
            label="Top Affiliate Clicks"
            value={formatCompact(topAffiliateClicks)}
            icon={Users}
            tone="positive"
            deltaLabel={topAffiliate?.name ?? "—"}
          />
        </div>

        {/* Filter bar + Link Performance DataTable */}
        <div className="rounded-lg border bg-card p-4">
          <div className="mb-3 flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-2 text-sm font-medium text-foreground">
              <Filter className="h-3.5 w-3.5 text-muted-foreground" />
              Link Performance
              <Badge variant="outline" className="text-[10px]">{filtered.length}</Badge>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={affiliateFilter} onValueChange={setAffiliateFilter}>
                <SelectTrigger size="sm" className="h-8 w-44 text-xs" aria-label="Filter by affiliate">
                  <SelectValue placeholder="All affiliates" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All affiliates</SelectItem>
                  {affiliateNames.map((n) => (
                    <SelectItem key={n} value={n}>{n}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={sourceFilter} onValueChange={setSourceFilter}>
                <SelectTrigger size="sm" className="h-8 w-36 text-xs" aria-label="Filter by source">
                  <SelectValue placeholder="All sources" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All sources</SelectItem>
                  <SelectItem value="Direct">Direct</SelectItem>
                  <SelectItem value="Email">Email</SelectItem>
                  <SelectItem value="Social">Social</SelectItem>
                  <SelectItem value="Paid Ad">Paid Ad</SelectItem>
                  <SelectItem value="Referral">Referral</SelectItem>
                  <SelectItem value="Banner">Banner</SelectItem>
                </SelectContent>
              </Select>
              <Select value={dateRange} onValueChange={setDateRange}>
                <SelectTrigger size="sm" className="h-8 w-28 text-xs" aria-label="Filter by date range">
                  <SelectValue placeholder="30 days" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="7">7 days</SelectItem>
                  <SelectItem value="30">30 days</SelectItem>
                  <SelectItem value="90">90 days</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <DataTable
            columns={linksColumns}
            data={filtered}
            rowKey={(l) => l.id}
            searchableText={(l) => `${l.url} ${l.refCode} ${l.affiliate} ${l.source} ${l.utmCampaign}`}
            searchPlaceholder="Search by ref code or affiliate…"
            pageSize={8}
            onRowClick={(l) => openPanel("affiliate-link-detail", { id: l.id })}
            emptyTitle="No links match"
            emptyDescription="Adjust the affiliate or source filter and try again."
          />
        </div>

        {/* Click Trend + Clicks by Source */}
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="rounded-lg border bg-card p-4 lg:col-span-2">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                <MousePointerClick className="h-3.5 w-3.5 text-emerald-600" />
                Click Trend ({rangeCfg.label})
              </div>
              <span className="text-xs text-muted-foreground">
                Tracked partner click volume over the trailing {rangeCfg.days} days
              </span>
            </div>
            <AreaSeries
              data={clickTrendSeries}
              xKey="date"
              yKey="value"
              color="#059669"
              height={240}
              formatValue={(v) => formatCompact(v)}
            />
          </div>

          <div className="rounded-lg border bg-card p-4">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                <Share2 className="h-3.5 w-3.5 text-muted-foreground" />
                <LabelWithHelp help="Distribution of all tracked clicks across the six affiliate sources. Direct = unattributed; Referral = friend-invite; Banner = partner site embeds.">
                  Clicks by Source ({rangeCfg.label})
                </LabelWithHelp>
              </div>
            </div>
            <DonutSeries
              data={sourceDistribution}
              height={240}
              formatValue={(v) => formatCompact(v)}
            />
          </div>
        </div>

        {/* Top Affiliates by Clicks */}
        <div className="rounded-lg border bg-card p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-medium text-foreground">
              <Users className="h-3.5 w-3.5 text-emerald-600" />
              Top Affiliates by Clicks ({rangeCfg.label})
            </div>
            <span className="text-xs text-muted-foreground">
              Ranked by total clicks across all their links.
            </span>
          </div>
          <DataTable
            columns={topAffiliatesColumns}
            data={topAffiliates}
            rowKey={(r) => r.name}
            pageSize={5}
            emptyTitle="No affiliates"
            emptyDescription="Top affiliates will appear here once links generate clicks."
          />
        </div>

        {/* Geo Distribution */}
        <div className="rounded-lg border bg-card p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-medium text-foreground">
              <Globe className="h-3.5 w-3.5 text-emerald-600" />
              <LabelWithHelp help="Top 10 countries by click volume. Conversion rate is computed as conversions / clicks for each country.">
                Geo Distribution ({rangeCfg.label})
              </LabelWithHelp>
            </div>
            <span className="text-xs text-muted-foreground">Top 10 countries</span>
          </div>
          <DataTable
            columns={geoColumns}
            data={scaledGeo}
            rowKey={(g) => g.code}
            pageSize={10}
            emptyTitle="No geo data"
            emptyDescription="Geo distribution will populate once links start receiving clicks."
          />
        </div>
      </PageContent>

      <LinkAnalyticsSheet
        key={creating ? "__create__" : "__closed__"}
        creating={creating}
        onClose={() => setCreating(false)}
      />
    </Page>
  );
}

/* ------------------------------------------------------------------ */
/* Create Tracking Link Sheet Drawer                                   */
/*                                                                     */
/* View/edit of an existing link lives in the detail page              */
/* (affiliate-link-detail-page — overlay + full-page).                 */
/* ------------------------------------------------------------------ */

function LinkAnalyticsSheet({
  creating,
  onClose,
}: {
  creating: boolean;
  onClose: () => void;
}) {
  // The parent component passes a `key` prop so the sheet remounts when
  // entering create mode. Lazy useState initializers seed defaults on
  // mount — no useEffect, no setState-in-effect warning
  // (react-hooks/set-state-in-effect).
  const [affiliate, setAffiliate] = useState("AFF-001");
  const [source, setSource] = useState<LinkSource>("Direct");
  const [refCode, setRefCode] = useState("PARTNER26");
  const [utmSource, setUtmSource] = useState("partner");
  const [utmMedium, setUtmMedium] = useState("affiliate");
  const [campaign, setCampaign] = useState("q2_prop_launch");
  const [postbackUrl, setPostbackUrl] = useState(
    "https://tracker.partner.io/s2s/postback?click_id={click_id}&payout={payout}",
  );
  const [created] = useState(() => new Date().toISOString().slice(0, 10));

  const cleanSlug = refCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
  const composedUrl = useMemo(() => {
    const params = new URLSearchParams();
    params.set("ref", cleanSlug || "NEWLINK");
    if (utmSource.trim()) params.set("utm_source", utmSource.trim());
    if (utmMedium.trim()) params.set("utm_medium", utmMedium.trim());
    if (campaign.trim()) params.set("utm_campaign", campaign.trim());
    return `https://propfirm.com/?${params.toString()}`;
  }, [cleanSlug, utmSource, utmMedium, campaign]);

  const appendMacro = (macro: string) => {
    setPostbackUrl((prev) => {
      if (prev.includes(macro)) return prev;
      const sep = prev.includes("?") ? "&" : "?";
      const key = macro.replace(/[{}]/g, "");
      return `${prev}${prev ? sep : "https://tracker.partner.io/postback?"}${key}=${macro}`;
    });
  };

  const handleSave = () => {
    if (!cleanSlug) {
      toast({
        title: "Slug / ref code required",
        description: "Enter an alphanumeric tracking slug before creating the link.",
        variant: "destructive",
      });
      return;
    }
    const trimmedPostback = postbackUrl.trim();
    if (trimmedPostback && !/^https?:\/\//i.test(trimmedPostback)) {
      toast({
        title: "Invalid S2S postback URL",
        description: "Postback URL must start with https:// or http:// (or leave blank).",
        variant: "destructive",
      });
      return;
    }
    const affRecord = LINK_AFFILIATES.find((a) => a.id === affiliate);
    const newLink: AffiliateLink = {
      id: `LNK-${Date.now().toString().slice(-5)}`,
      url: composedUrl,
      refCode: cleanSlug,
      affiliate: affRecord?.name ?? "Alex Trader",
      affiliateId: affiliate,
      source,
      clicks: 0,
      uniqueClicks: 0,
      conversions: 0,
      revenue: 0,
      status: "active",
      createdAt: created,
      utmCampaign: campaign.trim() || "partner_default",
      utmSource: utmSource.trim() || undefined,
      utmMedium: utmMedium.trim() || undefined,
      postbackUrl: trimmedPostback || undefined,
    };
    createPersistedAffiliateLink(newLink);
    toast({
      title: "Tracking link created",
      description: `${newLink.refCode} assigned to ${newLink.affiliate} (${source})${newLink.postbackUrl ? " with S2S postback" : ""}.`,
    });
    onClose();
  };

  return (
    <Sheet open={creating} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 overflow-y-auto sm:max-w-2xl"
      >
        <SheetHeader className="border-b pb-4">
          <SheetTitle className="flex items-center gap-2">
            <LinkIcon className="h-4 w-4 text-muted-foreground" />
            Create Tracking Link
          </SheetTitle>
          <SheetDescription>
            Configure partner slug, UTM attribution parameters, and optional S2S conversion postback URL.
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 space-y-4 p-4">
          {/* Composed Link URL preview (read-only + Copy) */}
          <div className="space-y-1.5">
            <Label htmlFor="lnk-url" className="text-xs">
              <LabelWithHelp help="The full tracking URL the affiliate shares. Updates automatically as you edit the slug and UTM fields.">
                Generated Tracking URL
              </LabelWithHelp>
            </Label>
            <div className="flex gap-2">
              <Input
                id="lnk-url"
                value={composedUrl}
                readOnly
                className="bg-muted/40 font-mono text-xs"
                aria-label="Generated tracking URL"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => copyToClipboard(composedUrl, "Link URL")}
                aria-label="Copy link URL"
              >
                <Copy className="mr-1 h-3.5 w-3.5" /> Copy
              </Button>
              <a
                href={composedUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 items-center gap-1 rounded-md border px-3 text-xs text-muted-foreground hover:bg-muted"
                aria-label="Open link in new tab"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>

          {/* Slug / Ref Code + Created */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="lnk-slug" className="text-xs">
                <LabelWithHelp help="Partner attribution slug passed as ?ref=<slug>. Letters, numbers, hyphens, and underscores only.">
                  Slug / Ref Code
                </LabelWithHelp>
              </Label>
              <Input
                id="lnk-slug"
                value={refCode}
                onChange={(e) => setRefCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ""))}
                placeholder="PARTNER26"
                className="font-mono text-xs uppercase"
                aria-label="Tracking link slug"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lnk-created" className="text-xs">Created</Label>
              <Input
                id="lnk-created"
                type="date"
                value={created}
                readOnly
                aria-label="Link created date"
                className="bg-muted/40 text-xs"
              />
            </div>
          </div>

          {/* Affiliate + Source */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Affiliate</Label>
              <Select value={affiliate} onValueChange={setAffiliate}>
                <SelectTrigger size="sm" className="h-9 text-xs" aria-label="Affiliate">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LINK_AFFILIATES.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">
                <LabelWithHelp help="The marketing channel that drove the click. Used for source-level reporting and the Clicks by Source donut.">
                  Source
                </LabelWithHelp>
              </Label>
              <Select
                value={source}
                onValueChange={(v) => {
                  const next = v as LinkSource;
                  setSource(next);
                  setUtmSource(next.toLowerCase().replace(/\s+/g, "_"));
                }}
              >
                <SelectTrigger size="sm" className="h-9 text-xs" aria-label="Traffic source">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Direct">Direct</SelectItem>
                  <SelectItem value="Email">Email</SelectItem>
                  <SelectItem value="Social">Social</SelectItem>
                  <SelectItem value="Paid Ad">Paid Ad</SelectItem>
                  <SelectItem value="Referral">Referral</SelectItem>
                  <SelectItem value="Banner">Banner</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* UTM parameters */}
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="lnk-utm-source" className="text-xs">UTM Source</Label>
              <Input
                id="lnk-utm-source"
                value={utmSource}
                onChange={(e) => setUtmSource(e.target.value.toLowerCase().replace(/\s+/g, "_"))}
                placeholder="partner"
                className="font-mono text-xs"
                aria-label="UTM source"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lnk-utm-medium" className="text-xs">UTM Medium</Label>
              <Input
                id="lnk-utm-medium"
                value={utmMedium}
                onChange={(e) => setUtmMedium(e.target.value.toLowerCase().replace(/\s+/g, "_"))}
                placeholder="affiliate"
                className="font-mono text-xs"
                aria-label="UTM medium"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lnk-campaign" className="text-xs">
                <LabelWithHelp help="UTM campaign parameter — surfaces in analytics alongside the ref code. Lowercase, underscore-separated.">
                  UTM Campaign
                </LabelWithHelp>
              </Label>
              <Input
                id="lnk-campaign"
                value={campaign}
                onChange={(e) => setCampaign(e.target.value.toLowerCase().replace(/\s+/g, "_"))}
                placeholder="q2_prop_launch"
                className="font-mono text-xs"
                aria-label="UTM campaign"
              />
            </div>
          </div>

          {/* S2S Postback URL */}
          <div className="space-y-1.5">
            <Label htmlFor="lnk-postback" className="text-xs">
              <LabelWithHelp help="Server-to-server webhook fired on qualified challenge conversion. Supported macros: {click_id}, {payout}, {status}.">
                S2S Postback URL (optional)
              </LabelWithHelp>
            </Label>
            <Input
              id="lnk-postback"
              value={postbackUrl}
              onChange={(e) => setPostbackUrl(e.target.value)}
              placeholder="https://tracker.partner.io/postback?click_id={click_id}&payout={payout}"
              className="font-mono text-xs"
              aria-label="S2S postback URL"
            />
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="text-[11px] text-muted-foreground">Insert macro:</span>
              {["{click_id}", "{payout}", "{status}"].map((macro) => (
                <button
                  key={macro}
                  type="button"
                  onClick={() => appendMacro(macro)}
                  className="rounded border bg-muted/50 px-1.5 py-0.5 font-mono text-[10px] text-foreground hover:bg-muted"
                >
                  {macro}
                </button>
              ))}
            </div>
          </div>
        </div>

        <SheetFooter className="mt-auto flex-row gap-2 border-t pt-4">
          <Button size="sm" onClick={handleSave}>
            <Plus className="mr-1 h-3.5 w-3.5" /> Create Link
          </Button>
          <Button size="sm" variant="ghost" className="ml-auto" onClick={onClose}>
            Cancel
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ */
/* Recent Clicks mini-table (inline — not the platform DataTable)     */
/* ------------------------------------------------------------------ */

export function RecentClicksTable({ rows }: { rows: RecentClick[] }) {
  const data: RecentClick[] = Array.isArray(rows) ? rows : [];
  return (
    <div className="rounded-lg border bg-background">
      <div className="grid grid-cols-5 gap-2 border-b bg-muted/40 px-3 py-2 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
        <span>Timestamp</span>
        <span>IP</span>
        <span>Country</span>
        <span>Device</span>
        <span className="text-right">Converted</span>
      </div>
      <div className="max-h-64 overflow-y-auto">
        {data.map((c, i) => (
          <div
            key={i}
            className="grid grid-cols-5 gap-2 border-b px-3 py-1.5 text-xs last:border-b-0"
          >
            <span className="font-mono text-[11px] text-muted-foreground">
              {new Date(c.timestamp).toLocaleString("en-US", {
                month: "short",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
            <span className="font-mono text-[11px] text-muted-foreground">{c.ip}</span>
            <Badge variant="outline" className="w-fit text-[10px]">{c.country}</Badge>
            <span className="text-xs">{c.device}</span>
            <span className="text-right">
              {c.converted ? (
                <Badge className="border-transparent bg-emerald-100 text-emerald-700 text-[10px] dark:bg-emerald-950 dark:text-emerald-400">
                  ✓ Converted
                </Badge>
              ) : (
                <span className="text-xs text-muted-foreground">—</span>
              )}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
