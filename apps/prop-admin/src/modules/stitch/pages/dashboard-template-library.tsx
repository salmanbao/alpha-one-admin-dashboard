"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { useToast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { usePlatform } from "@/lib/platform/platform-context";

type TemplateScopeTab = "my" | "defaults" | "community";
type DistributionScope = "Private (Only Me)" | "Tenant-Wide" | "Platform-Wide";

interface TemplateItem {
  id: string;
  title: string;
  description: string;
  scopeTab: TemplateScopeTab;
  distribution: DistributionScope;
  category: string;
  version: string;
  author: string;
  authorRole: string;
  authorInitials: string;
  appliedLabel: string;
  appliedOrder: number;
  tags: string[];
  codeLabel: string;
  telemetryTag: string;
  telemetryAccent: "error" | "primary" | "tertiary";
  tenantsCount: number;
  isSystem?: boolean;
  widgets: Array<{ name: string; meta: string; slot: string; mandatory?: boolean }>;
  changelog: string;
}

const INITIAL_TEMPLATES: TemplateItem[] = [
  {
    id: "tpl-war-room",
    title: "High-Frequency Risk & Breach War-Room",
    description:
      "Real-time surveillance layout optimized for desk operators monitoring live drawdown velocity and STP socket latencies.",
    scopeTab: "my",
    distribution: "Platform-Wide",
    category: "Operations",
    version: "v2.4.0",
    author: "Marcus Vance",
    authorRole: "Principal Platform Admin",
    authorInitials: "MV",
    appliedLabel: "Applied 2h ago",
    appliedOrder: 1,
    tags: ["#Risk", "#Drawdown", "#FIX-4.4", "#Sub-Millisecond"],
    codeLabel: "WAR_ROOM // LIVE_SURV",
    telemetryTag: "LATENCY: 0.8ms",
    telemetryAccent: "error",
    tenantsCount: 6,
    widgets: [
      { name: "Consolidated Volume & Net P&L", meta: "Line Chart · 7d lookback · 1h grain", slot: "Slot 1, 2" },
      { name: "Attention Center & Priority Triage", meta: "Live alert listener · Severity > Critical", slot: "Mandatory", mandatory: true },
      { name: "Multi-Module Metric Strip", meta: "5 Telemetry KPIs · Target thresholds", slot: "Slot 4" },
      { name: "Challenge Tiers & Pass Velocity", meta: "100k, 200k, 50k conversion tracking", slot: "Slot 5" },
    ],
    changelog: "Added kernel-bypass DPDK execution latency telemetry and automated quarantine toggles.",
  },
  {
    id: "tpl-c-suite",
    title: "Executive C-Suite & Financial Performance",
    description:
      "Macro-level aggregation of gross challenge revenue, refund ratios, net pass velocities, and trader retention metrics.",
    scopeTab: "my",
    distribution: "Tenant-Wide",
    category: "Executive",
    version: "v1.9.2",
    author: "Elena Althaus (CRO)",
    authorRole: "Chief Revenue Officer",
    authorInitials: "EA",
    appliedLabel: "Yesterday 14:22 UTC",
    appliedOrder: 2,
    tags: ["#P&L", "#MRR", "#Executive", "#Investor-Ready"],
    codeLabel: "C_SUITE // MACRO_REV",
    telemetryTag: "+$1.48M MTD",
    telemetryAccent: "primary",
    tenantsCount: 4,
    widgets: [
      { name: "Gross MRR & Challenge Sales", meta: "Cohort attribution · 30d window", slot: "Slot 1, 2" },
      { name: "Pass Margin & Liability Gauge", meta: "Live capital exposure vs fees", slot: "Slot 3" },
      { name: "Payout Ratio Velocity", meta: "Wise & crypto rail cadence", slot: "Slot 4" },
    ],
    changelog: "Unified net MRR recognition with multi-rail refund adjustment reconciliation.",
  },
  {
    id: "tpl-stp-mesh",
    title: "STP Broker Execution & Latency Telemetry",
    description:
      "Dedicated bridge engineering dashboard tracking tick quotes, MT5/DXTrade gateways, and FIX 4.4 dropped message alerts.",
    scopeTab: "my",
    distribution: "Platform-Wide",
    category: "Trading",
    version: "v3.1.0",
    author: "Marcus Vance",
    authorRole: "Principal Platform Admin",
    authorInitials: "MV",
    appliedLabel: "Applied May 14, 2025",
    appliedOrder: 4,
    tags: ["#STP", "#Bridges", "#LD4", "#Equinix"],
    codeLabel: "TELEMETRY // FIX44_MESH",
    telemetryTag: "SOCKETS: 128 ACTIVE",
    telemetryAccent: "primary",
    tenantsCount: 8,
    widgets: [
      { name: "Equinix LD4 Tick Jitter", meta: "Histogram · 100ms sampling", slot: "Slot 1" },
      { name: "FIX 4.4 Socket Health Matrix", meta: "MT5 / DXTrade / cTrader bridges", slot: "Slot 2" },
      { name: "Order Fill Slippage Distribution", meta: "99th percentile execution audit", slot: "Slot 3, 4" },
    ],
    changelog: "Added NY4 and TY3 cross-connect failover probes and zero-packet-drop monitors.",
  },
  {
    id: "tpl-challenge-funnel",
    title: "Challenge Funnel & Passing Velocity",
    description:
      "Standard operations console for challenge administrators evaluating stage transitions and trader retention decay.",
    scopeTab: "defaults",
    distribution: "Tenant-Wide",
    category: "Operations",
    version: "v1.4.2",
    author: "Growth Operations Team",
    authorRole: "PFaaS Core Team",
    authorInitials: "GO",
    appliedLabel: "Applied 3 days ago",
    appliedOrder: 3,
    tags: ["#Funnel", "#Phase-1", "#Conversion", "#Certificates"],
    codeLabel: "FUNNEL // VELOCITY_MAP",
    telemetryTag: "12.4% CONV",
    telemetryAccent: "primary",
    tenantsCount: 11,
    isSystem: true,
    widgets: [
      { name: "Phase 1 → Funded Funnel", meta: "Stage transition dropoff curve", slot: "Slot 1, 2" },
      { name: "Daily Certificate Issuance", meta: "Verified SHA-256 ledger output", slot: "Slot 3" },
    ],
    changelog: "Added automated certificate velocity KPIs and phase-2 breach sensitivity indicators.",
  },
  {
    id: "tpl-payout-triage",
    title: "Daily Settlement & Payout Approvals Hub",
    description:
      "Triage workspace for finance officers reviewing batch payouts, KYC clears, and AML risk thresholds.",
    scopeTab: "defaults",
    distribution: "Tenant-Wide",
    category: "Compliance",
    version: "v2.0.1",
    author: "Finance & Accounting Desk",
    authorRole: "Treasury Operations",
    authorInitials: "FA",
    appliedLabel: "Applied May 12, 2025",
    appliedOrder: 5,
    tags: ["#Payouts", "#Settlement", "#Wise", "#AML-Cleared"],
    codeLabel: "PAYOUT_QUEUE // TRIAGE",
    telemetryTag: "14 PENDING",
    telemetryAccent: "tertiary",
    tenantsCount: 9,
    isSystem: true,
    widgets: [
      { name: "Dual-Sig Payout Queue", meta: "Wise / SEPA / USDC rails", slot: "Slot 1, 2" },
      { name: "AML Risk Threshold Clearance", meta: "Automated pre-release screen", slot: "Mandatory", mandatory: true },
    ],
    changelog: "Enforces mandatory AML sign-off before releasing payouts above $10,000.",
  },
  {
    id: "tpl-master-console",
    title: "Multi-Tenant Institutional Master Console",
    description:
      "The out-of-the-box global operations dashboard featuring cross-firm telemetry and infrastructure uptime.",
    scopeTab: "community",
    distribution: "Platform-Wide",
    category: "Operations",
    version: "v4.0.0",
    author: "Platform Super-Admin",
    authorRole: "Global Architecture",
    authorInitials: "PA",
    appliedLabel: "System Baseline",
    appliedOrder: 6,
    tags: ["#SuperAdmin", "#MultiTenant", "#Cluster", "#Master"],
    codeLabel: "INST_MASTER // CLUSTER_MESH",
    telemetryTag: "ALL NODES OK",
    telemetryAccent: "primary",
    tenantsCount: 14,
    isSystem: true,
    widgets: [
      { name: "Cluster Node Uptime Mesh", meta: "LD4 / NY4 / TY3 regional status", slot: "Slot 1, 2" },
      { name: "Institutional MRR Runrate", meta: "Consolidated firm-level billing", slot: "Slot 3, 4" },
    ],
    changelog: "Baseline multi-tenant cluster posture with WORM audit attestation.",
  },
];

