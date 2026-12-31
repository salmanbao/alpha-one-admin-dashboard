"use client";

/**
 * Challenge Marketplace — Institutional Storefront Merchandising & Checkout Simulator.
 *
 * Replaces the static 4-card mock page with live integration across:
 *   • Wizard-published challenge templates (`challenge-templates-store`)
 *   • Commercial policies & coupons (`challenge-commercial-policy-store`)
 *   • Add-on entitlements (`add-on-entitlements-store`)
 *   • Persisted merchandising overrides, hero/banner, FAQs & audit log
 *     (`challenge-marketplace-store`)
 */

import * as React from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  DollarSign,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  HelpCircle,
  Lock,
  Pencil,
  Percent,
  Plus,
  RotateCcw,
  Save,
  Search,
  Shield,
  ShoppingCart,
  Sparkles,
  Store,
  Tag,
  Trash2,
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
import { BulkActionsBar, useRowSelection } from "@/components/platform/selection";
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
import { Checkbox } from "@/components/ui/checkbox";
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
import {
  getAddOnProducts,
  useAddOnVersion,
} from "@/lib/add-on-entitlements-store";
import {
  getCommercialPolicies,
  getCoupons,
  useChallengeCommercialVersion,
} from "@/lib/challenge-commercial-policy-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { hasPermission } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  AVAILABLE_PLATFORMS,
  BADGE_LABELS,
  DRAWDOWN_MODEL_LABELS,
  PROGRAM_TYPE_LABELS,
  VISIBILITY_LABELS,
  auditMarketplaceCatalog,
  buildMarketplaceCatalog,
  buildMarketplaceCsvRows,
  calculateMarketplaceCheckoutQuote,
  computeMarketplaceKpis,
  computePricePer10k,
  computeTierEffectivePrice,
  filterMarketplaceOffers,
  type FaqCategory,
  type MarketplaceAuditItem,
  type MarketplaceBadge,
  type MarketplaceFaqItem,
  type MarketplaceHeroConfig,
  type MarketplaceOffer,
  type MarketplaceProgramType,
  type MarketplaceVisibility,
} from "@/modules/challenges/challenge-marketplace-logic";
import {
  bulkSetOfferVisibility,
  deleteMarketplaceFaq,
  moveOfferDisplayOrder,
  resetMarketplaceDefaults,
  updateMarketplaceHero,
  updateOfferMerchandising,
  upsertMarketplaceFaq,
  useChallengeMarketplaceState,
} from "@/modules/challenges/challenge-marketplace-store";
import { usePublishedChallengeTemplates } from "@/modules/challenges/challenge-templates-store";

function badgeToneClass(badge: MarketplaceBadge): string {
  switch (badge) {
    case "popular":
      return "bg-emerald-600 text-white hover:bg-emerald-600";
    case "best-value":
      return "bg-blue-600 text-white hover:bg-blue-600";
    case "new":
      return "bg-violet-600 text-white hover:bg-violet-600";
    case "limited":
      return "bg-amber-600 text-white hover:bg-amber-600";
    default:
      return "";
  }
}