const DEFAULT_TAGS = ["#Risk", "#Drawdown", "#FIX44", "#LD4"];
const DEFAULT_NAME = "London Desk Execution & Risk War-Room";
const DEFAULT_DESC =
  "High-density operational layout capturing live consolidated volume, drawdown dispersion, active challenge pass rates, and FIX 4.4 bridge settlement streams.";

export function DashboardTemplateLibraryStitchPage() {
  const { navigate } = usePlatform();
  const { toast } = useToast();

  const [templates, setTemplates] = React.useState<TemplateItem[]>(INITIAL_TEMPLATES);
  const [activeTemplateId, setActiveTemplateId] = React.useState<string>("tpl-war-room");
  const [scopeTab, setScopeTab] = React.useState<TemplateScopeTab>("my");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [categoryFilter, setCategoryFilter] = React.useState("All");
  const [tagFilter, setTagFilter] = React.useState("All");
  const [sortBy, setSortBy] = React.useState<"recent" | "name" | "tenants">("recent");
  const [viewMode, setViewMode] = React.useState<"grid" | "list">("grid");
  const [menuOpenId, setMenuOpenId] = React.useState<string | null>(null);

  // Overlays
  const [so0, setSo0] = React.useState(false); // Save Current Layout drawer
  const [previewTemplateId, setPreviewTemplateId] = React.useState<string | null>(null);
  const [importOpen, setImportOpen] = React.useState(false);

  // Preview Modal state
  const [previewDensity, setPreviewDensity] = React.useState<"fit" | "tablet" | "dark">("fit");
  const [quarantinedAccounts, setQuarantinedAccounts] = React.useState([
    {
      id: "#TR-89211",
      firm: "Apex Global Fund",
      reason: "Drawdown 4.1% (Limit 3.0%)",
      status: "Soft Closed" as "Soft Closed" | "Released",
    },
    {
      id: "#TR-89214",
      firm: "Vantage Prop Desk",
      reason: "HFT Burst Spike (84 ord/sec)",
      status: "Throttled" as "Throttled" | "Under Review",
    },
  ]);

  // Save Template Drawer form state
  const [formName, setFormName] = React.useState(DEFAULT_NAME);
  const [formDesc, setFormDesc] = React.useState(DEFAULT_DESC);
  const [formCategory, setFormCategory] = React.useState("Risk & Surveillance");
  const [formScope, setFormScope] = React.useState<DistributionScope>("Tenant-Wide");
  const [formTags, setFormTags] = React.useState<string[]>(DEFAULT_TAGS);
  const [newTagInput, setNewTagInput] = React.useState("");
  const [showTagInput, setShowTagInput] = React.useState(false);
  const [lockMandatory, setLockMandatory] = React.useState(true);
  const [autoSync, setAutoSync] = React.useState(true);
  const [includeFilters, setIncludeFilters] = React.useState(true);

  // Import JSON Modal state
  const [importJsonText, setImportJsonText] = React.useState(
    JSON.stringify(
      {
        title: "NY4 Desk Liquidity & Drawdown View",
        category: "Trading",
        description: "Pre-configured low-latency order flow and equity protection monitor.",
        tags: ["#NY4", "#Risk", "#FIX-4.4"],
      },
      null,
      2
    )
  );

  const closeAllOverlays = React.useCallback(() => {
    setSo0(false);
    setPreviewTemplateId(null);
    setImportOpen(false);
    setMenuOpenId(null);
  }, []);

  useEscapeKey(Boolean(so0 || previewTemplateId || importOpen || menuOpenId), closeAllOverlays);

  const previewTemplate = React.useMemo(
    () => templates.find((t) => t.id === previewTemplateId) ?? null,
    [templates, previewTemplateId]
  );

  const allCategories = React.useMemo(
    () => Array.from(new Set(templates.map((t) => t.category))).sort(),
    [templates]
  );
  const allTags = React.useMemo(
    () => Array.from(new Set(templates.flatMap((t) => t.tags))).sort(),
    [templates]
  );

  const scopeCounts = React.useMemo(
    () => ({
      my: templates.filter((t) => t.scopeTab === "my").length,
      defaults: templates.filter((t) => t.scopeTab === "defaults").length,
      community: templates.filter((t) => t.scopeTab === "community").length,
    }),
    [templates]
  );

  const filteredTemplates = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = templates.filter((t) => {
      if (t.scopeTab !== scopeTab) return false;
      if (categoryFilter !== "All" && t.category !== categoryFilter) return false;
      if (tagFilter !== "All" && !t.tags.includes(tagFilter)) return false;
      if (q) {
        const hay = `${t.title} ${t.description} ${t.author} ${t.tags.join(" ")} ${t.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return [...list].sort((a, b) => {
      if (sortBy === "name") return a.title.localeCompare(b.title);
      if (sortBy === "tenants") return b.tenantsCount - a.tenantsCount;
      return a.appliedOrder - b.appliedOrder;
    });
  }, [templates, scopeTab, categoryFilter, tagFilter, searchQuery, sortBy]);

  const handleApplyTemplate = (tpl: TemplateItem) => {
    setActiveTemplateId(tpl.id);
    setTemplates((prev) =>
      prev.map((item) =>
        item.id === tpl.id
          ? { ...item, appliedLabel: "Applied just now", appliedOrder: 0, tenantsCount: item.tenantsCount + 1 }
          : { ...item, appliedOrder: item.appliedOrder + 1 }
      )
    );
    recordAudit({
      action: "dashboard_template.applied",
      entity: "DashboardTemplate",
      entityId: tpl.id,
      summary: `Applied workspace layout "${tpl.title}" (${tpl.version}) to current operator desk.`,
      severity: "info",
    });
    toast({
      title: "Template Applied to Workspace",
      description: `${tpl.title} (${tpl.version}) is now active across your operations desk.`,
    });
  };

  const handleDuplicateTemplate = (tpl: TemplateItem) => {
    const copy: TemplateItem = {
      ...tpl,
      id: `tpl-copy-${Date.now().toString(36)}`,
      title: `${tpl.title} (Custom Copy)`,
      scopeTab: "my",
      distribution: "Private (Only Me)",
      version: "v1.0.0",
      author: "Marcus Vance",
      authorInitials: "MV",
      appliedLabel: "Cloned just now",
      appliedOrder: 0,
      tenantsCount: 1,
      isSystem: false,
    };
    setTemplates((prev) => [copy, ...prev]);
    setScopeTab("my");
    setMenuOpenId(null);
    setPreviewTemplateId(null);
    recordAudit({
      action: "dashboard_template.duplicated",
      entity: "DashboardTemplate",
      entityId: copy.id,
      summary: `Duplicated "${tpl.title}" into My Templates as "${copy.title}".`,
      severity: "info",
    });
    toast({
      title: "Duplicated to My Templates",
      description: `Created editable blueprint "${copy.title}".`,
    });
  };

  const handleExportTemplateJson = (tpl: TemplateItem) => {
    const payload = {
      schema: "terradesk.dashboard.template/v2",
      exportedAt: new Date().toISOString(),
      template: tpl,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${tpl.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
    recordAudit({
      action: "dashboard_template.exported",
      entity: "DashboardTemplate",
      entityId: tpl.id,
      summary: `Exported JSON specification for "${tpl.title}".`,
      severity: "info",
    });
    toast({
      title: "Blueprint Exported",
      description: `Downloaded ${tpl.id}.json with SHA-256 manifest.`,
    });
  };

  const handleDeleteTemplate = (tpl: TemplateItem) => {
    setTemplates((prev) => prev.filter((item) => item.id !== tpl.id));
    setMenuOpenId(null);
    recordAudit({
      action: "dashboard_template.deleted",
      entity: "DashboardTemplate",
      entityId: tpl.id,
      summary: `Removed custom dashboard template "${tpl.title}".`,
      severity: "warning",
    });
    toast({
      title: "Template Removed",
      description: `Deleted "${tpl.title}" from your local registry.`,
    });
  };

  const handleAddTag = () => {
    const clean = newTagInput.trim();
    if (!clean) return;
    const normalized = clean.startsWith("#") ? clean : `#${clean}`;
    if (!formTags.includes(normalized)) {
      setFormTags((prev) => [...prev, normalized]);
    }
    setNewTagInput("");
    setShowTagInput(false);
  };

  const handleSaveNewTemplate = () => {
    if (!formName.trim()) {
      toast({
        title: "Template Name Required",
        description: "Please provide a valid institutional template name before publishing.",
        variant: "destructive",
      });
      return;
    }
    const created: TemplateItem = {
      id: `tpl-${Date.now().toString(36)}`,
      title: formName.trim(),
      description: formDesc.trim() || DEFAULT_DESC,
      scopeTab: formScope === "Platform-Wide" ? "community" : "my",
      distribution: formScope,
      category: formCategory.includes("Risk") ? "Operations" : formCategory,
      version: "v1.0.0",
      author: "Marcus Vance",
      authorRole: "Lead Platform Operator",
      authorInitials: "MV",
      appliedLabel: "Published just now",
      appliedOrder: 0,
      tags: formTags.length > 0 ? formTags : ["#Custom"],
      codeLabel: "CUSTOM // DESK_LAYOUT",
      telemetryTag: lockMandatory ? "LOCKED TRIAGE" : "FLEXIBLE GRID",
      telemetryAccent: "primary",
      tenantsCount: formScope === "Platform-Wide" ? 8 : 1,
      widgets: INITIAL_TEMPLATES[0].widgets,
      changelog: `Published with ${lockMandatory ? "mandatory widget lock" : "flexible layout"}${
        autoSync ? " and role auto-sync" : ""
      }${includeFilters ? " including 30d filters" : ""}.`,
    };
    setTemplates((prev) => [created, ...prev]);
    setScopeTab(created.scopeTab);
    setActiveTemplateId(created.id);
    setSo0(false);
    recordAudit({
      action: "dashboard_template.published",
      entity: "DashboardTemplate",
      entityId: created.id,
      summary: `Published template "${created.title}" (${created.distribution}) signed by Vance_M#0x8F9A.`,
      severity: "info",
    });
    toast({
      title: "Template Saved & Published",
      description: `"${created.title}" replicated across LD4, NY4, and TY3 nodes.`,
    });
  };

  const handleImportSubmit = () => {
    try {
      const parsed = JSON.parse(importJsonText) as {
        title?: string;
        category?: string;
        description?: string;
        tags?: string[];
      };
      const title = (parsed.title || "").trim();
      if (!title) {
        toast({
          title: "Invalid Blueprint JSON",
          description: "Blueprint JSON must contain a non-empty title property.",
          variant: "destructive",
        });
        return;
      }
      const imported: TemplateItem = {
        id: `tpl-imp-${Date.now().toString(36)}`,
        title,
        description: parsed.description || "Imported institutional operations template blueprint.",
        scopeTab: "my",
        distribution: "Tenant-Wide",
        category: parsed.category || "Operations",
        version: "v1.0.0",
        author: "Imported Manifest",
        authorRole: "JSON Registry Import",
        authorInitials: "IM",
        appliedLabel: "Imported just now",
        appliedOrder: 0,
        tags: Array.isArray(parsed.tags) && parsed.tags.length ? parsed.tags : ["#Imported"],
        codeLabel: "IMPORTED // JSON_SPEC",
        telemetryTag: "VERIFIED SHA",
        telemetryAccent: "primary",
        tenantsCount: 1,
        widgets: INITIAL_TEMPLATES[0].widgets,
        changelog: "Imported via JSON template manifest validator.",
      };
      setTemplates((prev) => [imported, ...prev]);
      setScopeTab("my");
      setImportOpen(false);
      recordAudit({
        action: "dashboard_template.imported",
        entity: "DashboardTemplate",
        entityId: imported.id,
        summary: `Imported JSON template blueprint "${imported.title}".`,
        severity: "info",
      });
      toast({
        title: "Template Imported",
        description: `"${imported.title}" validated and added to My Templates.`,
      });
    } catch {
      toast({
        title: "JSON Parse Error",
        description: "Verify the JSON payload syntax before importing.",
        variant: "destructive",
      });
    }
  };

  const clearFilters = () => {
    setSearchQuery("");
    setCategoryFilter("All");
    setTagFilter("All");
    setSortBy("recent");
  };

  const activeTemplate = templates.find((t) => t.id === activeTemplateId) ?? templates[0];

  return (
    <>
      <div className="flex flex-col w-full pb-16 space-y-6">
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs text-muted-foreground font-medium tracking-wide">
            <button
              type="button"
              onClick={() => navigate("overview")}
              className="hover:text-primary transition-colors cursor-pointer"
            >
              Platform Governance
            </button>
            <span className="text-muted-foreground/50 font-normal">/</span>
            <button
              type="button"
              onClick={() => navigate("overview-saved-views")}
              className="hover:text-primary transition-colors cursor-pointer"
            >
              Dashboard Manager
            </button>
            <span className="text-muted-foreground/50 font-normal">/</span>
            <span className="text-on-surface font-semibold">Template Library</span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-surface-container-low shadow-[0_2px_12px_rgba(46,50,48,0.03)]">
            <div className="flex items-center gap-3">
              <div className="w-2 h-2 rounded-full bg-primary animate-ping" />
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-bold text-on-surface">Template Sync Active:</span>
                <span className="text-muted-foreground">
                  {templates.length} platform templates cached · Active desk:{" "}
                  <strong className="text-on-surface">{activeTemplate?.title}</strong>
                </span>
                <span className="px-2 py-0.5 rounded-md bg-surface-container-high text-[11px] font-mono font-semibold text-on-surface-variant">
                  LD4
                </span>
                <span className="px-2 py-0.5 rounded-md bg-surface-container-high text-[11px] font-mono font-semibold text-on-surface-variant">
                  NY4
                </span>
                <span className="px-2 py-0.5 rounded-md bg-surface-container-high text-[11px] font-mono font-semibold text-on-surface-variant">
                  TY3
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2 text-[11px] font-mono text-muted-foreground">
              <PortalIcon name="verified" className="text-[15px] text-primary" />
              <span>SHA-256 Digest Confirmed</span>
            </div>
          </div>
        </div>

        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pt-1">
          <div className="space-y-1">
            <h1 className="font-headline text-3xl font-bold tracking-tight text-on-surface">
              Dashboard Template Library
            </h1>
            <p className="text-sm text-muted-foreground max-w-3xl leading-relaxed">
              Curate, publish, and deploy standardized institutional operations layouts across tenant environments and
              operator roles.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold transition-all shadow-[0_2px_8px_rgba(46,50,48,0.04)]"
            >
              <PortalIcon name="file_upload" className="text-[18px]" />
              <span>Import Template</span>
            </button>
            <button
              type="button"
              onClick={() => setSo0(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary hover:bg-primary-container text-primary-foreground text-xs font-semibold transition-all shadow-[0_4px_16px_rgba(74,124,89,0.24)]"
            >
              <PortalIcon name="bookmark_add" className="text-[18px]" />
              <span>Save Current as Template</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-xl bg-surface-container-low flex flex-col justify-between shadow-[0_4px_20px_rgba(46,50,48,0.03)]">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-xs uppercase tracking-wider font-semibold">Total Templates</span>
              <PortalIcon name="layers" className="text-[18px] text-primary" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-headline text-2xl font-bold text-on-surface">{templates.length}</span>
              <span className="text-xs font-medium text-muted-foreground">Available</span>
            </div>
            <div className="mt-2 text-[11px] text-on-surface-variant flex items-center gap-1.5 font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-primary" />
              <span>{scopeCounts.my} Custom</span>
              <span className="text-muted-foreground/40">·</span>
              <span>{scopeCounts.defaults} Defaults</span>
              <span className="text-muted-foreground/40">·</span>
              <span>{scopeCounts.community} Community</span>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-surface-container-low flex flex-col justify-between shadow-[0_4px_20px_rgba(46,50,48,0.03)]">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-xs uppercase tracking-wider font-semibold">Most Applied</span>
              <PortalIcon name="trending_up" className="text-[18px] text-tertiary" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-headline text-lg font-bold text-on-surface truncate">
                {activeTemplate?.title ?? "Risk War-Room"}
              </span>
              <span className="text-xs font-mono text-tertiary font-semibold">{activeTemplate?.version}</span>
            </div>
            <div className="mt-2 text-[11px] text-muted-foreground font-medium flex items-center gap-1">
              <PortalIcon name="domain" className="text-[14px] text-primary" />
              <span>Applied to {activeTemplate?.tenantsCount ?? 6} Institutional Tenants</span>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-surface-container-low flex flex-col justify-between shadow-[0_4px_20px_rgba(46,50,48,0.03)]">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-xs uppercase tracking-wider font-semibold">Active In Production</span>
              <PortalIcon name="bolt" className="text-[18px] text-primary" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-headline text-2xl font-bold text-on-surface">
                {templates.reduce((acc, t) => acc + t.tenantsCount, 0)}
              </span>
              <span className="text-xs font-medium text-muted-foreground">Tenant Bindings</span>
            </div>
            <div className="mt-2 text-[11px] text-on-surface-variant font-medium flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-primary" />
              <span>142 operator seats bound</span>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-surface-container-low flex flex-col justify-between shadow-[0_4px_20px_rgba(46,50,48,0.03)]">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-xs uppercase tracking-wider font-semibold">Cluster Sync Status</span>
              <PortalIcon name="sync_saved_locally" className="text-[18px] text-primary" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-headline text-2xl font-bold text-on-surface">100%</span>
              <span className="text-xs font-semibold text-primary">Synchronized</span>
            </div>
            <div className="mt-2 text-[11px] font-mono text-muted-foreground flex items-center gap-1">
              <span>LD4 / NY4 enclaves synced &lt;14ms</span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between bg-surface-container-low p-1.5 rounded-xl shadow-[0_2px_10px_rgba(46,50,48,0.02)]">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setScopeTab("my")}
              className={`px-4 py-2 rounded-lg text-xs flex items-center gap-2 transition-all ${
                scopeTab === "my"
                  ? "bg-surface-container-lowest text-primary font-bold shadow-sm"
                  : "text-muted-foreground hover:text-on-surface hover:bg-surface-container font-medium"
              }`}
            >
              <PortalIcon name="dashboard_customize" className="text-[16px]" />
              <span>My Templates ({scopeCounts.my})</span>
              {scopeTab === "my" && <span className="w-1.5 h-1.5 rounded-full bg-primary" />}
            </button>
            <button
              type="button"
              onClick={() => setScopeTab("defaults")}
              className={`px-4 py-2 rounded-lg text-xs flex items-center gap-2 transition-all ${
                scopeTab === "defaults"
                  ? "bg-surface-container-lowest text-primary font-bold shadow-sm"
                  : "text-muted-foreground hover:text-on-surface hover:bg-surface-container font-medium"
              }`}
            >
              <PortalIcon name="verified" className="text-[16px]" />
              <span>Platform Defaults ({scopeCounts.defaults})</span>
              {scopeTab === "defaults" && <span className="w-1.5 h-1.5 rounded-full bg-primary" />}
            </button>
            <button
              type="button"
              onClick={() => setScopeTab("community")}
              className={`px-4 py-2 rounded-lg text-xs flex items-center gap-2 transition-all ${
                scopeTab === "community"
                  ? "bg-surface-container-lowest text-primary font-bold shadow-sm"
                  : "text-muted-foreground hover:text-on-surface hover:bg-surface-container font-medium"
              }`}
            >
              <PortalIcon name="public" className="text-[16px]" />
              <span>Community &amp; Exchange ({scopeCounts.community})</span>
              {scopeTab === "community" && <span className="w-1.5 h-1.5 rounded-full bg-primary" />}
            </button>
          </div>
          <div className="hidden sm:flex items-center gap-2 pe-2 text-[11px] text-muted-foreground">
            <PortalIcon name="tune" className="text-[14px]" />
            <span>Live Tenant Engine Scope</span>
          </div>
        </div>

        <div className="p-3 rounded-xl bg-surface-container-low shadow-[0_2px_12px_rgba(46,50,48,0.03)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[280px]">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <PortalIcon name="search" className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground text-[17px]" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full ps-9 pe-3 py-2 bg-surface-container rounded-lg text-xs text-on-surface placeholder:text-muted-foreground focus:outline-none focus:bg-surface-container-lowest focus:ring-1 focus:ring-primary transition-all"
                placeholder="Search templates by name, tag, or author..."
                type="text"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by Category"
              className="px-3 py-2 bg-surface-container hover:bg-surface-container-high rounded-lg text-xs font-semibold text-on-surface focus:outline-none cursor-pointer"
            >
              <option value="All">Category: All Categories</option>
              {allCategories.map((cat) => (
                <option key={cat} value={cat}>
                  Category: {cat}
                </option>
              ))}
            </select>

            <select
              value={tagFilter}
              onChange={(e) => setTagFilter(e.target.value)}
              aria-label="Filter by Tag"
              className="px-3 py-2 bg-surface-container hover:bg-surface-container-high rounded-lg text-xs font-semibold text-on-surface focus:outline-none cursor-pointer"
            >
              <option value="All">Tags: All Tags</option>
              {allTags.map((tag) => (
                <option key={tag} value={tag}>
                  {tag}
                </option>
              ))}
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as "recent" | "name" | "tenants")}
              aria-label="Sort Templates"
              className="px-3 py-2 bg-surface-container hover:bg-surface-container-high rounded-lg text-xs font-semibold text-on-surface focus:outline-none cursor-pointer"
            >
              <option value="recent">Sort: Recently Applied</option>
              <option value="name">Sort: Name (A-Z)</option>
              <option value="tenants">Sort: Most Tenants</option>
            </select>

            <button
              type="button"
              onClick={clearFilters}
              className="px-2.5 py-2 text-xs text-muted-foreground hover:text-error hover:bg-error-container/40 rounded-lg transition-colors font-medium flex items-center gap-1"
            >
              <PortalIcon name="filter_alt_off" className="text-[15px]" />
              <span>Clear Filters</span>
            </button>
          </div>

          <div className="flex items-center gap-1 p-1 bg-surface-container rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              title="Grid View"
              className={`p-1.5 rounded-md transition-all ${
                viewMode === "grid"
                  ? "bg-surface-container-lowest text-primary shadow-sm"
                  : "text-muted-foreground hover:text-on-surface hover:bg-surface-container-high"
              }`}
            >
              <PortalIcon name="grid_view" className="text-[16px]" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              title="List View"
              className={`p-1.5 rounded-md transition-all ${
                viewMode === "list"
                  ? "bg-surface-container-lowest text-primary shadow-sm"
                  : "text-muted-foreground hover:text-on-surface hover:bg-surface-container-high"
              }`}
            >
              <PortalIcon name="view_agenda" className="text-[16px]" />
            </button>
          </div>
        </div>

        {filteredTemplates.length === 0 ? (
          <div className="rounded-xl bg-surface-container-low p-10 text-center space-y-3">
            <PortalIcon name="layers_clear" className="text-[36px] text-muted-foreground mx-auto" />
            <h3 className="font-headline font-bold text-base text-on-surface">No templates match your filters</h3>
            <p className="text-xs text-muted-foreground">
              Try switching template scope tabs or resetting category and tag filters.
            </p>
            <button
              type="button"
              onClick={clearFilters}
              className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div
            className={
              viewMode === "grid"
                ? "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
                : "flex flex-col gap-4"
            }
          >
            {filteredTemplates.map((tpl) => {
              const isApplied = tpl.id === activeTemplateId;
              return (
                <div
                  key={tpl.id}
                  className={`rounded-xl bg-surface-container-low p-5 shadow-[0_4px_20px_rgba(46,50,48,0.04)] hover:shadow-[0_8px_30px_rgba(46,50,48,0.08)] transition-all flex ${
                    viewMode === "grid" ? "flex-col justify-between" : "flex-col md:flex-row md:items-center justify-between gap-4"
                  } group relative`}
                >
                  <div className={viewMode === "grid" ? "space-y-4" : "flex-1 space-y-2"}>
                    {viewMode === "grid" && (
                      <div className="w-full h-36 rounded-lg bg-surface-container p-2.5 flex flex-col justify-between relative overflow-hidden group-hover:bg-surface-container-high transition-colors">
                        <div className="flex items-center justify-between pb-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`w-2 h-2 rounded-full ${
                                tpl.telemetryAccent === "error"
                                  ? "bg-error"
                                  : tpl.telemetryAccent === "tertiary"
                                  ? "bg-tertiary"
                                  : "bg-primary"
                              }`}
                            />
                            <span className="text-[10px] font-mono font-bold text-on-surface">{tpl.codeLabel}</span>
                          </div>
                          <span className="text-[9px] font-mono font-semibold text-muted-foreground">{tpl.telemetryTag}</span>
                        </div>
                        <div className="grid grid-cols-3 gap-1.5 flex-1 items-stretch">
                          <div className="col-span-2 bg-surface-container-lowest rounded-md p-2 flex flex-col justify-between">
                            <span className="text-[9px] text-muted-foreground font-mono">{tpl.widgets[0]?.name ?? "Telemetry Stream"}</span>
                            <div className="flex items-end gap-1 h-8">
                              <span className="flex-1 bg-primary/25 h-3 rounded-t-sm" />
                              <span className="flex-1 bg-primary/45 h-5 rounded-t-sm" />
                              <span className="flex-1 bg-primary/70 h-7 rounded-t-sm" />
                              <span className="flex-1 bg-primary h-6 rounded-t-sm" />
                              <span className="flex-1 bg-primary/60 h-4 rounded-t-sm" />
                            </div>
                          </div>
                          <div className="col-span-1 bg-surface-container-lowest rounded-md p-2 flex flex-col justify-center items-center text-center">
                            <span className="text-[8px] text-muted-foreground uppercase">Tenants</span>
                            <span className="text-xs font-mono font-bold text-primary">{tpl.tenantsCount}</span>
                          </div>
                        </div>
                        <div className="mt-1.5 h-4 bg-surface-container-lowest/80 rounded flex items-center px-1.5 justify-between text-[8px] font-mono text-muted-foreground">
                          <span>{tpl.widgets.length} Active Modules</span>
                          <span className="text-primary font-semibold">{isApplied ? "ACTIVE WORKSPACE" : tpl.version}</span>
                        </div>
                      </div>
                    )}

                    <div className="space-y-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                            tpl.distribution === "Platform-Wide"
                              ? "bg-primary text-primary-foreground"
                              : tpl.distribution === "Tenant-Wide"
                              ? "bg-muted-foreground text-on-secondary"
                              : "bg-tertiary-container text-on-tertiary-container"
                          }`}
                        >
                          {tpl.distribution}
                        </span>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-surface-container text-on-surface-variant">
                          {tpl.category}
                        </span>
                        {isApplied && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-primary-fixed text-primary-foreground-fixed">
                            Active Layout
                          </span>
                        )}
                        <span className="text-[10px] font-mono text-muted-foreground ms-auto">{tpl.version}</span>
                      </div>
                      <h3 className="font-headline font-bold text-base text-on-surface leading-snug group-hover:text-primary transition-colors">
                        {tpl.title}
                      </h3>
                      <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2">{tpl.description}</p>
                    </div>

                    <div className="pt-1 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-full bg-primary/20 text-primary flex items-center justify-center font-bold text-[10px]">
                          {tpl.authorInitials}
                        </div>
                        <span className="text-[11px] font-medium text-on-surface">{tpl.author}</span>
                      </div>
                      <span className="text-[11px] text-muted-foreground">{tpl.appliedLabel}</span>
                    </div>

                    <div className="flex flex-wrap gap-1">
                      {tpl.tags.map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => setTagFilter(tagFilter === tag ? "All" : tag)}
                          className={`px-2 py-0.5 rounded text-[10px] font-medium transition-colors ${
                            tagFilter === tag
                              ? "bg-primary text-primary-foreground"
                              : "bg-surface-container text-muted-foreground hover:text-on-surface"
                          }`}
                        >
                          {tag}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div
                    className={
                      viewMode === "grid"
                        ? "mt-5 pt-4 flex items-center justify-between gap-2 bg-surface-container-high/30 -mx-5 -mb-5 px-5 py-3 rounded-b-xl relative"
                        : "flex items-center gap-2 shrink-0 relative"
                    }
                  >
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleApplyTemplate(tpl)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold shadow-sm transition-all flex items-center gap-1.5 ${
                          isApplied
                            ? "bg-primary-fixed text-primary-foreground-fixed"
                            : "bg-primary hover:bg-primary-container text-primary-foreground"
                        }`}
                      >
                        <PortalIcon name={isApplied ? "check_circle" : "send"} className="text-[15px]" />
                        <span>{isApplied ? "Active" : "Apply Template"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewTemplateId(tpl.id)}
                        className="px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold transition-all"
                      >
                        Preview
                      </button>
                    </div>

                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setMenuOpenId(menuOpenId === tpl.id ? null : tpl.id)}
                        title="More actions"
                        className="p-1.5 rounded-lg text-muted-foreground hover:text-on-surface hover:bg-surface-container transition-all"
                      >
                        <PortalIcon name="more_vert" className="text-[18px]" />
                      </button>
                      {menuOpenId === tpl.id && (
                        <div className="absolute end-0 bottom-full mb-1 w-44 rounded-xl bg-surface-container-lowest shadow-xl border border-border/20 py-1.5 z-30">
                          <button
                            type="button"
                            onClick={() => handleDuplicateTemplate(tpl)}
                            className="w-full px-3 py-2 text-start text-xs font-medium text-on-surface hover:bg-surface-container flex items-center gap-2"
                          >
                            <PortalIcon name="content_copy" className="text-[15px]" />
                            <span>Duplicate as Custom</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMenuOpenId(null);
                              handleExportTemplateJson(tpl);
                            }}
                            className="w-full px-3 py-2 text-start text-xs font-medium text-on-surface hover:bg-surface-container flex items-center gap-2"
                          >
                            <PortalIcon name="file_download" className="text-[15px]" />
                            <span>Export JSON</span>
                          </button>
                          {!tpl.isSystem && (
                            <button
                              type="button"
                              onClick={() => handleDeleteTemplate(tpl)}
                              className="w-full px-3 py-2 text-start text-xs font-medium text-error hover:bg-error-container/30 flex items-center gap-2"
                            >
                              <PortalIcon name="delete" className="text-[15px]" />
                              <span>Remove Template</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="mt-8 p-4 rounded-xl bg-surface-container-low shadow-[0_2px_12px_rgba(46,50,48,0.02)] flex flex-col sm:flex-row items-center justify-between gap-3 text-muted-foreground text-xs">
          <div className="flex items-center gap-2">
            <PortalIcon name="policy" className="text-[18px] text-primary" />
            <span className="font-medium">TerraDesk PFaaS Core v4.2.8 · Template Registry Enclave</span>
          </div>
          <div className="flex items-center gap-4 text-[11px] font-mono">
            <span>
              Cryptographic Checksum: <strong className="text-on-surface font-semibold">0x9f4a7c88b432...</strong>
            </span>
            <span className="hidden md:inline text-muted-foreground/40">|</span>
            <span className="hidden md:inline text-primary font-semibold">SEC Rule 17a-4 / FINRA 4511 WORM Audited</span>
          </div>
        </div>
      </div>

      {/* Save Current Layout as Template Drawer */}
      {so0 && (
        <>
          <div
            onClick={() => setSo0(false)}
            className="fixed inset-0 bg-stone-900/60 backdrop-blur-sm z-50 transition-opacity duration-300"
          />
          <aside className="fixed top-0 end-0 h-full w-full max-w-[560px] bg-surface-container-lowest shadow-[0_10px_40px_rgba(46,50,48,0.25)] z-50 flex flex-col justify-between overflow-hidden">
            <div className="px-8 pt-7 pb-5 bg-surface-container-low shrink-0 relative">
              <div className="flex items-center justify-between gap-4">
                <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-primary-fixed/60 text-primary-foreground-fixed-variant text-[10px] font-bold uppercase tracking-widest">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary" />
                  TEMPLATE BUILDER · WORKSPACE ENGINE
                </div>
                <button
                  type="button"
                  onClick={() => setSo0(false)}
                  title="Close Panel"
                  className="w-8 h-8 rounded-full bg-surface-container hover:bg-surface-container-high text-on-surface-variant flex items-center justify-center transition-colors"
                >
                  <PortalIcon name="close" className="text-[18px]" />
                </button>
              </div>
              <h2 className="font-headline font-bold text-2xl text-on-surface mt-3 tracking-tight">
                Save Current Layout as Template
              </h2>
              <p className="text-xs text-muted-foreground leading-relaxed mt-1.5 font-normal">
                Capture your current 6-widget grid configuration, time horizons, and metric bindings into a reusable
                institutional template.
              </p>
            </div>

            <div className="flex-1 overflow-y-auto px-8 py-6 space-y-7 bg-surface-container-lowest">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-lg bg-surface-container flex items-center justify-center text-primary font-bold text-xs">
                      1
                    </span>
                    <span className="font-headline font-bold text-sm text-on-surface">Template Identity &amp; Metadata</span>
                  </div>
                  <span className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">Required Fields</span>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-on-surface uppercase tracking-wide">Template Name</label>
                  <div className="relative">
                    <input
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      className="w-full px-4 py-2.5 bg-surface-container-low text-on-surface text-xs font-semibold rounded-xl focus:bg-surface-container-lowest focus:ring-2 focus:ring-primary focus:outline-none transition-all"
                      type="text"
                    />
                    {formName.trim().length > 0 && (
                      <PortalIcon
                        name="check_circle"
                        className="absolute end-3.5 top-1/2 -translate-y-1/2 text-primary text-[18px]"
                      />
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between items-center">
                    <label className="block text-xs font-bold text-on-surface uppercase tracking-wide">
                      Description &amp; Operational Objective
                    </label>
                    <span className="text-[11px] text-muted-foreground font-mono">{formDesc.length} / 280</span>
                  </div>
                  <textarea
                    value={formDesc}
                    onChange={(e) => setFormDesc(e.target.value.slice(0, 280))}
                    className="w-full px-4 py-2.5 bg-surface-container-low text-on-surface text-xs leading-relaxed rounded-xl focus:bg-surface-container-lowest focus:ring-2 focus:ring-primary focus:outline-none transition-all resize-none font-normal"
                    rows={3}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-on-surface uppercase tracking-wide">
                    Primary Category
                  </label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full px-4 py-2.5 bg-surface-container-low text-on-surface text-xs font-medium rounded-xl focus:ring-2 focus:ring-primary focus:outline-none cursor-pointer"
                  >
                    <option value="Risk & Surveillance">Risk &amp; Surveillance (High Priority Alerts)</option>
                    <option value="Operations">Platform &amp; Infrastructure Operations</option>
                    <option value="Trading">Trading &amp; STP Execution Conduits</option>
                    <option value="Executive">Executive Governance &amp; P&amp;L</option>
                    <option value="Compliance">Institutional Audit &amp; Compliance</option>
                  </select>
                </div>

                <div className="space-y-2 pt-1">
                  <label className="block text-xs font-bold text-on-surface uppercase tracking-wide">
                    Distribution Scope &amp; Access Controls
                  </label>
                  <div className="space-y-2">
                    {(
                      [
                        {
                          value: "Private (Only Me)" as const,
                          title: "Private (Only Me)",
                          badge: "Operator Tier",
                          desc: "Visible exclusively to your authenticated operator seat (Marcus Vance).",
                        },
                        {
                          value: "Tenant-Wide" as const,
                          title: "Tenant-Wide (Alpha Capital Media)",
                          badge: "Recommended",
                          desc: "Dispatched to all 142 licensed operators and risk officers across this tenant.",
                        },
                        {
                          value: "Platform-Wide" as const,
                          title: "Platform-Wide (Global Registry)",
                          badge: "Super-Admin",
                          desc: "Broadcast to catalog across all 8 institutional tenants and future nodes.",
                        },
                      ] as const
                    ).map((opt) => {
                      const selected = formScope === opt.value;
                      return (
                        <label
                          key={opt.value}
                          className={`flex items-start gap-3 p-3 rounded-xl cursor-pointer transition-all ${
                            selected
                              ? "bg-primary-fixed/30 ring-1 ring-primary"
                              : "bg-surface-container-low hover:bg-surface-container"
                          }`}
                        >
                          <input
                            type="radio"
                            name="scope"
                            checked={selected}
                            onChange={() => setFormScope(opt.value)}
                            className="mt-0.5 accent-primary h-4 w-4"
                          />
                          <div className="flex-1">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-on-surface">{opt.title}</span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  selected
                                    ? "bg-primary text-primary-foreground"
                                    : "bg-surface-container text-muted-foreground font-mono"
                                }`}
                              >
                                {selected ? "Active Selection" : opt.badge}
                              </span>
                            </div>
                            <p className="text-[11px] text-muted-foreground mt-0.5">{opt.desc}</p>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5 pt-1">
                  <label className="block text-xs font-bold text-on-surface uppercase tracking-wide">
                    Descriptor Tags
                  </label>
                  <div className="flex flex-wrap items-center gap-2 p-2 rounded-xl bg-surface-container-low">
                    {formTags.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface text-on-surface text-xs font-medium"
                      >
                        {tag}
                        <button
                          type="button"
                          onClick={() => setFormTags((prev) => prev.filter((item) => item !== tag))}
                          className="hover:text-error text-muted-foreground transition-colors text-xs leading-none"
                        >
                          ✕
                        </button>
                      </span>
                    ))}
                    {showTagInput ? (
                      <div className="inline-flex items-center gap-1">
                        <input
                          value={newTagInput}
                          onChange={(e) => setNewTagInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleAddTag();
                            }
                          }}
                          placeholder="#Tag"
                          className="w-24 px-2 py-1 rounded bg-surface-container-lowest text-xs text-on-surface focus:outline-none focus:ring-1 focus:ring-primary"
                        />
                        <button
                          type="button"
                          onClick={handleAddTag}
                          className="px-2 py-1 rounded bg-primary text-primary-foreground text-[11px] font-bold"
                        >
                          Add
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setShowTagInput(true)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-container text-primary hover:bg-surface text-xs font-bold transition-all"
                      >
                        <PortalIcon name="add" className="text-[14px]" />
                        <span>Add Tag</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-3.5 pt-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-lg bg-surface-container flex items-center justify-center text-primary font-bold text-xs">
                      2
                    </span>
                    <span className="font-headline font-bold text-sm text-on-surface">
                      Snapshot of Included Widgets (6 Active)
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-primary font-semibold">Grid 3x2 Locked</span>
                </div>
                <div className="bg-surface-container-low p-3.5 rounded-2xl space-y-2">
                  {INITIAL_TEMPLATES[0].widgets.map((w) => (
                    <div
                      key={w.name}
                      className="flex items-center justify-between p-2.5 rounded-xl bg-surface-container-lowest"
                    >
                      <div>
                        <div className="text-xs font-bold text-on-surface">{w.name}</div>
                        <div className="text-[10px] text-muted-foreground font-mono">{w.meta}</div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          w.mandatory ? "bg-error-container text-destructive-foreground-container" : "bg-surface-container text-muted-foreground"
                        }`}
                      >
                        {w.slot}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-4 pt-2">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-lg bg-surface-container flex items-center justify-center text-primary font-bold text-xs">
                    3
                  </span>
                  <span className="font-headline font-bold text-sm text-on-surface">
                    Default Options &amp; Enforcement
                  </span>
                </div>
                <div className="space-y-3 bg-surface-container-low p-4 rounded-2xl">
                  {[
                    {
                      label: "Lock mandatory widgets for non-admin operators",
                      desc: "Prevents critical triage and margin listeners from being deleted or resized.",
                      value: lockMandatory,
                      toggle: () => setLockMandatory((v) => !v),
                    },
                    {
                      label: "Auto-sync future updates to assigned operator roles",
                      desc: "Subscribers automatically inherit topology enhancements and new telemetry widgets.",
                      value: autoSync,
                      toggle: () => setAutoSync((v) => !v),
                    },
                    {
                      label: "Include active filter presets and time window (30d default)",
                      desc: "Binds active broker venue filters and millisecond tick aggregation rules.",
                      value: includeFilters,
                      toggle: () => setIncludeFilters((v) => !v),
                    },
                  ].map((item) => (
                    <div key={item.label} className="flex items-center justify-between gap-4">
                      <div>
                        <div className="text-xs font-bold text-on-surface">{item.label}</div>
                        <div className="text-[11px] text-muted-foreground">{item.desc}</div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={item.value}
                        onClick={item.toggle}
                        className={`w-11 h-6 rounded-full relative p-0.5 cursor-pointer flex items-center transition-colors shrink-0 ${
                          item.value ? "bg-primary" : "bg-surface-container-highest"
                        }`}
                      >
                        <span
                          className={`w-5 h-5 rounded-full bg-white shadow-sm transform transition-transform ${
                            item.value ? "translate-x-5" : "translate-x-0"
                          }`}
                        />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-surface-container-low flex items-start gap-3">
                <PortalIcon name="encrypted" className="text-primary text-[20px] shrink-0 mt-0.5" />
                <div className="text-[11px] text-muted-foreground leading-relaxed">
                  Saved templates are cryptographically signed with your operator key (
                  <span className="font-mono text-on-surface font-semibold">Vance_M#0x8F9A</span>) and replicated with
                  zero-loss consensus to LD4, NY4, and TY3 cluster nodes.
                </div>
              </div>
            </div>

            <div className="p-6 bg-surface-container-low shrink-0">
              <div className="flex items-center justify-between gap-4">
                <button
                  type="button"
                  onClick={() => {
                    setFormName(DEFAULT_NAME);
                    setFormDesc(DEFAULT_DESC);
                    setFormTags(DEFAULT_TAGS);
                    setLockMandatory(true);
                    setAutoSync(true);
                    setIncludeFilters(true);
                  }}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold text-muted-foreground hover:text-on-surface hover:bg-surface-container transition-colors"
                >
                  Discard &amp; Reset
                </button>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setSo0(false)}
                    className="px-4 py-2.5 rounded-xl text-xs font-semibold text-muted-foreground hover:text-on-surface transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveNewTemplate}
                    className="bg-primary hover:bg-[#3d6849] text-primary-foreground text-xs font-bold px-6 py-2.5 rounded-xl shadow-sm flex items-center gap-2 transition-all"
                  >
                    <span>Save &amp; Publish Template</span>
                    <PortalIcon name="check" className="text-[16px]" />
                  </button>
                </div>
              </div>
            </div>
          </aside>
        </>
      )}

      {/* Template Preview Modal */}
      {previewTemplate && (
        <div
          onClick={() => setPreviewTemplateId(null)}
          className="fixed inset-0 z-50 bg-inverse-surface/65 backdrop-blur-md flex items-center justify-center p-4 md:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-5xl w-full bg-surface-container-lowest rounded-2xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden"
          >
            <div className="px-7 py-5 bg-surface-container-low flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider bg-secondary-container text-on-secondary-container">
                    <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
                    TEMPLATE INSPECTION · {previewTemplate.version} · {previewTemplate.distribution.toUpperCase()}
                  </span>
                  <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-primary-fixed/60 text-primary-foreground-fixed-variant flex items-center gap-1">
                    <PortalIcon name="verified" className="text-[13px]" />
                    Applied across {previewTemplate.tenantsCount} Institutional Tenants
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleExportTemplateJson(previewTemplate)}
                    className="px-3.5 py-1.5 rounded-xl bg-surface-container text-on-surface text-xs font-semibold hover:bg-surface-container-high transition-colors flex items-center gap-1.5"
                  >
                    <PortalIcon name="file_download" className="text-[16px] text-muted-foreground" />
                    <span>Export JSON</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewTemplateId(null)}
                    title="Close Inspection View"
                    className="w-8 h-8 rounded-xl bg-surface-container text-muted-foreground hover:text-on-surface hover:bg-surface-container-high flex items-center justify-center transition-colors"
                  >
                    <PortalIcon name="close" className="text-[18px]" />
                  </button>
                </div>
              </div>
              <div>
                <h2 className="text-xl md:text-2xl font-headline font-bold text-on-surface tracking-tight">
                  {previewTemplate.title}
                </h2>
                <p className="text-xs text-muted-foreground mt-1 max-w-3xl leading-relaxed">{previewTemplate.description}</p>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto flex flex-col lg:flex-row">
              <div className="lg:w-[64%] p-6 bg-surface-container-lowest flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-mono font-semibold text-on-surface">
                    <PortalIcon name="sensors" className="text-primary text-[17px]" />
                    <span>{previewTemplate.codeLabel}</span>
                    <span className="text-muted-foreground">{"//"}</span>
                    <span className="text-primary font-bold">{previewTemplate.telemetryTag}</span>
                  </div>
                  <div className="flex items-center bg-surface-container-low p-1 rounded-xl gap-1">
                    <button
                      type="button"
                      onClick={() => setPreviewDensity("fit")}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                        previewDensity === "fit"
                          ? "bg-surface-container-lowest text-on-surface shadow-sm"
                          : "text-muted-foreground hover:text-on-surface"
                      }`}
                    >
                      100% Fit
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewDensity("tablet")}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                        previewDensity === "tablet"
                          ? "bg-surface-container-lowest text-on-surface shadow-sm"
                          : "text-muted-foreground hover:text-on-surface"
                      }`}
                    >
                      Tablet Density
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewDensity("dark")}
                      className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors flex items-center gap-1 ${
                        previewDensity === "dark" ? "bg-stone-900 text-white shadow-sm" : "text-muted-foreground hover:text-on-surface"
                      }`}
                    >
                      <PortalIcon name="dark_mode" className="text-[13px]" />
                      <span>Dark</span>
                    </button>
                  </div>
                </div>

                <div
                  className={`p-4 rounded-2xl flex flex-col gap-3.5 transition-all mx-auto ${
                    previewDensity === "tablet" ? "max-w-md w-full" : "w-full"
                  } ${previewDensity === "dark" ? "bg-stone-900 text-stone-100" : "bg-surface-container-low"}`}
                >
                  <div className="bg-surface-container-lowest p-4 rounded-xl shadow-sm flex flex-col gap-3 text-on-surface">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-headline font-bold">
                        Live Drawdown Velocity &amp; Tick Acceleration
                      </span>
                      <span className="text-[10px] font-mono text-error font-semibold bg-error-container/60 px-1.5 py-0.5 rounded">
                        -2.8% Breach Alert
                      </span>
                    </div>
                    <svg className="w-full h-24 overflow-visible" preserveAspectRatio="none" viewBox="0 0 520 110">
                      <line stroke="#e4e0d8" strokeDasharray="3 3" strokeWidth={1} x1={0} x2={520} y1={25} y2={25} />
                      <line stroke="#e4e0d8" strokeDasharray="3 3" strokeWidth={1} x1={0} x2={520} y1={65} y2={65} />
                      <path
                        d="M0,95 Q40,82 70,88 T170,75 T260,82 T360,52 T460,85 T520,72"
                        fill="none"
                        stroke="#4a7c59"
                        strokeLinecap="round"
                        strokeWidth={2.5}
                      />
                      <path
                        d="M260,82 Q290,30 330,45 T410,24 T470,90 T520,84"
                        fill="none"
                        stroke="#b83230"
                        strokeLinecap="round"
                        strokeWidth={2}
                      />
                    </svg>
                  </div>

                  <div className="bg-surface-container-lowest p-3.5 rounded-xl shadow-sm flex flex-col gap-2 text-on-surface">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <PortalIcon name="security" className="text-tertiary text-[16px]" />
                        <span className="text-xs font-headline font-bold">
                          Live Quarantined Accounts ({quarantinedAccounts.length} Flagged)
                        </span>
                      </div>
                      <span className="text-[10px] font-mono text-muted-foreground">Auto-Mitigation: Armed</span>
                    </div>
                    <div className="space-y-1.5 pt-1">
                      {quarantinedAccounts.map((acc) => (
                        <div
                          key={acc.id}
                          className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-surface-container text-xs"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-on-surface">{acc.id}</span>
                            <span className="text-muted-foreground">· {acc.firm} ·</span>
                            <span className="text-error font-medium">{acc.reason}</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                                acc.status === "Released"
                                  ? "bg-primary-fixed text-primary-foreground-fixed"
                                  : "bg-error-container text-destructive-foreground-container"
                              }`}
                            >
                              {acc.status}
                            </span>
                            {acc.id === "#TR-89211" ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setQuarantinedAccounts((prev) =>
                                    prev.map((q) =>
                                      q.id === acc.id
                                        ? { ...q, status: q.status === "Released" ? "Soft Closed" : "Released" }
                                        : q
                                    )
                                  );
                                  toast({
                                    title: acc.status === "Released" ? "Account Re-Quarantined" : "Quarantine Released",
                                    description: `${acc.id} risk state updated in preview simulation.`,
                                  });
                                }}
                                className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-surface-container-highest text-on-surface hover:bg-surface-dim transition-colors"
                              >
                                {acc.status === "Released" ? "Re-Lock" : "Release"}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setPreviewTemplateId(null);
                                  navigate("risk");
                                }}
                                className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-surface-container-highest text-on-surface hover:bg-surface-dim transition-colors"
                              >
                                Inspect
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="lg:w-[36%] p-6 bg-surface-container flex flex-col gap-5 overflow-y-auto">
                <div className="flex flex-col gap-2 pb-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Blueprint Provenance</span>
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-primary text-primary-foreground flex items-center justify-center font-bold text-sm">
                      {previewTemplate.authorInitials}
                    </div>
                    <div className="flex flex-col">
                      <span className="text-xs font-bold text-on-surface">{previewTemplate.author}</span>
                      <span className="text-[11px] text-muted-foreground">{previewTemplate.authorRole}</span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-mono text-muted-foreground pt-1">
                    <span>{previewTemplate.appliedLabel}</span>
                    <span>SHA-256: 0x9f4a...e12</span>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-surface-container-lowest shadow-sm flex flex-col gap-2">
                  <span className="text-xs font-bold text-on-surface font-headline">Included Widgets</span>
                  <div className="space-y-1.5">
                    {previewTemplate.widgets.map((w) => (
                      <div key={w.name} className="flex items-center justify-between text-xs">
                        <span className="font-medium text-on-surface">{w.name}</span>
                        <span className="font-mono text-[10px] text-primary font-bold">{w.slot}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-surface-container-low text-xs text-muted-foreground leading-relaxed flex items-start gap-2">
                  <PortalIcon name="history_edu" className="text-muted-foreground text-[16px] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-on-surface">{previewTemplate.version} Changelog:</strong>{" "}
                    {previewTemplate.changelog}
                  </span>
                </div>
              </div>
            </div>

            <div className="px-7 py-4 bg-surface-container-low flex flex-col md:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-2.5 text-xs text-muted-foreground max-w-md">
                <PortalIcon name="info" className="text-tertiary text-[18px] shrink-0" />
                <span>
                  Applying this template updates your active operations desk while preserving layout history snapshots.
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3 w-full md:w-auto justify-end">
                <button
                  type="button"
                  onClick={() => setPreviewTemplateId(null)}
                  className="px-4 py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => handleDuplicateTemplate(previewTemplate)}
                  className="px-4 py-2.5 rounded-xl bg-secondary-container hover:bg-secondary-fixed-dim text-xs font-semibold text-on-secondary-container transition-colors flex items-center gap-1.5"
                >
                  <PortalIcon name="content_copy" className="text-[15px]" />
                  <span>Duplicate as Custom</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleApplyTemplate(previewTemplate);
                    setPreviewTemplateId(null);
                  }}
                  className="px-6 py-2.5 rounded-xl bg-primary text-primary-foreground hover:bg-[#3d6849] text-xs font-bold shadow-md transition-all flex items-center gap-2"
                >
                  <span>Apply Template to My Workspace</span>
                  <PortalIcon name="arrow_forward" className="text-[16px]" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Import Template JSON Modal */}
      {importOpen && (
        <div
          onClick={() => setImportOpen(false)}
          className="fixed inset-0 z-50 bg-inverse-surface/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl bg-surface-container-lowest shadow-2xl overflow-hidden"
          >
            <div className="px-6 py-4 bg-surface-container-low flex items-center justify-between">
              <h2 className="font-headline font-bold text-lg text-on-surface">Import Dashboard Template JSON</h2>
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="w-8 h-8 rounded-full bg-surface-container hover:bg-surface-container-high flex items-center justify-center text-on-surface-variant"
              >
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>
            <div className="p-6 space-y-3">
              <p className="text-xs text-muted-foreground">
                Paste a valid TerraDesk PFaaS dashboard blueprint specification JSON payload below.
              </p>
              <textarea
                value={importJsonText}
                onChange={(e) => setImportJsonText(e.target.value)}
                rows={8}
                className="w-full p-3 rounded-xl bg-surface-container-low text-xs font-mono text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
            <div className="px-6 py-4 bg-surface-container-low flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-muted-foreground hover:bg-surface-container"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleImportSubmit}
                className="px-5 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:bg-primary-container"
              >
                Validate &amp; Import
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