function formatSizeShort(size: number): string {
  if (size >= 1000) return `$${Math.round(size / 1000)}K`;
  return `$${size}`;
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

export function ChallengeMarketplacePage() {
  const { user, runtime, navigate } = usePlatform();
  const canManage = hasPermission(user, "challenge.update");
  const actorName = user?.name ?? user?.email ?? "Marketplace Ops";
  const currency = runtime.tenant?.currency ?? "USD";

  // External live stores
  const publishedTemplates = usePublishedChallengeTemplates();
  const commercialVersion = useChallengeCommercialVersion();
  const addOnVersion = useAddOnVersion();
  const store = useChallengeMarketplaceState();

  const commercial = React.useMemo(
    () => getCommercialPolicies(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [commercialVersion],
  );
  const coupons = React.useMemo(
    () => getCoupons(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [commercialVersion],
  );
  const addOns = React.useMemo(
    () => getAddOnProducts(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [addOnVersion],
  );

  const allOffers = React.useMemo(
    () => buildMarketplaceCatalog(publishedTemplates, store.overridesById),
    [publishedTemplates, store.overridesById],
  );

  const kpis = React.useMemo(
    () => computeMarketplaceKpis(allOffers, coupons, addOns),
    [allOffers, coupons, addOns],
  );

  const auditFindings = React.useMemo(
    () => auditMarketplaceCatalog(allOffers, coupons, addOns),
    [allOffers, coupons, addOns],
  );

  const liveOffers = React.useMemo(
    () => allOffers.filter((o) => o.visibility === "live"),
    [allOffers],
  );

  // UI states
  const [activeTab, setActiveTab] = React.useState("preview");
  const [previewTypeFilter, setPreviewTypeFilter] = React.useState<
    MarketplaceProgramType | "all"
  >("all");
  const [selectedSizeByOffer, setSelectedSizeByOffer] = React.useState<
    Record<string, string>
  >({});

  // Merchandising tab filters
  const [searchQuery, setSearchQuery] = React.useState("");
  const [visFilter, setVisFilter] = React.useState<
    MarketplaceVisibility | "all"
  >("all");
  const [typeFilter, setTypeFilter] = React.useState<
    MarketplaceProgramType | "all"
  >("all");

  // Hero draft
  const [heroDraft, setHeroDraft] = React.useState<MarketplaceHeroConfig>(() => ({
    ...store.hero,
  }));
  React.useEffect(() => {
    setHeroDraft({ ...store.hero });
  }, [store.hero]);

  // Checkout simulator dialog
  const [simOffer, setSimOffer] = React.useState<MarketplaceOffer | null>(null);
  const [simSizeId, setSimSizeId] = React.useState("");
  const [simPlatform, setSimPlatform] = React.useState("MT5");
  const [simAddOnIds, setSimAddOnIds] = React.useState<string[]>([]);
  const [simCouponCode, setSimCouponCode] = React.useState("");

  // Offer merchandising edit dialog
  const [editOffer, setEditOffer] = React.useState<MarketplaceOffer | null>(
    null,
  );
  const [editDraft, setEditDraft] = React.useState<{
    tagline: string;
    visibility: MarketplaceVisibility;
    badge: MarketplaceBadge;
    promoDiscountPct: string;
    maxConcurrentAccounts: string;
    platforms: string[];
    restrictedCountriesText: string;
  } | null>(null);

  // FAQ dialog
  const [faqDialog, setFaqDialog] = React.useState<{
    open: boolean;
    id: string;
    question: string;
    answer: string;
    category: FaqCategory;
  }>({ open: false, id: "", question: "", answer: "", category: "general" });

  const previewOffers = React.useMemo(() => {
    return allOffers.filter(
      (o) =>
        o.visibility !== "hidden" &&
        (previewTypeFilter === "all" || o.type === previewTypeFilter),
    );
  }, [allOffers, previewTypeFilter]);

  const merchandisingRows = React.useMemo(
    () =>
      filterMarketplaceOffers(allOffers, {
        visibility: visFilter,
        type: typeFilter,
        query: searchQuery,
      }),
    [allOffers, visFilter, typeFilter, searchQuery],
  );

  const visibleIds = React.useMemo(
    () => merchandisingRows.map((o) => o.id),
    [merchandisingRows],
  );
  const selection = useRowSelection("marketplace-catalog", visibleIds);

  const simQuote = React.useMemo(() => {
    if (!simOffer) return null;
    return calculateMarketplaceCheckoutQuote({
      offer: simOffer,
      sizeId: simSizeId,
      selectedAddOnIds: simAddOnIds,
      addOns,
      couponCode: simCouponCode,
      coupons,
    });
  }, [simOffer, simSizeId, simAddOnIds, addOns, simCouponCode, coupons]);

  /* ---------------- Handlers ---------------- */

  const openCheckoutSimulator = (offer: MarketplaceOffer) => {
    const chosenSize =
      selectedSizeByOffer[offer.id] ?? offer.sizes[Math.min(2, offer.sizes.length - 1)]?.id ?? offer.sizes[0].id;
    setSimOffer(offer);
    setSimSizeId(chosenSize);
    setSimPlatform(offer.platforms[0] ?? "MT5");
    setSimAddOnIds([]);
    setSimCouponCode(
      store.hero.promoBannerEnabled ? store.hero.highlightCouponCode : "",
    );
  };

  const openEditOffer = (offer: MarketplaceOffer) => {
    setEditOffer(offer);
    setEditDraft({
      tagline: offer.tagline,
      visibility: offer.visibility,
      badge: offer.badge,
      promoDiscountPct: String(offer.promoDiscountPct),
      maxConcurrentAccounts: String(offer.maxConcurrentAccounts),
      platforms: [...offer.platforms],
      restrictedCountriesText: offer.restrictedCountries.join(", "),
    });
  };

  const saveEditOffer = () => {
    if (!editOffer || !editDraft) return;
    const promo = Math.max(0, Math.min(60, Number(editDraft.promoDiscountPct) || 0));
    const maxAcc = Math.max(1, Math.min(20, Number(editDraft.maxConcurrentAccounts) || 1));
    const countries = editDraft.restrictedCountriesText
      .split(",")
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    updateOfferMerchandising(
      editOffer.id,
      editOffer.name,
      {
        tagline: editDraft.tagline.trim(),
        visibility: editDraft.visibility,
        badge: editDraft.badge,
        promoDiscountPct: promo,
        maxConcurrentAccounts: maxAcc,
        platforms:
          editDraft.platforms.length > 0 ? editDraft.platforms : ["MT5"],
        restrictedCountries: countries,
      },
      actorName,
    );
    toast({
      title: `Saved merchandising for ${editOffer.name}`,
      description: `${VISIBILITY_LABELS[editDraft.visibility]} · ${promo > 0 ? `${promo}% promo` : "Standard pricing"}`,
    });
    setEditOffer(null);
    setEditDraft(null);
  };

  const handleBulkVisibility = (visibility: MarketplaceVisibility) => {
    const items = merchandisingRows
      .filter((r) => selection.selectedIds.has(r.id))
      .map((r) => ({ id: r.id, name: r.name }));
    bulkSetOfferVisibility(items, visibility, actorName);
    selection.clear();
    toast({
      title: `Updated ${items.length} offer(s) to ${VISIBILITY_LABELS[visibility]}`,
    });
  };

  const handleSaveHero = () => {
    updateMarketplaceHero(heroDraft, actorName);
    toast({ title: "Storefront hero & promo banner saved" });
  };

  const handleSaveFaq = () => {
    if (!faqDialog.question.trim() || !faqDialog.answer.trim()) return;
    upsertMarketplaceFaq(
      {
        id: faqDialog.id || `faq-${Date.now().toString(36)}`,
        question: faqDialog.question.trim(),
        answer: faqDialog.answer.trim(),
        category: faqDialog.category,
      },
      actorName,
    );
    toast({ title: faqDialog.id ? "FAQ updated" : "FAQ added" });
    setFaqDialog({
      open: false,
      id: "",
      question: "",
      answer: "",
      category: "general",
    });
  };

  const handleExportCsv = () => {
    const rows = buildMarketplaceCsvRows(allOffers);
    const stamp = new Date().toISOString().slice(0, 10);
    exportToCsv(`challenge-marketplace-catalog-${stamp}.csv`, rows);
  };

  /* ---------------- Table Columns ---------------- */

  const orderedIds = allOffers.map((o) => o.id);

  const merchColumns: Column<MarketplaceOffer>[] = [
    {
      key: "select",
      header: (
        <Checkbox
          checked={selection.isAllSelected(visibleIds) && visibleIds.length > 0}
          onCheckedChange={() => selection.toggleAll(visibleIds)}
          aria-label="Select all visible offers"
        />
      ),
      className: "w-10",
      cell: (row) => (
        <Checkbox
          checked={selection.isSelected(row.id)}
          onCheckedChange={() => selection.toggle(row.id)}
          aria-label={`Select ${row.name}`}
        />
      ),
    },
    {
      key: "order",
      header: "Order",
      className: "w-20",
      cell: (row) => {
        const idx = orderedIds.indexOf(row.id);
        return (
          <div className="flex items-center gap-0.5">
            <span className="w-5 font-mono text-xs text-muted-foreground">
              {idx + 1}
            </span>
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6"
              disabled={!canManage || idx <= 0}
              onClick={() =>
                moveOfferDisplayOrder(row.id, row.name, "up", orderedIds, actorName)
              }
            >
              <ArrowUp className="h-3 w-3" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6"
              disabled={!canManage || idx === orderedIds.length - 1}
              onClick={() =>
                moveOfferDisplayOrder(row.id, row.name, "down", orderedIds, actorName)
              }
            >
              <ArrowDown className="h-3 w-3" />
            </Button>
          </div>
        );
      },
    },
    {
      key: "program",
      header: "Program",
      cell: (row) => (
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-medium">{row.name}</span>
            <Badge variant="outline" className="text-[10px]">
              {PROGRAM_TYPE_LABELS[row.type]}
            </Badge>
            <Badge
              variant={row.source === "wizard" ? "secondary" : "outline"}
              className="text-[10px]"
            >
              {row.source === "wizard" ? "Wizard" : "Core"}
            </Badge>
          </div>
          <p className="max-w-[260px] truncate text-[11px] text-muted-foreground">
            {row.tagline}
          </p>
        </div>
      ),
    },
    {
      key: "pricing",
      header: "Tiers & Fee Range",
      cell: (row) => {
        const sizes = [...row.sizes].sort((a, b) => a.size - b.size);
        const minFee = computeTierEffectivePrice(
          sizes[0].price,
          row.promoDiscountPct,
        );
        const maxFee = computeTierEffectivePrice(
          sizes[sizes.length - 1].price,
          row.promoDiscountPct,
        );
        return (
          <div className="space-y-0.5 text-xs tabular-nums">
            <p className="font-medium">
              {formatSizeShort(sizes[0].size)} –{" "}
              {formatSizeShort(sizes[sizes.length - 1].size)} ({sizes.length}{" "}
              SKUs)
            </p>
            <p className="text-[11px] text-muted-foreground">
              {formatCurrency(minFee, currency)} –{" "}
              {formatCurrency(maxFee, currency)}
              {row.promoDiscountPct > 0 && (
                <span className="ml-1 text-emerald-600 dark:text-emerald-400">
                  (-{row.promoDiscountPct}%)
                </span>
              )}
            </p>
          </div>
        );
      },
    },
    {
      key: "visibility",
      header: "Visibility",
      className: "w-36",
      cell: (row) => (
        <Select
          disabled={!canManage}
          value={row.visibility}
          onValueChange={(v) => {
            updateOfferMerchandising(
              row.id,
              row.name,
              { visibility: v as MarketplaceVisibility },
              actorName,
            );
            toast({
              title: `${row.name} → ${VISIBILITY_LABELS[v as MarketplaceVisibility]}`,
            });
          }}
        >
          <SelectTrigger className="h-8 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(
              Object.entries(VISIBILITY_LABELS) as [
                MarketplaceVisibility,
                string,
              ][]
            ).map(([k, label]) => (
              <SelectItem key={k} value={k}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ),
    },
    {
      key: "badge",
      header: "Badge",
      className: "w-32",
      cell: (row) => (
        <Select
          disabled={!canManage}
          value={row.badge}
          onValueChange={(v) => {
            updateOfferMerchandising(
              row.id,
              row.name,
              { badge: v as MarketplaceBadge },
              actorName,
            );
          }}
        >
          <SelectTrigger className="h-8 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(
              Object.entries(BADGE_LABELS) as [MarketplaceBadge, string][]
            ).map(([k, label]) => (
              <SelectItem key={k} value={k}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ),
    },
    {
      key: "meta",
      header: "Platforms / Geo",
      cell: (row) => (
        <div className="space-y-0.5 text-[11px] text-muted-foreground">
          <p>{row.platforms.join(", ")}</p>
          <p>
            {row.restrictedCountries.length > 0
              ? `${row.restrictedCountries.length} geo blocks`
              : "Global"}
          </p>
        </div>
      ),
    },
    {
      key: "actions",
      header: "Edit",
      className: "text-right",
      cell: (row) => (
        <Button
          size="sm"
          variant="outline"
          className="h-7 gap-1 px-2 text-xs"
          onClick={() => openEditOffer(row)}
          disabled={!canManage}
        >
          <Pencil className="h-3 w-3" /> Edit
        </Button>
      ),
    },
  ];

  const auditColumns: Column<MarketplaceAuditItem>[] = [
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

  return (
    <Page>
      <PageHeader
        title="Challenge Marketplace"
        description="Merchandise your trader storefront, sync wizard-published programs, simulate checkouts with add-ons & coupons, and audit pricing readiness."
        icon={Store}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("challenge-wizard")}
            >
              <Plus className="me-1 h-3.5 w-3.5" /> New Program
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("challenge-commercial-policy")}
            >
              <Tag className="me-1 h-3.5 w-3.5" /> Commercial Policy
            </Button>
            <Button size="sm" variant="outline" onClick={handleExportCsv}>
              <Download className="me-1 h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={!canManage}
              onClick={() => {
                resetMarketplaceDefaults(actorName);
                toast({ title: "Storefront reset to seed defaults" });
              }}
            >
              <RotateCcw className="me-1 h-3.5 w-3.5" /> Reset
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-5">
        {!canManage && (
          <Card className="border-amber-500/40 bg-amber-500/5">
            <CardContent className="flex items-center gap-2.5 py-3 text-xs text-muted-foreground">
              <Lock className="h-4 w-4 shrink-0 text-amber-600" />
              Read-only access: editing storefront merchandising, hero banners, FAQs, or visibility requires{" "}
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
            label="Live Programs"
            value={`${kpis.liveOffers} / ${kpis.totalOffers}`}
            deltaLabel={`${kpis.totalSizeSkus} purchasable size SKUs`}
            icon={Store}
            tone="positive"
          />
          <MetricCard
            label="Avg Cost / $10K"
            value={formatCurrency(kpis.avgPricePer10k, currency)}
            deltaLabel="Effective after storefront promos"
            icon={DollarSign}
            tone="info"
          />
          <MetricCard
            label="Upsells & Promos"
            value={`${kpis.activeAddOnsCount} · ${kpis.activeCouponsCount}`}
            deltaLabel="Enabled add-ons · active coupons"
            icon={Sparkles}
          />
          <MetricCard
            label="Readiness Audit"
            value={
              kpis.readinessIssuesCount === 0
                ? "Healthy"
                : `${kpis.readinessIssuesCount} alerts`
            }
            deltaLabel={
              kpis.readinessIssuesCount === 0
                ? "Pricing & badges optimal"
                : "Review in Compare & Audit tab"
            }
            icon={kpis.readinessIssuesCount === 0 ? CheckCircle2 : AlertTriangle}
            tone={kpis.readinessIssuesCount > 0 ? "warning" : "positive"}
          />
        </div>

        <Tabs
          value={activeTab}
          onValueChange={setActiveTab}
          className="space-y-4"
        >
          <TabsList className="grid w-full grid-cols-2 lg:grid-cols-4">
            <TabsTrigger value="preview" className="gap-1.5 text-xs">
              <Eye className="h-3.5 w-3.5" /> Live Storefront Preview
            </TabsTrigger>
            <TabsTrigger value="merchandising" className="gap-1.5 text-xs">
              <Tag className="h-3.5 w-3.5" /> Merchandising & Pricing
            </TabsTrigger>
            <TabsTrigger value="compare" className="gap-1.5 text-xs">
              <Shield className="h-3.5 w-3.5" /> Compare & Readiness
            </TabsTrigger>
            <TabsTrigger value="content" className="gap-1.5 text-xs">
              <HelpCircle className="h-3.5 w-3.5" /> Hero, FAQs & Audit
            </TabsTrigger>
          </TabsList>

          {/* ---------------------------------------------------------- */}
          {/* TAB 1: Live Storefront Preview & Checkout Simulator         */}
          {/* ---------------------------------------------------------- */}
          <TabsContent value="preview" className="space-y-5">
            {/* Hero + Promo Banner */}
            <div className="space-y-3 rounded-xl border bg-gradient-to-r from-emerald-50 to-amber-50 p-6 dark:from-emerald-950/20 dark:to-amber-950/20">
              {store.hero.promoBannerEnabled && (
                <div className="inline-flex flex-wrap items-center gap-2 rounded-full border border-emerald-500/40 bg-background/80 px-3 py-1 text-xs">
                  <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                  <span>{store.hero.promoBannerText}</span>
                  {store.hero.highlightCouponCode && (
                    <Badge variant="secondary" className="font-mono text-[10px]">
                      CODE: {store.hero.highlightCouponCode}
                    </Badge>
                  )}
                </div>
              )}
              <h2 className="text-2xl font-bold">{store.hero.headline}</h2>
              <p className="max-w-2xl text-sm text-muted-foreground">
                {store.hero.subheadline}
              </p>
              <div className="flex flex-wrap gap-1.5 pt-2">
                {(
                  [
                    { id: "all", label: "All Programs" },
                    { id: "2-step", label: "2-Step" },
                    { id: "1-step", label: "1-Step" },
                    { id: "3-step", label: "3-Step" },
                    { id: "instant", label: "Instant Funded" },
                  ] as const
                ).map((pill) => (
                  <Button
                    key={pill.id}
                    size="sm"
                    variant={
                      previewTypeFilter === pill.id ? "default" : "outline"
                    }
                    className="h-8 bg-background/90 text-xs"
                    onClick={() => setPreviewTypeFilter(pill.id)}
                  >
                    {pill.label}
                  </Button>
                ))}
              </div>
            </div>

            {previewOffers.length === 0 ? (
              <Card>
                <CardContent className="py-12 text-center text-sm text-muted-foreground">
                  No storefront offers match this filter. Unhide or publish a program in Merchandising &amp; Pricing.
                </CardContent>
              </Card>
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                {previewOffers.map((offer) => {
                  const chosenId =
                    selectedSizeByOffer[offer.id] ??
                    offer.sizes[Math.min(2, offer.sizes.length - 1)]?.id ??
                    offer.sizes[0].id;
                  const activeSize =
                    offer.sizes.find((s) => s.id === chosenId) ?? offer.sizes[0];
                  const effPrice = computeTierEffectivePrice(
                    activeSize.price,
                    offer.promoDiscountPct,
                  );
                  const per10k = computePricePer10k(effPrice, activeSize.size);
                  const isComingSoon = offer.visibility === "coming-soon";

                  return (
                    <Card
                      key={offer.id}
                      className={
                        offer.badge === "popular"
                          ? "border-emerald-500/50 ring-1 ring-emerald-500/15"
                          : ""
                      }
                    >
                      <CardHeader className="pb-3">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <CardTitle className="text-base">
                                {offer.name}
                              </CardTitle>
                              {offer.badge !== "none" && (
                                <Badge
                                  className={`text-[10px] uppercase ${badgeToneClass(offer.badge)}`}
                                >
                                  {BADGE_LABELS[offer.badge]}
                                </Badge>
                              )}
                              {isComingSoon && (
                                <StatusBadge tone="info">Coming Soon</StatusBadge>
                              )}
                              {offer.source === "wizard" && (
                                <Badge variant="outline" className="text-[10px]">
                                  Wizard
                                </Badge>
                              )}
                            </div>
                            <CardDescription className="mt-1 text-xs">
                              {offer.tagline}
                            </CardDescription>
                          </div>
                          <div className="text-right">
                            {offer.promoDiscountPct > 0 && (
                              <p className="text-[11px] text-muted-foreground line-through tabular-nums">
                                {formatCurrency(activeSize.price, currency)}
                              </p>
                            )}
                            <p className="text-xl font-bold tabular-nums">
                              {formatCurrency(effPrice, currency)}
                            </p>
                            <p className="text-[10px] text-muted-foreground tabular-nums">
                              ${per10k}/10K · {activeSize.splitPct}% split
                            </p>
                          </div>
                        </div>
                      </CardHeader>

                      <CardContent className="space-y-4">
                        {/* Interactive Account Size Picker */}
                        <div className="space-y-1.5">
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                            Select Account Size
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {offer.sizes.map((s) => (
                              <button
                                key={s.id}
                                type="button"
                                onClick={() =>
                                  setSelectedSizeByOffer((prev) => ({
                                    ...prev,
                                    [offer.id]: s.id,
                                  }))
                                }
                                className={`rounded-md border px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors ${
                                  s.id === activeSize.id
                                    ? "border-primary bg-primary text-primary-foreground"
                                    : "border-border bg-muted/30 text-foreground hover:bg-muted"
                                }`}
                              >
                                {formatSizeShort(s.size)}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Rule Telemetry Grid */}
                        <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
                          <div className="flex items-center gap-1.5">
                            <TrendingUp className="h-3.5 w-3.5 text-emerald-500" />
                            <span className="text-muted-foreground">Target:</span>
                            <span className="font-medium">
                              {offer.phase1TargetPct != null
                                ? `${offer.phase1TargetPct}%${offer.phase2TargetPct != null ? ` / ${offer.phase2TargetPct}%` : ""}`
                                : "None"}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <TrendingDown className="h-3.5 w-3.5 text-amber-500" />
                            <span className="text-muted-foreground">Daily:</span>
                            <span className="font-medium">{offer.dailyLossPct}%</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Shield className="h-3.5 w-3.5 text-rose-500" />
                            <span className="text-muted-foreground">Max DD:</span>
                            <span className="font-medium">{offer.maxDrawdownPct}%</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Calendar className="h-3.5 w-3.5 text-teal-500" />
                            <span className="text-muted-foreground">Min days:</span>
                            <span className="font-medium">
                              {offer.minTradingDays > 0 ? offer.minTradingDays : "None"}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Clock className="h-3.5 w-3.5 text-slate-500" />
                            <span className="text-muted-foreground">Limit:</span>
                            <span className="font-medium">
                              {offer.maxDurationDays > 0
                                ? `${offer.maxDurationDays}d`
                                : "Unlimited"}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Zap className="h-3.5 w-3.5 text-primary" />
                            <span className="text-muted-foreground">Lev:</span>
                            <span className="font-medium">{offer.leverage}</span>
                          </div>
                        </div>

                        {/* Trading Permission Chips */}
                        <div className="flex flex-wrap gap-1.5">
                          <Badge variant="outline" className="text-[10px]">
                            {DRAWDOWN_MODEL_LABELS[offer.drawdownModel]}
                          </Badge>
                          <Badge variant="outline" className="text-[10px]">
                            {offer.payoutFrequency} payouts
                          </Badge>
                          {offer.feeRefundOnFirstPayout && (
                            <Badge
                              variant="outline"
                              className="border-emerald-500/40 text-[10px] text-emerald-700 dark:text-emerald-400"
                            >
                              Refundable Fee
                            </Badge>
                          )}
                          <Badge
                            variant="secondary"
                            className="text-[10px]"
                          >
                            Weekend: {offer.allowWeekendHolding ? "Yes" : "No"}
                          </Badge>
                          <Badge
                            variant="secondary"
                            className="text-[10px]"
                          >
                            News: {offer.allowNewsTrading ? "Yes" : "No"}
                          </Badge>
                          <Badge
                            variant="secondary"
                            className="text-[10px]"
                          >
                            EA: {offer.allowEaCopy ? "Yes" : "No"}
                          </Badge>
                        </div>

                        {/* Platforms & Actions */}
                        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                          <div className="flex flex-wrap gap-1">
                            {offer.platforms.map((p) => (
                              <Badge
                                key={p}
                                variant="outline"
                                className="font-mono text-[10px]"
                              >
                                {p}
                              </Badge>
                            ))}
                          </div>
                          <div className="flex items-center gap-1.5">
                            {canManage && (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-8 px-2 text-xs"
                                onClick={() => openEditOffer(offer)}
                              >
                                <Pencil className="me-1 h-3 w-3" /> Configure
                              </Button>
                            )}
                            <Button
                              size="sm"
                              disabled={isComingSoon}
                              onClick={() => openCheckoutSimulator(offer)}
                              className="h-8 gap-1.5 text-xs"
                            >
                              <ShoppingCart className="h-3.5 w-3.5" />
                              {isComingSoon
                                ? "Coming Soon"
                                : "Simulate Checkout"}
                            </Button>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}

            {/* Policy-Synced FAQ Footer */}
            <Card>
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-sm">
                    Frequently Asked Questions
                  </CardTitle>
                  <div className="flex flex-wrap gap-1.5">
                    <StatusBadge
                      tone={commercial.refundPolicy.enabled ? "success" : "muted"}
                    >
                      Refund: {commercial.refundPolicy.enabled ? `${commercial.refundPolicy.refundPct}%` : "Off"}
                    </StatusBadge>
                    <StatusBadge
                      tone={commercial.freeRetryPolicy.enabled ? "info" : "muted"}
                    >
                      Free Retry: {commercial.freeRetryPolicy.enabled ? `${commercial.freeRetryPolicy.maxFreeRetries}x` : "Off"}
                    </StatusBadge>
                    <StatusBadge
                      tone={commercial.feeCreditPolicy.enabled ? "info" : "muted"}
                    >
                      Fee Credit: {commercial.feeCreditPolicy.enabled ? `${commercial.feeCreditPolicy.creditPct}%` : "Off"}
                    </StatusBadge>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="grid gap-3 text-xs sm:grid-cols-2">
                {store.faqs.map((faq) => (
                  <div key={faq.id} className="rounded-md border bg-muted/20 p-3">
                    <p className="font-semibold text-foreground">
                      {faq.question}
                    </p>
                    <p className="mt-1 text-muted-foreground">{faq.answer}</p>
                  </div>
                ))}
              </CardContent>
            </Card>
          </TabsContent>

          {/* ---------------------------------------------------------- */}
          {/* TAB 2: Catalog Merchandising & Pricing                      */}
          {/* ---------------------------------------------------------- */}
          <TabsContent value="merchandising" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Catalog Merchandising, Badges &amp; Ordering
                </CardTitle>
                <CardDescription>
                  Control which programs appear on the trader portal, assign promotional badges or markdowns, reorder cards, and manage geo restrictions.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <div className="relative w-full md:max-w-xs">
                    <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search programs, ID, platform…"
                      className="pl-8"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Select
                      value={visFilter}
                      onValueChange={(v) =>
                        setVisFilter(v as MarketplaceVisibility | "all")
                      }
                    >
                      <SelectTrigger className="h-9 w-36 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Visibility</SelectItem>
                        <SelectItem value="live">Live</SelectItem>
                        <SelectItem value="coming-soon">Coming Soon</SelectItem>
                        <SelectItem value="hidden">Hidden</SelectItem>
                      </SelectContent>
                    </Select>
                    <Select
                      value={typeFilter}
                      onValueChange={(v) =>
                        setTypeFilter(v as MarketplaceProgramType | "all")
                      }
                    >
                      <SelectTrigger className="h-9 w-36 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Types</SelectItem>
                        <SelectItem value="2-step">2-Step</SelectItem>
                        <SelectItem value="1-step">1-Step</SelectItem>
                        <SelectItem value="3-step">3-Step</SelectItem>
                        <SelectItem value="instant">Instant Funded</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {selection.count > 0 && (
                  <BulkActionsBar
                    count={selection.count}
                    total={visibleIds.length}
                    onClear={selection.clear}
                  >
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 gap-1 text-xs"
                      disabled={!canManage}
                      onClick={() => handleBulkVisibility("live")}
                    >
                      <Eye className="h-3.5 w-3.5" /> Publish Live
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 gap-1 text-xs"
                      disabled={!canManage}
                      onClick={() => handleBulkVisibility("coming-soon")}
                    >
                      <Clock className="h-3.5 w-3.5" /> Coming Soon
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      className="h-7 gap-1 text-xs"
                      disabled={!canManage}
                      onClick={() => handleBulkVisibility("hidden")}
                    >
                      <EyeOff className="h-3.5 w-3.5" /> Bulk Hide
                    </Button>
                  </BulkActionsBar>
                )}

                <DataTable
                  columns={merchColumns}
                  data={merchandisingRows}
                  rowKey={(r) => r.id}
                  emptyTitle="No programs match your filter"
                  emptyDescription="Try clearing the search query or create a new program in Challenge Wizard."
                />
              </CardContent>
            </Card>
          </TabsContent>

          {/* ---------------------------------------------------------- */}
          {/* TAB 3: Side-by-Side Comparison & Readiness Audit            */}
          {/* ---------------------------------------------------------- */}
          <TabsContent value="compare" className="space-y-4">
            <Card>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">
                    Storefront Readiness &amp; Margin Audit
                  </CardTitle>
                  <CardDescription>
                    Automated checks across live offers, promo stacking, inverted $/10K tiers, and checkout add-ons.
                  </CardDescription>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => navigate("add-on-entitlements")}
                  >
                    <ExternalLink className="me-1 h-3 w-3" /> Add-Ons
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => navigate("challenge-types")}
                  >
                    <ExternalLink className="me-1 h-3 w-3" /> Challenge Types
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-2">
                {auditFindings.length === 0 ? (
                  <p className="flex items-center gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-4 w-4" />
                    All storefront readiness checks passed — pricing, badges, coupons, and add-ons look healthy.
                  </p>
                ) : (
                  auditFindings.map((f) => (
                    <div
                      key={f.id}
                      className="flex flex-wrap items-start gap-2.5 rounded-md border bg-muted/20 p-3 text-xs"
                    >
                      <StatusBadge
                        tone={
                          f.severity === "critical"
                            ? "danger"
                            : f.severity === "warning"
                              ? "warning"
                              : "info"
                        }
                      >
                        {f.severity}
                      </StatusBadge>
                      <div className="space-y-0.5">
                        <p className="font-semibold text-foreground">
                          {f.title}
                        </p>
                        <p className="text-muted-foreground">{f.detail}</p>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Side-by-Side Live Program Comparison
                </CardTitle>
                <CardDescription>
                  Compare rule fairness, drawdown models, payout cadence, and entry fees across all live programs.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {liveOffers.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No live programs to compare.
                  </p>
                ) : (
                  <div className="overflow-x-auto rounded-lg border">
                    <table className="w-full text-xs">
                      <thead className="bg-muted/50 text-left">
                        <tr>
                          <th className="px-3 py-2 font-semibold text-muted-foreground">
                            Attribute
                          </th>
                          {liveOffers.map((o) => (
                            <th key={o.id} className="px-3 py-2 font-bold">
                              {o.name}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        <tr>
                          <td className="px-3 py-2 text-muted-foreground">Model</td>
                          {liveOffers.map((o) => (
                            <td key={o.id} className="px-3 py-2">
                              {PROGRAM_TYPE_LABELS[o.type]}
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <td className="px-3 py-2 text-muted-foreground">Drawdown Type</td>
                          {liveOffers.map((o) => (
                            <td key={o.id} className="px-3 py-2">
                              {DRAWDOWN_MODEL_LABELS[o.drawdownModel]}
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <td className="px-3 py-2 text-muted-foreground">Profit Target</td>
                          {liveOffers.map((o) => (
                            <td key={o.id} className="px-3 py-2 font-mono">
                              {o.phase1TargetPct != null
                                ? `${o.phase1TargetPct}%${o.phase2TargetPct != null ? ` / ${o.phase2TargetPct}%` : ""}`
                                : "—"}
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <td className="px-3 py-2 text-muted-foreground">Daily / Max DD</td>
                          {liveOffers.map((o) => (
                            <td key={o.id} className="px-3 py-2 font-mono">
                              {o.dailyLossPct}% / {o.maxDrawdownPct}%
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <td className="px-3 py-2 text-muted-foreground">Min Days / Limit</td>
                          {liveOffers.map((o) => (
                            <td key={o.id} className="px-3 py-2">
                              {o.minTradingDays}d /{" "}
                              {o.maxDurationDays > 0
                                ? `${o.maxDurationDays}d`
                                : "Unlimited"}
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <td className="px-3 py-2 text-muted-foreground">Max Split</td>
                          {liveOffers.map((o) => {
                            const maxSplit = Math.max(
                              ...o.sizes.map((s) => s.splitPct),
                            );
                            return (
                              <td key={o.id} className="px-3 py-2 font-mono font-semibold">
                                {maxSplit}%
                              </td>
                            );
                          })}
                        </tr>
                        <tr>
                          <td className="px-3 py-2 text-muted-foreground">Fee Refund</td>
                          {liveOffers.map((o) => (
                            <td key={o.id} className="px-3 py-2">
                              {o.feeRefundOnFirstPayout ? (
                                <Check className="h-4 w-4 text-emerald-600" />
                              ) : (
                                "No"
                              )}
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <td className="px-3 py-2 text-muted-foreground">Weekend / News / EA</td>
                          {liveOffers.map((o) => (
                            <td key={o.id} className="px-3 py-2">
                              {o.allowWeekendHolding ? "Yes" : "No"} /{" "}
                              {o.allowNewsTrading ? "Yes" : "No"} /{" "}
                              {o.allowEaCopy ? "Yes" : "No"}
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <td className="px-3 py-2 text-muted-foreground">Starting Fee</td>
                          {liveOffers.map((o) => {
                            const smallest = [...o.sizes].sort(
                              (a, b) => a.size - b.size,
                            )[0];
                            const eff = computeTierEffectivePrice(
                              smallest.price,
                              o.promoDiscountPct,
                            );
                            return (
                              <td key={o.id} className="px-3 py-2 font-mono font-semibold">
                                {formatCurrency(eff, currency)}{" "}
                                <span className="text-[10px] font-normal text-muted-foreground">
                                  ({formatSizeShort(smallest.size)})
                                </span>
                              </td>
                            );
                          })}
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* ---------------------------------------------------------- */}
          {/* TAB 4: Hero, FAQs & Audit Trail                             */}
          {/* ---------------------------------------------------------- */}
          <TabsContent value="content" className="space-y-4">
            <div className="grid gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">
                    Storefront Hero &amp; Promo Banner
                  </CardTitle>
                  <CardDescription>
                    Changes persist locally and immediately update the Live Storefront Preview.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="mkt-headline">Headline</Label>
                    <Input
                      id="mkt-headline"
                      disabled={!canManage}
                      value={heroDraft.headline}
                      onChange={(e) =>
                        setHeroDraft((prev) => ({
                          ...prev,
                          headline: e.target.value,
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="mkt-sub">Subheadline</Label>
                    <Textarea
                      id="mkt-sub"
                      rows={3}
                      disabled={!canManage}
                      value={heroDraft.subheadline}
                      onChange={(e) =>
                        setHeroDraft((prev) => ({
                          ...prev,
                          subheadline: e.target.value,
                        }))
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between rounded-md border p-3">
                    <div>
                      <p className="text-sm font-medium">Promo Banner</p>
                      <p className="text-xs text-muted-foreground">
                        Show seasonal promotion strip above hero headline.
                      </p>
                    </div>
                    <Switch
                      disabled={!canManage}
                      checked={heroDraft.promoBannerEnabled}
                      onCheckedChange={(v) =>
                        setHeroDraft((prev) => ({
                          ...prev,
                          promoBannerEnabled: v,
                        }))
                      }
                    />
                  </div>
                  {heroDraft.promoBannerEnabled && (
                    <div className="space-y-3">
                      <div className="space-y-1.5">
                        <Label htmlFor="mkt-banner-text">Banner Text</Label>
                        <Input
                          id="mkt-banner-text"
                          disabled={!canManage}
                          value={heroDraft.promoBannerText}
                          onChange={(e) =>
                            setHeroDraft((prev) => ({
                              ...prev,
                              promoBannerText: e.target.value,
                            }))
                          }
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Highlight Coupon Code</Label>
                        <Select
                          disabled={!canManage}
                          value={heroDraft.highlightCouponCode || "NONE"}
                          onValueChange={(v) =>
                            setHeroDraft((prev) => ({
                              ...prev,
                              highlightCouponCode: v === "NONE" ? "" : v,
                            }))
                          }
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="NONE">None</SelectItem>
                            {coupons.map((c) => (
                              <SelectItem key={c.id} value={c.code}>
                                {c.code} (
                                {c.discountType === "percentage"
                                  ? `${c.discountValue}%`
                                  : `$${c.discountValue}`}
                                )
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  )}
                  <Button
                    size="sm"
                    disabled={!canManage}
                    onClick={handleSaveHero}
                    className="gap-1.5"
                  >
                    <Save className="h-3.5 w-3.5" /> Save Hero &amp; Banner
                  </Button>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">FAQ Manager</CardTitle>
                    <CardDescription>
                      Curate plain-language answers displayed beneath the marketplace grid.
                    </CardDescription>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!canManage}
                    onClick={() =>
                      setFaqDialog({
                        open: true,
                        id: "",
                        question: "",
                        answer: "",
                        category: "general",
                      })
                    }
                  >
                    <Plus className="me-1 h-3.5 w-3.5" /> Add FAQ
                  </Button>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {store.faqs.map((faq) => (
                    <div
                      key={faq.id}
                      className="rounded-md border bg-muted/20 p-3 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold">{faq.question}</span>
                            <Badge variant="outline" className="text-[10px]">
                              {faq.category}
                            </Badge>
                          </div>
                          <p className="text-muted-foreground">{faq.answer}</p>
                        </div>
                        <div className="flex shrink-0 gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7"
                            disabled={!canManage}
                            onClick={() =>
                              setFaqDialog({
                                open: true,
                                id: faq.id,
                                question: faq.question,
                                answer: faq.answer,
                                category: faq.category,
                              })
                            }
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-destructive hover:text-destructive"
                            disabled={!canManage}
                            onClick={() => {
                              deleteMarketplaceFaq(faq.id, actorName);
                              toast({ title: "FAQ deleted" });
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Marketplace Merchandising Audit Log
                </CardTitle>
                <CardDescription>
                  Tracks hero edits, visibility toggles, markdown changes, reordering, and FAQ updates.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <DataTable
                  columns={auditColumns}
                  data={store.auditHistory}
                  rowKey={(a) => a.id}
                  emptyTitle="No merchandising changes recorded yet"
                  emptyDescription="Toggle visibility, edit a badge, or save the hero banner to append an audit entry."
                />
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </PageContent>

      {/* ------------------------------------------------------------ */}
      {/* Interactive Checkout Simulator Dialog                         */}
      {/* ------------------------------------------------------------ */}
      <Dialog
        open={Boolean(simOffer)}
        onOpenChange={(open) => !open && setSimOffer(null)}
      >
        <DialogContent className="max-h-[88vh] max-w-xl overflow-y-auto">
          {simOffer && simQuote && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <ShoppingCart className="h-5 w-5 text-primary" />
                  Checkout Simulator — {simOffer.name}
                </DialogTitle>
                <DialogDescription>
                  Test live promo discounts, add-on upsells, and coupon validation before routing into checkout.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>Account Size</Label>
                    <Select value={simSizeId} onValueChange={setSimSizeId}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {simOffer.sizes.map((s) => (
                          <SelectItem key={s.id} value={s.id}>
                            {formatCurrency(s.size, currency)} —{" "}
                            {formatCurrency(s.price, currency)} ({s.splitPct}% split)
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Trading Platform</Label>
                    <Select value={simPlatform} onValueChange={setSimPlatform}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {simOffer.platforms.map((p) => (
                          <SelectItem key={p} value={p}>
                            {p}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Live Add-Ons */}
                <div className="space-y-2">
                  <Label>Checkout Add-Ons (from Add-On Entitlements)</Label>
                  {addOns.filter((a) => a.enabled).length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      No enabled add-ons available.
                    </p>
                  ) : (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {addOns
                        .filter((a) => a.enabled)
                        .map((addon) => {
                          const checked = simAddOnIds.includes(addon.id);
                          return (
                            <label
                              key={addon.id}
                              className={`flex cursor-pointer items-start gap-2 rounded-md border p-2.5 text-xs ${
                                checked
                                  ? "border-primary bg-primary/5"
                                  : "bg-muted/20"
                              }`}
                            >
                              <Checkbox
                                checked={checked}
                                onCheckedChange={(v) =>
                                  setSimAddOnIds((prev) =>
                                    v
                                      ? [...prev, addon.id]
                                      : prev.filter((id) => id !== addon.id),
                                  )
                                }
                              />
                              <div className="flex-1">
                                <p className="font-medium">{addon.name}</p>
                                <p className="text-[11px] text-muted-foreground">
                                  +{formatCurrency(addon.price, currency)}
                                </p>
                              </div>
                            </label>
                          );
                        })}
                    </div>
                  )}
                </div>

                {/* Coupon Input */}
                <div className="space-y-1.5">
                  <Label htmlFor="sim-coupon">Promo Coupon Code</Label>
                  <div className="flex gap-2">
                    <Input
                      id="sim-coupon"
                      value={simCouponCode}
                      onChange={(e) => setSimCouponCode(e.target.value)}
                      placeholder="e.g. WELCOME10"
                      className="font-mono uppercase"
                    />
                    {coupons.slice(0, 2).map((c) => (
                      <Button
                        key={c.id}
                        type="button"
                        size="sm"
                        variant="outline"
                        className="shrink-0 font-mono text-[10px]"
                        onClick={() => setSimCouponCode(c.code)}
                      >
                        {c.code}
                      </Button>
                    ))}
                  </div>
                  {simQuote.couponMessage && (
                    <p
                      className={`text-xs ${
                        simQuote.couponStatus === "applied"
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "text-destructive"
                      }`}
                    >
                      {simQuote.couponMessage}
                    </p>
                  )}
                </div>

                {/* Itemized Quote */}
                <div className="space-y-1.5 rounded-lg border bg-muted/30 p-3 text-xs">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Base Evaluation Fee</span>
                    <span className="font-mono tabular-nums">
                      {formatCurrency(simQuote.basePrice, currency)}
                    </span>
                  </div>
                  {simQuote.promoSavings > 0 && (
                    <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                      <span>Storefront Promo (-{simQuote.promoDiscountPct}%)</span>
                      <span className="font-mono tabular-nums">
                        -{formatCurrency(simQuote.promoSavings, currency)}
                      </span>
                    </div>
                  )}
                  {simQuote.addOnsTotal > 0 && (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">
                        Add-Ons ({simQuote.selectedAddOns.length})
                      </span>
                      <span className="font-mono tabular-nums">
                        +{formatCurrency(simQuote.addOnsTotal, currency)}
                      </span>
                    </div>
                  )}
                  {simQuote.couponDiscount > 0 && (
                    <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                      <span>Coupon Discount</span>
                      <span className="font-mono tabular-nums">
                        -{formatCurrency(simQuote.couponDiscount, currency)}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between border-t pt-2 text-sm font-bold">
                    <span>Final Payable</span>
                    <span className="font-mono tabular-nums">
                      {formatCurrency(simQuote.finalTotal, currency)}
                    </span>
                  </div>
                  <p className="text-right text-[10px] text-muted-foreground tabular-nums">
                    Effective funding cost: ${simQuote.effectivePricePer10k}/10K
                  </p>
                </div>
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => setSimOffer(null)}>
                  Close
                </Button>
                <Button
                  onClick={() => {
                    toast({
                      title: "Launching checkout",
                      description: `${simOffer.name} (${simPlatform}) — ${formatCurrency(simQuote.finalTotal, currency)}`,
                    });
                    navigate("checkout", {
                      challengeName: simOffer.name,
                      accountSize: String(simQuote.size.size),
                      price: String(simQuote.finalTotal),
                    });
                    setSimOffer(null);
                  }}
                >
                  Proceed to Checkout
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* ------------------------------------------------------------ */}
      {/* Edit Offer Merchandising Dialog                               */}
      {/* ------------------------------------------------------------ */}
      <Dialog
        open={Boolean(editOffer && editDraft)}
        onOpenChange={(open) => {
          if (!open) {
            setEditOffer(null);
            setEditDraft(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-lg">
          {editOffer && editDraft && (
            <>
              <DialogHeader>
                <DialogTitle>Configure {editOffer.name}</DialogTitle>
                <DialogDescription>
                  Update storefront display copy, promo markdown, platform chips, and geo restrictions.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="eo-tagline">Tagline</Label>
                  <Input
                    id="eo-tagline"
                    value={editDraft.tagline}
                    onChange={(e) =>
                      setEditDraft((prev) =>
                        prev ? { ...prev, tagline: e.target.value } : prev,
                      )
                    }
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>Visibility</Label>
                    <Select
                      value={editDraft.visibility}
                      onValueChange={(v) =>
                        setEditDraft((prev) =>
                          prev
                            ? { ...prev, visibility: v as MarketplaceVisibility }
                            : prev,
                        )
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="live">Live</SelectItem>
                        <SelectItem value="coming-soon">Coming Soon</SelectItem>
                        <SelectItem value="hidden">Hidden</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Badge</Label>
                    <Select
                      value={editDraft.badge}
                      onValueChange={(v) =>
                        setEditDraft((prev) =>
                          prev ? { ...prev, badge: v as MarketplaceBadge } : prev,
                        )
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(
                          Object.entries(BADGE_LABELS) as [
                            MarketplaceBadge,
                            string,
                          ][]
                        ).map(([k, label]) => (
                          <SelectItem key={k} value={k}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="eo-promo" className="flex items-center gap-1">
                      <Percent className="h-3 w-3" /> Storefront Promo %
                    </Label>
                    <Input
                      id="eo-promo"
                      type="number"
                      min={0}
                      max={60}
                      value={editDraft.promoDiscountPct}
                      onChange={(e) =>
                        setEditDraft((prev) =>
                          prev
                            ? { ...prev, promoDiscountPct: e.target.value }
                            : prev,
                        )
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="eo-max-acc">Max Concurrent Accts</Label>
                    <Input
                      id="eo-max-acc"
                      type="number"
                      min={1}
                      max={20}
                      value={editDraft.maxConcurrentAccounts}
                      onChange={(e) =>
                        setEditDraft((prev) =>
                          prev
                            ? { ...prev, maxConcurrentAccounts: e.target.value }
                            : prev,
                        )
                      }
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label>Allowed Platforms</Label>
                  <div className="flex flex-wrap gap-1.5">
                    {AVAILABLE_PLATFORMS.map((p) => {
                      const active = editDraft.platforms.includes(p);
                      return (
                        <button
                          key={p}
                          type="button"
                          onClick={() =>
                            setEditDraft((prev) => {
                              if (!prev) return prev;
                              const next = active
                                ? prev.platforms.filter((x) => x !== p)
                                : [...prev.platforms, p];
                              return { ...prev, platforms: next };
                            })
                          }
                          className={`rounded-md border px-2.5 py-1 font-mono text-xs font-medium ${
                            active
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border bg-muted/30 text-muted-foreground"
                          }`}
                        >
                          {p}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="eo-geo" className="flex items-center gap-1">
                    <Globe className="h-3 w-3" /> Restricted Countries (ISO-2, comma-separated)
                  </Label>
                  <Input
                    id="eo-geo"
                    value={editDraft.restrictedCountriesText}
                    onChange={(e) =>
                      setEditDraft((prev) =>
                        prev
                          ? { ...prev, restrictedCountriesText: e.target.value }
                          : prev,
                      )
                    }
                    placeholder="KP, IR, SY"
                  />
                </div>
              </div>
              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => {
                    setEditOffer(null);
                    setEditDraft(null);
                  }}
                >
                  Cancel
                </Button>
                <Button onClick={saveEditOffer}>Save Merchandising</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* ------------------------------------------------------------ */}
      {/* Add / Edit FAQ Dialog                                         */}
      {/* ------------------------------------------------------------ */}
      <Dialog
        open={faqDialog.open}
        onOpenChange={(open) => setFaqDialog((prev) => ({ ...prev, open }))}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {faqDialog.id ? "Edit FAQ" : "Add Marketplace FAQ"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Category</Label>
              <Select
                value={faqDialog.category}
                onValueChange={(v) =>
                  setFaqDialog((prev) => ({
                    ...prev,
                    category: v as FaqCategory,
                  }))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="general">General</SelectItem>
                  <SelectItem value="rules">Rules</SelectItem>
                  <SelectItem value="payouts">Payouts</SelectItem>
                  <SelectItem value="billing">Billing</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="faq-q">Question</Label>
              <Input
                id="faq-q"
                value={faqDialog.question}
                onChange={(e) =>
                  setFaqDialog((prev) => ({ ...prev, question: e.target.value }))
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="faq-a">Answer</Label>
              <Textarea
                id="faq-a"
                rows={4}
                value={faqDialog.answer}
                onChange={(e) =>
                  setFaqDialog((prev) => ({ ...prev, answer: e.target.value }))
                }
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() =>
                setFaqDialog((prev) => ({ ...prev, open: false }))
              }
            >
              Cancel
            </Button>
            <Button
              disabled={!faqDialog.question.trim() || !faqDialog.answer.trim()}
              onClick={handleSaveFaq}
            >
              Save FAQ
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
