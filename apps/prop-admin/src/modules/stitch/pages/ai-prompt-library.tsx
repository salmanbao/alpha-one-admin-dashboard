"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";

type PromptStatus = "Published" | "Draft" | "Awaiting Sign-off" | "Archived";

interface PromptTemplate {
  id: string;
  title: string;
  slug: string;
  version: string;
  complianceTag?: string;
  category: string;
  tags: string[];
  model: string;
  modelBadge: string;
  modelDotClass: string;
  runs30d: number;
  runSharePct: number;
  status: PromptStatus;
  systemPrompt: string;
  userPrompt: string;
  updatedAt: string;
}

const TENANTS = [
  "Alpha Capital Media (#TNT-104)",
  "Apex Funding Global (#TNT-108)",
  "Nordic Prop Desk (#TNT-112)",
];

const MERGE_FIELDS = [
  "{{trade_id}}",
  "{{account_id}}",
  "{{symbol}}",
  "{{execution_timestamp}}",
  "{{fill_price}}",
  "{{bbo_price}}",
  "{{fill_latency_ms}}",
  "{{trader_country}}",
  "{{payout_amount_usd}}",
];

const INITIAL_PROMPTS: PromptTemplate[] = [
  {
    id: "#PRM-8041",
    title: "Latency Arbitrage Micro-Spike Screener",
    slug: "latency-arb-micro-spike",
    version: "v2.4",
    complianceTag: "SEC 17a-4",
    category: "Risk & Surveillance",
    tags: ["#hft", "#bridge", "#ld4", "#arbitrage"],
    model: "Claude 3.5 Sonnet (Bedrock)",
    modelBadge: "Claude 3.5 Sonnet",
    modelDotClass: "bg-primary",
    runs30d: 14210,
    runSharePct: 92,
    status: "Published",
    systemPrompt:
      "You are the TerraDesk Principal Surveillance Copilot. Analyze cross-venue trade execution micro-deltas between broker bridge nodes and identify toxic latency arbitrage or quote stuffing. Always output structured reasoning, confidence scores (0-100%), and reference SEC Rule 17a-4.",
    userPrompt:
      "Analyze trade {{trade_id}} executed on account {{account_id}} for symbol {{symbol}} at timestamp {{execution_timestamp}}. Compare fill price {{fill_price}} against the LMAX LD4 orderbook BBO at T-0ms ({{bbo_price}}). Evaluate whether the {{fill_latency_ms}}ms delta constitutes deliberate bridge latency sniping.",
    updatedAt: "14 mins ago",
  },
  {
    id: "#PRM-7912",
    title: "Two-Person Payout Discrepancy Auditor",
    slug: "two-person-payout-auditor",
    version: "v1.8",
    complianceTag: "SOX 404",
    category: "Payouts & Settlement",
    tags: ["#sox404", "#settlement", "#fast-payout"],
    model: "Terra-LLM 70B Quantized",
    modelBadge: "Terra-LLM 70B",
    modelDotClass: "bg-tertiary",
    runs30d: 8450,
    runSharePct: 58,
    status: "Published",
    systemPrompt:
      "You are the Treasury Dual-Control Auditor. Reconcile requested profit split disbursements against realized closed-position PnL, consistency limits, and high-watermark thresholds under SOX 404.",
    userPrompt:
      "Review payout request on account {{account_id}} for {{payout_amount_usd}}. Cross-check closed ticket sequence ending at {{execution_timestamp}} and flag any consistency variance exceeding 30%.",
    updatedAt: "2h ago",
  },
  {
    id: "#PRM-7804",
    title: "KYC Sanctions & PEP Entity Disambiguation",
    slug: "kyc-sanctions-pep-disambiguation",
    version: "v3.1",
    complianceTag: "OFAC Tier-1",
    category: "KYC & Compliance",
    tags: ["#ofac", "#finma", "#pep"],
    model: "GPT-4o mini (Fallback)",
    modelBadge: "GPT-4o mini",
    modelDotClass: "bg-muted-foreground",
    runs30d: 5120,
    runSharePct: 38,
    status: "Published",
    systemPrompt:
      "Disambiguate fuzzy watchlist matches against OFAC, EU Consolidated List, and UK HMT registries using DOB, national ID metadata, and jurisdiction context.",
    userPrompt:
      "Evaluate applicant on account {{account_id}} residing in {{trader_country}} flagged at {{execution_timestamp}}. Output disposition probability and audit evidence summary.",
    updatedAt: "1d ago",
  },
  {
    id: "#PRM-7650",
    title: "Weekend Gap Risk Exposure Briefing",
    slug: "weekend-gap-risk-briefing",
    version: "v1.2",
    category: "Risk & Surveillance",
    tags: ["#gap-risk", "#crypto", "#drawdown"],
    model: "Claude 3.5 Sonnet (Bedrock)",
    modelBadge: "Claude 3.5 Sonnet",
    modelDotClass: "bg-primary",
    runs30d: 3420,
    runSharePct: 25,
    status: "Published",
    systemPrompt:
      "Summarize unhedged weekend carry exposure across prop accounts holding FX and crypto positions into Friday NY close.",
    userPrompt:
      "Calculate gap drawdown sensitivity for {{account_id}} on {{symbol}} using fill {{fill_price}} vs settlement mark {{bbo_price}}.",
    updatedAt: "2d ago",
  },
  {
    id: "#PRM-7491",
    title: "Trader Breached Account Exit Notification",
    slug: "trader-breached-exit-notice",
    version: "v2.0",
    category: "Operations & Desk",
    tags: ["#support", "#canned", "#drawdown"],
    model: "Terra-LLM 70B Quantized",
    modelBadge: "Terra-LLM 70B",
    modelDotClass: "bg-tertiary",
    runs30d: 2890,
    runSharePct: 20,
    status: "Published",
    systemPrompt:
      "Draft an empathetic, factual, timestamped breach explanation citing exact equity watermarks and triggering ticket numbers.",
    userPrompt:
      "Explain drawdown breach on {{account_id}} triggered by {{trade_id}} on {{symbol}} at {{execution_timestamp}} (fill {{fill_price}}).",
    updatedAt: "3d ago",
  },
  {
    id: "#PRM-7320",
    title: "Cross-Broker Execution Slippage Synthesizer",
    slug: "cross-broker-slippage-synth",
    version: "v0.9-draft",
    category: "Trading & Bridge",
    tags: ["#fix44", "#slippage"],
    model: "Llama 3.1 8B",
    modelBadge: "Llama 3.1 8B",
    modelDotClass: "bg-muted-foreground",
    runs30d: 120,
    runSharePct: 5,
    status: "Draft",
    systemPrompt:
      "Aggregate FIX 4.4 ExecutionReport tags to identify liquidity provider asymmetric slippage bursts during tier-1 macro releases.",
    userPrompt:
      "Inspect {{trade_id}} on {{symbol}} with fill {{fill_price}}, LMAX BBO {{bbo_price}}, and {{fill_latency_ms}}ms propagation delay.",
    updatedAt: "4h ago",
  },
  {
    id: "#PRM-7188",
    title: "Cohort Lifetime Value Forecast Explainer",
    slug: "cohort-ltv-forecast-explainer",
    version: "v1.4",
    category: "Analytics & BI",
    tags: ["#cohort", "#retention"],
    model: "Claude 3.5 Sonnet (Bedrock)",
    modelBadge: "Claude 3.5 Sonnet",
    modelDotClass: "bg-primary",
    runs30d: 940,
    runSharePct: 12,
    status: "Awaiting Sign-off",
    systemPrompt:
      "Produce executive variance commentary explaining evaluation pass-rate shifts and repurchase propensity across acquisition cohorts.",
    userPrompt:
      "Summarize cohort metrics anchored at {{execution_timestamp}} for country segment {{trader_country}} and payout outflow {{payout_amount_usd}}.",
    updatedAt: "6h ago",
  },
];

const SANDBOX_PRESETS: Record<
  string,
  { label: string; input: Record<string, string | number>; output: Record<string, string | number>; latency: string; tokens: string; cost: string }
> = {
  news_arb: {
    label: "News Arbitrage Spike",
    input: {
      account_id: "MT5-882049",
      trader_name: "Elena Althaus",
      symbol: "EURUSD",
      execution_timestamp: "2025-05-18T14:22:09.184Z",
      broker_fill_price: 1.0842,
      lmax_feed_price: 1.08412,
      delta_micros: 182,
      slippage_pips: 0.8,
      order_side: "BUY",
      volume_lots: 25.0,
    },
    output: {
      verdict: "FLAGGED_HIGH_CONFIDENCE",
      threat_level: "Tier-1 Micro-Latency Arbitrage",
      confidence_score: 0.984,
      reasoning:
        "Detected 182µs arrival delta preceding LMAX price update with 0.8 pip favorable slippage on 25.0 lots EURUSD.",
      recommended_action: "ENFORCE_MANUAL_REVIEW",
      temporary_cooldown_seconds: 300,
    },
    latency: "142ms TTFT",
    tokens: "312 In / 84 Out",
    cost: "$0.00118",
  },
  weekend_gap: {
    label: "Weekend Gap Carry",
    input: {
      account_id: "MT5-774102",
      trader_name: "Mateusz Kowalski",
      symbol: "XAUUSD",
      execution_timestamp: "2025-05-16T20:58:44.012Z",
      broker_fill_price: 2394.5,
      lmax_feed_price: 2394.2,
      delta_micros: 4100,
      slippage_pips: 3.0,
      order_side: "SELL",
      volume_lots: 12.0,
    },
    output: {
      verdict: "ADVISORY_MARGIN_HOLD",
      threat_level: "Pre-Close Unhedged Exposure",
      confidence_score: 0.912,
      reasoning:
        "High notional exposure opened 76 seconds prior to Friday market close; weekend gap exceeds 5% daily buffer.",
      recommended_action: "SEND_MARGIN_WARNING",
      temporary_cooldown_seconds: 900,
    },
    latency: "118ms TTFT",
    tokens: "288 In / 76 Out",
    cost: "$0.00104",
  },
  clean_pass: {
    label: "Clean Institutional Fill",
    input: {
      account_id: "MT5-609114",
      trader_name: "Nadia Al-Mansoor",
      symbol: "GBPUSD",
      execution_timestamp: "2025-05-18T09:14:11.500Z",
      broker_fill_price: 1.26845,
      lmax_feed_price: 1.26844,
      delta_micros: 19400,
      slippage_pips: 0.1,
      order_side: "BUY",
      volume_lots: 4.5,
    },
    output: {
      verdict: "CLEARED_NOMINAL",
      threat_level: "Zero Toxicity Detected",
      confidence_score: 0.996,
      reasoning:
        "Execution latency and spread alignment conform to standard LD4 liquidity curves with zero arbitrage signatures.",
      recommended_action: "AUTO_APPROVE",
      temporary_cooldown_seconds: 0,
    },
    latency: "96ms TTFT",
    tokens: "264 In / 62 Out",
    cost: "$0.00089",
  },
};

function extractVariables(template: string): string[] {
  const matches = template.match(/\{\{[a-zA-Z0-9_]+\}\}/g) ?? [];
  return Array.from(new Set(matches));
}

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 32) || "custom-prompt"
  );
}

export function AiPromptLibraryStitchPage() {
  const [prompts, setPrompts] = React.useState<PromptTemplate[]>(INITIAL_PROMPTS);
  const [selectedTenant, setSelectedTenant] = React.useState(TENANTS[0]);
  const [tenantMenuOpen, setTenantMenuOpen] = React.useState(false);

  const [search, setSearch] = React.useState("");
  const [categoryFilter, setCategoryFilter] = React.useState("All");
  const [statusFilter, setStatusFilter] = React.useState("All");
  const [modelFilter, setModelFilter] = React.useState("All");
  const [activeTags, setActiveTags] = React.useState<string[]>([]);
  const [addingTagFilter, setAddingTagFilter] = React.useState(false);
  const [newTagFilterInput, setNewTagFilterInput] = React.useState("");
  const [sortAsc, setSortAsc] = React.useState(false);
  const [page, setPage] = React.useState(1);

  const [selectedId, setSelectedId] = React.useState<string>(INITIAL_PROMPTS[0].id);
  const [editorOpen, setEditorOpen] = React.useState(true);
  const [isNewMode, setIsNewMode] = React.useState(false);

  // Controlled editor fields
  const [draftTitle, setDraftTitle] = React.useState(INITIAL_PROMPTS[0].title);
  const [draftCategory, setDraftCategory] = React.useState(INITIAL_PROMPTS[0].category);
  const [draftStatus, setDraftStatus] = React.useState<PromptStatus>(INITIAL_PROMPTS[0].status);
  const [draftModel, setDraftModel] = React.useState(INITIAL_PROMPTS[0].model);
  const [draftTags, setDraftTags] = React.useState<string[]>(INITIAL_PROMPTS[0].tags);
  const [tagDraftInput, setTagDraftInput] = React.useState("");
  const [draftSystem, setDraftSystem] = React.useState(INITIAL_PROMPTS[0].systemPrompt);
  const [draftUser, setDraftUser] = React.useState(INITIAL_PROMPTS[0].userPrompt);
  const [mergePickerOpen, setMergePickerOpen] = React.useState(false);

  // Overlays
  const [so0, setSo0] = React.useState(false); // Archive confirmation
  const [so1, setSo1] = React.useState(false); // Sandbox modal
  const [diffOpen, setDiffOpen] = React.useState(false);
  const [importOpen, setImportOpen] = React.useState(false);
  const [importJsonText, setImportJsonText] = React.useState(
    JSON.stringify(
      {
        title: "Consistency Rule Variance Auditor",
        category: "Payouts & Settlement",
        model: "Claude 3.5 Sonnet (Bedrock)",
        tags: ["#consistency", "#payout"],
        systemPrompt: "Audit trader daily PnL distribution against 30% single-day profit ceiling.",
        userPrompt: "Check account {{account_id}} request {{payout_amount_usd}} at {{execution_timestamp}}.",
      },
      null,
      2
    )
  );

  // Archive modal state
  const [deprecationMode, setDeprecationMode] = React.useState<"soft" | "hard">("soft");
  const [archiveMemo, setArchiveMemo] = React.useState(
    "Replaced by ultra-low-latency FPGA tick classifier (#PRM-9102) deployed in Equinix LD4. Archiving prompt weights per Q2 risk committee consolidation directive (REF: RFC-2025-081)."
  );
  const [archiveAttested, setArchiveAttested] = React.useState(true);

  // Sandbox state
  const [sandboxPreset, setSandboxPreset] = React.useState<keyof typeof SANDBOX_PRESETS>("news_arb");
  const [sandboxRunCount, setSandboxRunCount] = React.useState(1);

  useEscapeKey(so0 || so1 || diffOpen || importOpen || tenantMenuOpen, () => {
    if (so0) setSo0(false);
    else if (so1) setSo1(false);
    else if (diffOpen) setDiffOpen(false);
    else if (importOpen) setImportOpen(false);
    else if (tenantMenuOpen) setTenantMenuOpen(false);
  });

  const selectedPrompt = React.useMemo(
    () => prompts.find((p) => p.id === selectedId) ?? prompts[0],
    [prompts, selectedId]
  );

  const loadPromptIntoEditor = (p: PromptTemplate) => {
    setIsNewMode(false);
    setSelectedId(p.id);
    setDraftTitle(p.title);
    setDraftCategory(p.category);
    setDraftStatus(p.status);
    setDraftModel(p.model);
    setDraftTags(p.tags);
    setDraftSystem(p.systemPrompt);
    setDraftUser(p.userPrompt);
    setEditorOpen(true);
  };

  const startNewPrompt = () => {
    setIsNewMode(true);
    setDraftTitle("New Risk Surveillance Prompt");
    setDraftCategory("Risk & Surveillance");
    setDraftStatus("Draft");
    setDraftModel("Claude 3.5 Sonnet (Bedrock)");
    setDraftTags(["#surveillance", "#ld4"]);
    setDraftSystem(
      "You are a TerraDesk compliance evaluator. Return deterministic JSON with risk_score and audit_summary."
    );
    setDraftUser(
      "Evaluate account {{account_id}} trade {{trade_id}} on {{symbol}} executed at {{execution_timestamp}}."
    );
    setEditorOpen(true);
  };

  const handleSaveTemplate = () => {
    const trimmed = draftTitle.trim();
    if (!trimmed) {
      toast({ title: "Title required", description: "Please enter a prompt template title.", variant: "destructive" });
      return;
    }
    const badge = draftModel.split(" (")[0];
    const dot = badge.includes("Claude") ? "bg-primary" : badge.includes("Terra") ? "bg-tertiary" : "bg-muted-foreground";

    if (isNewMode) {
      const newId = `#PRM-${8100 + prompts.length}`;
      const created: PromptTemplate = {
        id: newId,
        title: trimmed,
        slug: slugify(trimmed),
        version: "v1.0",
        complianceTag: "SEC 17a-4",
        category: draftCategory,
        tags: draftTags,
        model: draftModel,
        modelBadge: badge,
        modelDotClass: dot,
        runs30d: 0,
        runSharePct: 2,
        status: draftStatus,
        systemPrompt: draftSystem,
        userPrompt: draftUser,
        updatedAt: "Just now",
      };
      setPrompts((prev) => [created, ...prev]);
      setSelectedId(newId);
      setIsNewMode(false);
      recordAudit({
        action: "ai.prompt.create",
        target: `${newId} (${trimmed})`,
        metadata: { category: draftCategory, status: draftStatus, tenant: selectedTenant },
      });
      toast({ title: "Prompt template created", description: `${newId} committed to WORM prompt registry.` });
      return;
    }

    setPrompts((prev) =>
      prev.map((p) => {
        if (p.id !== selectedId) return p;
        const verNum = parseFloat(p.version.replace(/[^0-9.]/g, "")) || 1.0;
        const nextVer = `v${(verNum + 0.1).toFixed(1)}`;
        return {
          ...p,
          title: trimmed,
          slug: slugify(trimmed),
          version: nextVer,
          category: draftCategory,
          status: draftStatus,
          model: draftModel,
          modelBadge: badge,
          modelDotClass: dot,
          tags: draftTags,
          systemPrompt: draftSystem,
          userPrompt: draftUser,
          updatedAt: "Just now",
        };
      })
    );
    recordAudit({
      action: "ai.prompt.save",
      target: `${selectedId} (${trimmed})`,
      metadata: { status: draftStatus, model: draftModel, tenant: selectedTenant },
    });
    toast({ title: "Template saved & sealed", description: `${selectedId} updated in Redis Vector Cache and WORM store.` });
  };

  const handleClonePrompt = (p: PromptTemplate) => {
    const newId = `#PRM-${8100 + prompts.length}`;
    const clone: PromptTemplate = {
      ...p,
      id: newId,
      title: `${p.title} (Copy)`,
      slug: `${p.slug}-copy`,
      version: "v1.0-draft",
      status: "Draft",
      runs30d: 0,
      runSharePct: 0,
      updatedAt: "Just now",
    };
    setPrompts((prev) => [clone, ...prev]);
    loadPromptIntoEditor(clone);
    recordAudit({
      action: "ai.prompt.clone",
      target: `${p.id} -> ${newId}`,
      metadata: { sourceTitle: p.title },
    });
    toast({ title: "Prompt cloned", description: `Created ${newId} as editable draft.` });
  };

  const handleConfirmArchive = () => {
    if (!archiveAttested || !archiveMemo.trim()) {
      toast({
        title: "Attestation required",
        description: "Provide an audit memo and confirm Level-4 operator attestation.",
        variant: "destructive",
      });
      return;
    }
    setPrompts((prev) =>
      prev.map((p) => (p.id === selectedPrompt.id ? { ...p, status: "Archived", updatedAt: "Archived just now" } : p))
    );
    if (selectedPrompt.id === selectedId) {
      setDraftStatus("Archived");
    }
    recordAudit({
      action: "ai.prompt.archive",
      target: selectedPrompt.id,
      metadata: { mode: deprecationMode, memo: archiveMemo },
    });
    toast({
      title: "Prompt archived",
      description: `${selectedPrompt.id} transitioned to ${deprecationMode === "hard" ? "Hard Eviction" : "30-Day Soft Deprecation"}.`,
    });
    setSo0(false);
  };

  const handleImportBundle = () => {
    try {
      const parsed = JSON.parse(importJsonText);
      const items = Array.isArray(parsed) ? parsed : [parsed];
      const imported: PromptTemplate[] = items.map((item, idx) => ({
        id: `#PRM-${8200 + prompts.length + idx}`,
        title: String(item.title || `Imported Prompt ${idx + 1}`),
        slug: slugify(String(item.title || `imported-${idx + 1}`)),
        version: "v1.0",
        complianceTag: "SEC 17a-4",
        category: String(item.category || "Risk & Surveillance"),
        tags: Array.isArray(item.tags) ? item.tags.map(String) : ["#imported"],
        model: String(item.model || "Claude 3.5 Sonnet (Bedrock)"),
        modelBadge: String(item.model || "Claude 3.5 Sonnet").split(" (")[0],
        modelDotClass: "bg-primary",
        runs30d: 0,
        runSharePct: 2,
        status: "Draft",
        systemPrompt: String(item.systemPrompt || "Imported surveillance system scaffold."),
        userPrompt: String(item.userPrompt || "Analyze {{account_id}} at {{execution_timestamp}}."),
        updatedAt: "Imported just now",
      }));
      setPrompts((prev) => [...imported, ...prev]);
      loadPromptIntoEditor(imported[0]);
      setImportOpen(false);
      recordAudit({
        action: "ai.prompt.import_bundle",
        target: `${imported.length} template(s)`,
        metadata: { tenant: selectedTenant },
      });
      toast({ title: "JSON bundle imported", description: `Added ${imported.length} prompt template(s) as drafts.` });
    } catch {
      toast({ title: "Invalid JSON bundle", description: "Check JSON syntax before importing.", variant: "destructive" });
    }
  };

  const insertMergeField = (token: string) => {
    setDraftUser((prev) => (prev.endsWith(" ") || prev.length === 0 ? `${prev}${token}` : `${prev} ${token}`));
    setMergePickerOpen(false);
    toast({ title: "Merge field inserted", description: `Added ${token} to prompt template.` });
  };

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = prompts.filter((p) => {
      if (categoryFilter !== "All" && p.category !== categoryFilter) return false;
      if (statusFilter !== "All" && p.status !== statusFilter) return false;
      if (modelFilter !== "All" && !p.model.toLowerCase().includes(modelFilter.toLowerCase())) return false;
      if (
        activeTags.length > 0 &&
        !activeTags.some((t) => p.tags.some((pt) => pt.toLowerCase().includes(t.replace("#", "").toLowerCase())))
      ) {
        return false;
      }
      if (!q) return true;
      return (
        p.id.toLowerCase().includes(q) ||
        p.title.toLowerCase().includes(q) ||
        p.userPrompt.toLowerCase().includes(q) ||
        p.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
    return [...list].sort((a, b) => (sortAsc ? a.runs30d - b.runs30d : b.runs30d - a.runs30d));
  }, [prompts, search, categoryFilter, statusFilter, modelFilter, activeTags, sortAsc]);

  const pageSize = 5;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const publishedCount = prompts.filter((p) => p.status === "Published").length;
  const draftCount = prompts.filter((p) => p.status === "Draft" || p.status === "Awaiting Sign-off").length;
  const topPrompt = [...prompts].sort((a, b) => b.runs30d - a.runs30d)[0] ?? prompts[0];
  const detectedVars = extractVariables(draftUser);
  const presetData = SANDBOX_PRESETS[sandboxPreset];

  const resetFilters = () => {
    setSearch("");
    setCategoryFilter("All");
    setStatusFilter("All");
    setModelFilter("All");
    setActiveTags([]);
    setPage(1);
    toast({ title: "Filters cleared", description: `Showing all ${prompts.length} prompt templates.` });
  };

  return (
    <>
      <div className="flex flex-col w-full">
        <div className="px-8 py-7 space-y-6 max-w-[1720px] mx-auto w-full">
          <div className="flex flex-wrap items-center justify-between gap-4 bg-surface-container-low px-4 py-2.5 rounded-xl shadow-sm">
            <div className="flex items-center gap-2.5 text-xs">
              <span className="font-bold tracking-wider uppercase text-on-surface-variant/70 text-[11px]">Operations</span>
              <span className="text-muted-foreground/60 text-[10px]">/</span>
              <span className="font-bold tracking-wider uppercase text-on-surface-variant/70 text-[11px]">AI &amp; Intelligence</span>
              <span className="text-muted-foreground/60 text-[10px]">/</span>
              <span className="font-bold tracking-wider uppercase text-primary text-[11px]">Prompt Library</span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-surface-container text-xs text-on-surface font-medium">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-primary"></span>
                </span>
                <span className="font-bold uppercase tracking-wider text-[10px] text-primary">Prompt Registry: Active</span>
                <span className="text-muted-foreground/60">·</span>
                <span className="text-on-surface-variant text-[11px]">Synced to Redis Vector Cache</span>
                <span className="text-muted-foreground/60">·</span>
                <span className="px-1.5 py-0.5 rounded bg-surface-container-high text-[10px] font-mono font-semibold text-muted-foreground">Schema v3.4</span>
                <span className="text-muted-foreground/60">·</span>
                <span className="text-[11px] text-on-surface-variant">Gateways: Bedrock / OpenAI / vLLM</span>
              </div>
              <div className="relative">
                <button
                  className="flex items-center gap-2 px-3 py-1 rounded-full bg-surface-container-high text-xs font-semibold text-on-surface hover:bg-surface-variant transition-colors"
                  id="tenantSelectorBtn"
                  type="button"
                  onClick={() => setTenantMenuOpen((v) => !v)}
                >
                  <PortalIcon name="apartment" className="text-[15px] text-primary" />
                  <span>{selectedTenant}</span>
                  <PortalIcon name="expand_more" className="text-[14px] text-on-surface-variant" />
                </button>
                {tenantMenuOpen && (
                  <div className="absolute end-0 mt-2 w-64 rounded-xl bg-surface-container-lowest shadow-xl border border-border/20 py-1.5 z-30">
                    {TENANTS.map((t) => (
                      <button
                        key={t}
                        className={`w-full text-left px-3.5 py-2 text-xs font-medium hover:bg-surface-container flex items-center justify-between ${
                          selectedTenant === t ? "text-primary font-bold" : "text-on-surface"
                        }`}
                        type="button"
                        onClick={() => {
                          setSelectedTenant(t);
                          setTenantMenuOpen(false);
                          toast({ title: "Tenant scope switched", description: `Active registry scoped to ${t}.` });
                        }}
                      >
                        <span>{t}</span>
                        {selectedTenant === t && <PortalIcon name="check" className="text-[15px] text-primary" />}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-start justify-between gap-6 pb-1">
            <div className="flex items-start gap-4">
              <div className="w-14 h-14 rounded-2xl bg-primary-fixed flex items-center justify-center shadow-sm flex-shrink-0">
                <PortalIcon name="menu_book" className="text-primary text-[30px]" fill />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-3 flex-wrap">
                  <h1 className="font-headline text-3xl font-bold tracking-tight text-on-surface">Prompt Library</h1>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold tracking-wider uppercase bg-secondary-container text-on-secondary-container">
                    v3.4-Enterprise
                  </span>
                  <span className="flex items-center gap-1 text-[12px] text-primary font-semibold px-2 py-0.5 rounded-md bg-primary-fixed/60">
                    <PortalIcon name="lock" className="text-[14px]" />
                    WORM Immutable Store
                  </span>
                </div>
                <p className="text-sm text-on-surface-variant max-w-3xl leading-relaxed">
                  Reusable system prompts, chain-of-thought scaffolds, and variable-injected templates for automated desk surveillance, risk reviews, and AI copilot agents.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 self-end sm:self-auto">
              <button
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-container text-on-surface font-semibold text-sm hover:bg-surface-container-high transition-all shadow-sm"
                type="button"
                onClick={() => setImportOpen(true)}
              >
                <PortalIcon name="file_upload" className="text-[18px] text-muted-foreground" />
                <span>Import JSON Bundle</span>
              </button>
              <button
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground font-semibold text-sm shadow-md hover:bg-surface-tint active:scale-[0.99] transition-all"
                type="button"
                onClick={startNewPrompt}
              >
                <PortalIcon name="add" className="text-[18px]" />
                <span>New Prompt</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-surface-container-low p-5 rounded-2xl shadow-sm flex flex-col justify-between hover:bg-surface-container transition-colors">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">Total Prompts</span>
                <span className="w-8 h-8 rounded-xl bg-surface-container-high flex items-center justify-center text-primary">
                  <PortalIcon name="auto_stories" className="text-[18px]" />
                </span>
              </div>
              <div className="mt-4">
                <div className="font-headline text-3xl font-bold text-on-surface">{prompts.length}</div>
                <div className="flex items-center gap-1.5 mt-1.5 text-xs text-on-surface-variant">
                  <span className="inline-flex items-center text-primary font-bold">
                    <PortalIcon name="arrow_upward" className="text-[14px]" />
                    +6
                  </span>
                  <span>this month · Across 7 operational domains</span>
                </div>
              </div>
            </div>
            <div className="bg-surface-container-low p-5 rounded-2xl shadow-sm flex flex-col justify-between hover:bg-surface-container transition-colors">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">Published</span>
                <span className="w-8 h-8 rounded-xl bg-primary-fixed flex items-center justify-center text-primary-foreground-fixed-variant">
                  <PortalIcon name="check_circle" className="text-[18px]" />
                </span>
              </div>
              <div className="mt-4">
                <div className="font-headline text-3xl font-bold text-primary">{publishedCount}</div>
                <div className="flex items-center gap-1.5 mt-1.5 text-xs text-on-surface-variant">
                  <span className="w-2 h-2 rounded-full bg-primary inline-block"></span>
                  <span>Active in Production · Zero deprecation flags</span>
                </div>
              </div>
            </div>
            <div className="bg-surface-container-low p-5 rounded-2xl shadow-sm flex flex-col justify-between hover:bg-surface-container transition-colors">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">Drafts / In Review</span>
                <span className="w-8 h-8 rounded-xl bg-tertiary-fixed flex items-center justify-center text-on-tertiary-fixed-variant">
                  <PortalIcon name="pending" className="text-[18px]" />
                </span>
              </div>
              <div className="mt-4">
                <div className="font-headline text-3xl font-bold text-tertiary">{draftCount}</div>
                <div className="flex items-center gap-1.5 mt-1.5 text-xs text-on-surface-variant">
                  <PortalIcon name="shield" className="text-[14px] text-tertiary" />
                  <span>Awaiting risk officer sign-off</span>
                </div>
              </div>
            </div>
            <div className="bg-surface-container-low p-5 rounded-2xl shadow-sm flex flex-col justify-between hover:bg-surface-container transition-colors">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">Most Used Template</span>
                <span className="w-8 h-8 rounded-xl bg-secondary-container flex items-center justify-center text-on-secondary-container">
                  <PortalIcon name="bolt" className="text-[18px]" />
                </span>
              </div>
              <div className="mt-4">
                <div className="text-base font-bold text-on-surface truncate" title={topPrompt.title}>
                  {topPrompt.title}
                </div>
                <div className="flex items-center gap-2 mt-1.5 text-xs text-on-surface-variant">
                  <span className="font-bold text-primary">{topPrompt.runs30d.toLocaleString()}</span>
                  <span>executions / 30d</span>
                  <span className="text-muted-foreground/60">·</span>
                  <span className="text-primary-foreground-fixed-variant font-semibold">99.4% pass</span>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-surface-container-low p-4 rounded-2xl shadow-sm space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
              <div className="md:col-span-4 relative">
                <PortalIcon name="search" className="absolute start-3.5 top-1/2 -translate-y-1/2 text-[18px] text-on-surface-variant" />
                <input
                  className="w-full ps-10 pe-4 py-2 text-xs rounded-xl bg-surface-container text-on-surface placeholder:text-on-surface-variant/60 focus:outline-none focus:ring-2 focus:ring-primary shadow-none"
                  id="promptSearchInput"
                  placeholder="Search prompt templates by title, variable token, or prompt text..."
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                />
              </div>
              <div className="md:col-span-2">
                <select
                  aria-label="Filter by category"
                  className="w-full px-3 py-2 text-xs rounded-xl bg-surface-container text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
                  value={categoryFilter}
                  onChange={(e) => {
                    setCategoryFilter(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="All">Category: All</option>
                  <option value="Risk & Surveillance">Risk &amp; Surveillance</option>
                  <option value="Payouts & Settlement">Payouts &amp; Settlement</option>
                  <option value="KYC & Compliance">KYC &amp; Compliance</option>
                  <option value="Trading & Bridge">Trading &amp; Bridge</option>
                  <option value="Analytics & BI">Analytics &amp; BI</option>
                  <option value="Operations & Desk">Operations &amp; Desk</option>
                </select>
              </div>
              <div className="md:col-span-2">
                <select
                  aria-label="Filter by status"
                  className="w-full px-3 py-2 text-xs rounded-xl bg-surface-container text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="All">Status: All</option>
                  <option value="Published">Published</option>
                  <option value="Draft">Draft</option>
                  <option value="Awaiting Sign-off">Awaiting Sign-off</option>
                  <option value="Archived">Archived</option>
                </select>
              </div>
              <div className="md:col-span-3">
                <select
                  aria-label="Filter by recommended model"
                  className="w-full px-3 py-2 text-xs rounded-xl bg-surface-container text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
                  value={modelFilter}
                  onChange={(e) => {
                    setModelFilter(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="All">Recommended Model: All</option>
                  <option value="Claude 3.5 Sonnet">Claude 3.5 Sonnet (Bedrock)</option>
                  <option value="Terra-LLM 70B">Terra-LLM 70B Quantized</option>
                  <option value="GPT-4o mini">GPT-4o mini (Fallback)</option>
                  <option value="Llama 3.1 8B">Llama 3.1 8B</option>
                </select>
              </div>
              <div className="md:col-span-1 flex justify-end">
                <button
                  className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors"
                  type="button"
                  onClick={resetFilters}
                >
                  <PortalIcon name="restart_alt" className="text-[16px]" />
                  <span>Reset</span>
                </button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1 border-none text-xs">
              <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant/70 pe-1">Tag Filters:</span>
              {activeTags.length === 0 && (
                <span className="text-[11px] text-on-surface-variant">None active (showing all tags)</span>
              )}
              {activeTags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-container text-on-surface font-mono text-[11px]"
                >
                  {tag}
                  <button
                    aria-label={`Remove filter ${tag}`}
                    className="hover:text-error flex items-center"
                    type="button"
                    onClick={() => {
                      setActiveTags((prev) => prev.filter((t) => t !== tag));
                      setPage(1);
                    }}
                  >
                    <PortalIcon name="close" className="text-[13px]" />
                  </button>
                </span>
              ))}
              {addingTagFilter ? (
                <form
                  className="inline-flex items-center gap-1.5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const cleaned = newTagFilterInput.trim().replace(/^#*/, "");
                    if (cleaned) {
                      const formatted = `#${cleaned}`;
                      if (!activeTags.includes(formatted)) {
                        setActiveTags((prev) => [...prev, formatted]);
                        setPage(1);
                      }
                    }
                    setNewTagFilterInput("");
                    setAddingTagFilter(false);
                  }}
                >
                  <input
                    autoFocus
                    className="px-2.5 py-1 rounded-full bg-surface-container-lowest text-xs font-mono text-on-surface focus:outline-none focus:ring-1 focus:ring-primary w-32"
                    placeholder="#tag..."
                    value={newTagFilterInput}
                    onChange={(e) => setNewTagFilterInput(e.target.value)}
                  />
                  <button className="px-2 py-1 rounded-full bg-primary text-primary-foreground text-[11px] font-bold" type="submit">
                    Add
                  </button>
                  <button
                    className="px-2 py-1 rounded-full bg-surface-container text-muted-foreground text-[11px]"
                    type="button"
                    onClick={() => {
                      setAddingTagFilter(false);
                      setNewTagFilterInput("");
                    }}
                  >
                    Cancel
                  </button>
                </form>
              ) : (
                <button
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-container-high text-primary hover:bg-surface-variant text-[11px] font-semibold transition-colors"
                  type="button"
                  onClick={() => setAddingTagFilter(true)}
                >
                  <PortalIcon name="add" className="text-[13px]" />
                  <span>Add Tag</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div
              className={`${editorOpen ? "lg:col-span-7" : "lg:col-span-12"} bg-surface-container-low rounded-2xl shadow-sm overflow-hidden flex flex-col`}
              id="promptsTableContainer"
            >
              <div className="px-6 py-4 flex items-center justify-between bg-surface-container-low">
                <div className="flex items-center gap-3">
                  <h2 className="font-headline text-lg font-bold text-on-surface">Prompts</h2>
                  <span className="px-2.5 py-0.5 rounded-full bg-primary-fixed text-primary-foreground-fixed-variant text-xs font-bold font-mono">
                    {filtered.length} templates
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-on-surface-variant font-label">Sort by:</span>
                  <button
                    className="text-xs font-semibold text-on-surface flex items-center gap-1 bg-surface-container px-2.5 py-1 rounded-lg hover:bg-surface-container-high"
                    type="button"
                    onClick={() => setSortAsc((v) => !v)}
                  >
                    <span>Executions (30d)</span>
                    <PortalIcon name={sortAsc ? "arrow_upward" : "arrow_downward"} className="text-[14px]" />
                  </button>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-start text-xs">
                  <thead>
                    <tr className="bg-surface-container text-on-surface-variant font-bold text-[11px] tracking-wider uppercase">
                      <th className="py-3 px-5">Title &amp; Registry ID</th>
                      <th className="py-3 px-4">Category</th>
                      <th className="py-3 px-4">Tags</th>
                      <th className="py-3 px-4">Model Engine</th>
                      <th className="py-3 px-4">30d Runs</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-5 text-end">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y-0 text-on-surface">
                    {pageRows.length === 0 ? (
                      <tr>
                        <td className="py-10 px-5 text-center text-xs text-on-surface-variant" colSpan={7}>
                          No prompt templates match the active filters.
                        </td>
                      </tr>
                    ) : (
                      pageRows.map((p) => {
                        const isSelected = p.id === selectedId && !isNewMode;
                        const statusPill =
                          p.status === "Published"
                            ? "bg-primary-fixed text-primary-foreground-fixed-variant"
                            : p.status === "Archived"
                            ? "bg-error-container text-destructive-foreground-container"
                            : "bg-tertiary-fixed text-on-tertiary-fixed-variant";
                        const statusDot =
                          p.status === "Published" ? "bg-primary" : p.status === "Archived" ? "bg-error" : "bg-tertiary";
                        return (
                          <tr
                            key={p.id}
                            className={`${
                              isSelected ? "bg-primary-fixed/20 hover:bg-primary-fixed/30" : "hover:bg-surface-container"
                            } transition-colors cursor-pointer group`}
                            onClick={() => loadPromptIntoEditor(p)}
                          >
                            <td className="py-3.5 px-5">
                              <div className="flex items-center gap-2">
                                <span className={`w-1.5 h-6 rounded-full ${isSelected ? "bg-primary" : "bg-transparent"}`}></span>
                                <div>
                                  <div className="font-bold text-on-surface text-[13px] group-hover:text-primary transition-colors">
                                    {p.title}
                                  </div>
                                  <div className="font-mono text-[10px] text-on-surface-variant flex items-center gap-1 mt-0.5">
                                    <span className="font-semibold text-primary">{p.id}</span>
                                    <span>·</span>
                                    <span>{p.version}</span>
                                    {p.complianceTag && (
                                      <>
                                        <span>·</span>
                                        <span className="text-muted-foreground font-semibold">{p.complianceTag}</span>
                                      </>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <span className="px-2 py-0.5 rounded-md bg-surface-container-high text-on-surface-variant font-medium text-[11px]">
                                {p.category}
                              </span>
                            </td>
                            <td className="py-3.5 px-4">
                              <div className="flex flex-wrap gap-1 max-w-[140px]">
                                {p.tags.slice(0, 3).map((t) => (
                                  <span key={t} className="px-1.5 py-0.5 rounded bg-surface-container text-muted-foreground text-[10px] font-mono">
                                    {t}
                                  </span>
                                ))}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <span className="px-2 py-0.5 rounded-full bg-surface-container text-on-surface text-[11px] font-medium flex items-center gap-1 w-max">
                                <span className={`w-1.5 h-1.5 rounded-full ${p.modelDotClass}`}></span>
                                {p.modelBadge}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <div className="font-bold text-on-surface font-mono">{p.runs30d.toLocaleString()}</div>
                              <div className="w-16 bg-surface-container rounded-full h-1.5 mt-1 overflow-hidden">
                                <div className="bg-primary h-1.5 rounded-full" style={{ width: `${p.runSharePct}%` }}></div>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${statusPill}`}
                              >
                                <span className={`w-1.5 h-1.5 rounded-full ${statusDot}`}></span>
                                {p.status}
                              </span>
                            </td>
                            <td className="py-3.5 px-5 text-end whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                              <div className="flex items-center justify-end gap-1">
                                <button
                                  aria-label={`Test ${p.id} in Sandbox`}
                                  className="px-2 py-1 rounded-lg bg-surface-container text-primary font-semibold text-[11px] hover:bg-primary hover:text-primary-foreground transition-all flex items-center gap-1"
                                  title="Test in Sandbox"
                                  type="button"
                                  onClick={() => {
                                    loadPromptIntoEditor(p);
                                    setSo1(true);
                                  }}
                                >
                                  <PortalIcon name="play_arrow" className="text-[13px]" />
                                  <span>Test</span>
                                </button>
                                <button
                                  aria-label={`Edit ${p.id}`}
                                  className="w-7 h-7 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container flex items-center justify-center"
                                  title="Edit Template"
                                  type="button"
                                  onClick={() => loadPromptIntoEditor(p)}
                                >
                                  <PortalIcon name="edit" className="text-[16px]" />
                                </button>
                                <button
                                  aria-label={`Clone ${p.id}`}
                                  className="w-7 h-7 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container flex items-center justify-center"
                                  title="Clone Prompt"
                                  type="button"
                                  onClick={() => handleClonePrompt(p)}
                                >
                                  <PortalIcon name="content_copy" className="text-[16px]" />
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
              <div className="px-6 py-3.5 bg-surface-container flex items-center justify-between text-xs text-on-surface-variant">
                <div>
                  Showing{" "}
                  <span className="font-bold text-on-surface">
                    {filtered.length === 0 ? 0 : (safePage - 1) * pageSize + 1} - {Math.min(safePage * pageSize, filtered.length)}
                  </span>{" "}
                  of <span className="font-bold text-on-surface">{filtered.length}</span> prompts
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    className="px-2.5 py-1 rounded-lg bg-surface-container-high text-on-surface hover:bg-surface-variant disabled:opacity-40"
                    disabled={safePage <= 1}
                    type="button"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </button>
                  {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((pg) => (
                    <button
                      key={pg}
                      className={`px-2 py-1 rounded-lg text-xs font-bold ${
                        pg === safePage ? "bg-primary text-primary-foreground" : "bg-surface-container-high text-on-surface hover:bg-surface-variant"
                      }`}
                      type="button"
                      onClick={() => setPage(pg)}
                    >
                      {pg}
                    </button>
                  ))}
                  <button
                    className="px-2.5 py-1 rounded-lg bg-surface-container-high text-on-surface hover:bg-surface-variant disabled:opacity-40"
                    disabled={safePage >= totalPages}
                    type="button"
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>

            {editorOpen && (
              <div className="lg:col-span-5 bg-surface-container-low rounded-2xl shadow-md overflow-hidden flex flex-col transition-all" id="promptEditorSheet">
                <div className="p-5 bg-surface-container flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-primary flex items-center justify-center text-primary-foreground">
                      <PortalIcon name="security" className="text-[18px]" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-headline font-bold text-sm text-on-surface leading-tight">
                          {isNewMode ? "Create Prompt Template" : "Edit Prompt Template"}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-primary-fixed text-primary-foreground-fixed-variant font-mono text-[10px] font-bold">
                          {isNewMode ? "v1.0" : selectedPrompt.version}
                        </span>
                      </div>
                      <span className="text-xs font-mono text-primary font-semibold">
                        {isNewMode ? "NEW TEMPLATE" : `${selectedPrompt.id} · ${draftCategory}`}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {!isNewMode && (
                      <button
                        aria-label="Archive template"
                        className="w-8 h-8 rounded-lg bg-surface-container-high hover:bg-error-container text-on-surface-variant hover:text-error flex items-center justify-center transition-colors"
                        title="Archive / Deprecate Prompt"
                        type="button"
                        onClick={() => setSo0(true)}
                      >
                        <PortalIcon name="archive" className="text-[16px]" />
                      </button>
                    )}
                    <button
                      aria-label="View version diff"
                      className="w-8 h-8 rounded-lg bg-surface-container-high hover:bg-surface-variant flex items-center justify-center text-on-surface-variant transition-colors"
                      title="View Version Diff"
                      type="button"
                      onClick={() => setDiffOpen(true)}
                    >
                      <PortalIcon name="history" className="text-[16px]" />
                    </button>
                    <button
                      aria-label="Close editor panel"
                      className="w-8 h-8 rounded-lg bg-surface-container-high hover:bg-surface-variant flex items-center justify-center text-on-surface-variant transition-colors"
                      title="Close Panel"
                      type="button"
                      onClick={() => setEditorOpen(false)}
                    >
                      <PortalIcon name="close" className="text-[16px]" />
                    </button>
                  </div>
                </div>
                <div className="p-5 space-y-4 max-h-[740px] overflow-y-auto">
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant flex items-center justify-between">
                      <span>Prompt Template Title</span>
                      <span className="text-[10px] text-primary lowercase font-mono">auto-slug: {slugify(draftTitle)}</span>
                    </label>
                    <input
                      className="w-full px-3.5 py-2.5 text-xs rounded-xl bg-surface-container text-on-surface font-semibold focus:outline-none focus:ring-2 focus:ring-primary shadow-none"
                      type="text"
                      value={draftTitle}
                      onChange={(e) => setDraftTitle(e.target.value)}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">Domain Category</label>
                      <select
                        className="w-full px-3 py-2 text-xs rounded-xl bg-surface-container text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
                        value={draftCategory}
                        onChange={(e) => setDraftCategory(e.target.value)}
                      >
                        <option value="Risk & Surveillance">Risk &amp; Surveillance</option>
                        <option value="Payouts & Settlement">Payouts &amp; Settlement</option>
                        <option value="KYC & Compliance">KYC &amp; Compliance</option>
                        <option value="Trading & Bridge">Trading &amp; Bridge</option>
                        <option value="Analytics & BI">Analytics &amp; BI</option>
                        <option value="Operations & Desk">Operations &amp; Desk</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">Template Status</label>
                      <select
                        className="w-full px-3 py-2 text-xs rounded-xl bg-surface-container text-on-surface focus:outline-none focus:ring-2 focus:ring-primary font-semibold text-primary"
                        value={draftStatus}
                        onChange={(e) => setDraftStatus(e.target.value as PromptStatus)}
                      >
                        <option value="Published">Published</option>
                        <option value="Draft">Draft</option>
                        <option value="Awaiting Sign-off">Awaiting Sign-off</option>
                        <option value="Archived">Archived</option>
                      </select>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant flex items-center justify-between">
                      <span>Default Inference Gateway</span>
                      <span className="text-[10px] text-on-surface-variant font-mono">AWS Bedrock · eu-west-1</span>
                    </label>
                    <div className="flex items-center gap-2 p-2.5 rounded-xl bg-surface-container text-xs text-on-surface">
                      <PortalIcon name="smart_toy" className="text-[18px] text-primary" />
                      <select
                        className="bg-transparent flex-1 focus:outline-none text-xs font-semibold text-on-surface"
                        value={draftModel}
                        onChange={(e) => setDraftModel(e.target.value)}
                      >
                        <option value="Claude 3.5 Sonnet (Bedrock)">Claude 3.5 Sonnet (AWS Bedrock)</option>
                        <option value="Terra-LLM 70B Quantized">Terra-LLM 70B Quantized (Local vLLM)</option>
                        <option value="GPT-4o mini (Fallback)">GPT-4o mini (Direct Failover)</option>
                        <option value="Llama 3.1 8B">Llama 3.1 8B Instruct</option>
                      </select>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">Taxonomy Tags</label>
                    <div className="flex flex-wrap items-center gap-1.5 p-2 rounded-xl bg-surface-container min-h-[38px]">
                      {draftTags.map((tag) => (
                        <span
                          key={tag}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-surface-container-high text-muted-foreground text-[11px] font-mono"
                        >
                          {tag}
                          <button
                            aria-label={`Remove tag ${tag}`}
                            className="hover:text-error"
                            type="button"
                            onClick={() => setDraftTags((prev) => prev.filter((t) => t !== tag))}
                          >
                            <PortalIcon name="close" className="text-[11px]" />
                          </button>
                        </span>
                      ))}
                      <input
                        className="bg-transparent text-xs text-on-surface placeholder:text-on-surface-variant/50 focus:outline-none px-1 flex-1 min-w-[70px]"
                        placeholder="+ Add tag (Enter)..."
                        type="text"
                        value={tagDraftInput}
                        onChange={(e) => setTagDraftInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            const clean = tagDraftInput.trim().replace(/^#*/, "");
                            if (clean) {
                              const formatted = `#${clean}`;
                              if (!draftTags.includes(formatted)) {
                                setDraftTags((prev) => [...prev, formatted]);
                              }
                            }
                            setTagDraftInput("");
                          }
                        }}
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant flex items-center gap-1">
                        <span>System Prompt Scaffold</span>
                        <PortalIcon name="info" className="text-[14px] text-on-surface-variant" />
                      </label>
                      <span className="text-[10px] font-mono text-on-surface-variant">
                        ~{Math.max(12, Math.round(draftSystem.length / 4))} tokens
                      </span>
                    </div>
                    <textarea
                      className="w-full p-3 text-xs rounded-xl bg-surface-container text-on-surface font-body leading-relaxed focus:outline-none focus:ring-2 focus:ring-primary shadow-none resize-none"
                      rows={3}
                      value={draftSystem}
                      onChange={(e) => setDraftSystem(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5 relative">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant flex items-center gap-1">
                        <span>User Prompt Template</span>
                        <PortalIcon name="code" className="text-[14px] text-primary" />
                      </label>
                      <button
                        className="text-[11px] text-primary hover:text-primary-foreground-fixed-variant font-bold flex items-center gap-1"
                        type="button"
                        onClick={() => setMergePickerOpen((v) => !v)}
                      >
                        <PortalIcon name="data_object" className="text-[13px]" />
                        <span>Insert Merge Field</span>
                      </button>
                    </div>
                    {mergePickerOpen && (
                      <div className="p-2 rounded-xl bg-surface-container-lowest shadow-lg border border-border/20 flex flex-wrap gap-1.5">
                        {MERGE_FIELDS.map((mf) => (
                          <button
                            key={mf}
                            className="px-2 py-1 rounded bg-surface-container hover:bg-primary hover:text-primary-foreground text-primary font-mono text-[11px] font-semibold transition-colors"
                            type="button"
                            onClick={() => insertMergeField(mf)}
                          >
                            {mf}
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="relative rounded-xl bg-surface-container p-3 focus-within:ring-2 focus-within:ring-primary">
                      <textarea
                        className="w-full text-xs font-mono text-on-surface leading-relaxed bg-transparent focus:outline-none resize-none"
                        id="promptTemplateTextarea"
                        rows={4}
                        value={draftUser}
                        onChange={(e) => setDraftUser(e.target.value)}
                      />
                      <div className="flex items-center justify-between pt-2 border-t-0 text-[10px] text-on-surface-variant font-mono">
                        <span>Syntax: Jinja2-compatible Double Braces</span>
                        <span>Auto-lint: {detectedVars.length > 0 ? "Valid ✓" : "Static Template"}</span>
                      </div>
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-surface-container space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface flex items-center gap-1.5">
                        <PortalIcon name="variable_add" className="text-primary text-[15px]" />
                        <span>Detected Dynamic Variables ({detectedVars.length})</span>
                      </span>
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-primary-fixed text-primary-foreground-fixed-variant font-mono">
                        All Resolved in Schema
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {detectedVars.map((token) => (
                        <button
                          key={token}
                          className="px-2 py-1 rounded bg-surface-container-high text-primary font-mono text-[11px] font-semibold hover:bg-surface-variant cursor-pointer transition-colors"
                          type="button"
                          onClick={() => insertMergeField(token)}
                        >
                          {token}
                        </button>
                      ))}
                    </div>
                    <p className="text-[11px] text-on-surface-variant leading-tight pt-1">
                      Variables are automatically bound from Kafka event stream{" "}
                      <code className="font-mono text-muted-foreground">market.fill.equities.ld4</code>.
                    </p>
                  </div>
                </div>
                <div className="p-4 bg-surface-container flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-surface-container-high text-on-surface font-semibold text-xs hover:bg-surface-variant transition-colors shadow-sm"
                      type="button"
                      onClick={() => setSo1(true)}
                    >
                      <PortalIcon name="bolt" className="text-[16px] text-tertiary" />
                      <span>Run Test in Sandbox</span>
                    </button>
                    <button
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-surface-container-high text-on-surface font-semibold text-xs hover:bg-surface-variant transition-colors"
                      type="button"
                      onClick={() => setMergePickerOpen((v) => !v)}
                    >
                      <PortalIcon name="data_object" className="text-[16px]" />
                      <span>Insert Field</span>
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      className="px-3.5 py-2 rounded-xl text-xs font-semibold text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
                      type="button"
                      onClick={() => loadPromptIntoEditor(selectedPrompt)}
                    >
                      Cancel
                    </button>
                    <button
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-primary-foreground font-semibold text-xs shadow-md hover:bg-surface-tint active:scale-[0.99] transition-all"
                      type="button"
                      onClick={handleSaveTemplate}
                    >
                      <PortalIcon name="verified" className="text-[16px]" />
                      <span>Save &amp; Publish Template</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="p-4 rounded-2xl bg-surface-container-low shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-on-surface-variant">
            <div className="flex items-center gap-3">
              <span className="w-8 h-8 rounded-xl bg-tertiary-container flex items-center justify-center text-on-tertiary-container flex-shrink-0">
                <PortalIcon name="verified_user" className="text-[18px]" />
              </span>
              <div>
                <span className="font-bold text-on-surface">SEC Rule 17a-4, FINRA Rule 4511 &amp; SOX 404 Immutable Prompt Ledger:</span>{" "}
                <span>All prompt versions, variable definitions, and system prompts are cryptographically versioned and committed to the WORM audit trail.</span>
              </div>
            </div>
            <div className="flex items-center gap-3 flex-shrink-0 font-mono text-[11px]">
              <span className="px-2 py-1 rounded bg-surface-container text-muted-foreground">Checksum: 0x8a92...b412</span>
              <span className="px-2 py-1 rounded bg-surface-container text-on-surface-variant">Node: LDN-AI-PROMPT-01</span>
            </div>
          </div>
        </div>
      </div>

      {so0 && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-on-surface/55 backdrop-blur-sm transition-opacity duration-300"
          id="archive-modal-backdrop"
          onClick={() => setSo0(false)}
        >
          <div
            className="w-full max-w-[620px] bg-surface-container-lowest rounded-2xl shadow-2xl p-6 sm:p-7 relative flex flex-col gap-5 text-on-surface border-0 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="bg-error/10 text-error px-2.5 py-1 rounded-md text-[10px] font-extrabold uppercase tracking-wider flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-error"></span>
                  PROMPT GOVERNANCE // ARCHIVE &amp; DEPRECATION
                </span>
                <span className="bg-surface-container px-2.5 py-1 rounded-md text-[10px] font-mono font-bold text-muted-foreground">
                  REGISTRY: {selectedPrompt.id}
                </span>
              </div>
              <button
                aria-label="Close archive dialog"
                className="w-8 h-8 rounded-full bg-surface-container hover:bg-surface-container-high text-muted-foreground hover:text-on-surface flex items-center justify-center transition-colors"
                id="modal-close-x"
                title="Close dialog"
                type="button"
                onClick={() => setSo0(false)}
              >
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-error/15 text-error flex items-center justify-center flex-shrink-0 shadow-sm mt-0.5">
                <PortalIcon name="warning" className="text-[28px]" fill />
              </div>
              <div className="flex flex-col gap-1 min-w-0">
                <h2 className="font-headline font-bold text-xl sm:text-2xl text-on-surface tracking-tight leading-snug">
                  Archive Prompt Template {selectedPrompt.id}?
                </h2>
                <p className="text-xs text-error font-semibold leading-relaxed">
                  Warning: Archiving{" "}
                  <span className="font-bold underline decoration-error/40">
                    "{selectedPrompt.title} ({selectedPrompt.version})"
                  </span>{" "}
                  will revoke active production routing across trading desks and trigger edge cache eviction in AWS Bedrock &amp; LD4 inference gateways.
                </p>
              </div>
            </div>
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center justify-between">
                  <span>Deprecation Enforcement Mode</span>
                  <span className="text-[10px] font-normal text-muted-foreground font-mono">ISO-27001 SEC-RULE-17A</span>
                </label>
                <div className="flex flex-col gap-2">
                  <label className="flex items-start gap-3 p-3 rounded-xl bg-surface-container-low hover:bg-surface-container cursor-pointer transition-colors">
                    <input
                      checked={deprecationMode === "soft"}
                      className="mt-1 accent-primary h-4 w-4"
                      name="deprecation_mode"
                      type="radio"
                      value="soft"
                      onChange={() => setDeprecationMode("soft")}
                    />
                    <div className="flex flex-col">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-on-surface">Soft Deprecation (30-Day Grace Period)</span>
                        <span className="bg-primary/10 text-primary text-[10px] font-bold px-2 py-0.5 rounded-full">Recommended</span>
                      </div>
                      <p className="text-[11px] text-on-surface-variant mt-0.5 leading-normal">
                        Read-only access retained for historical audit replay and backtesting.
                      </p>
                    </div>
                  </label>
                  <label className="flex items-start gap-3 p-3 rounded-xl bg-surface-container-low hover:bg-surface-container cursor-pointer transition-colors">
                    <input
                      checked={deprecationMode === "hard"}
                      className="mt-1 accent-error h-4 w-4"
                      name="deprecation_mode"
                      type="radio"
                      value="hard"
                      onChange={() => setDeprecationMode("hard")}
                    />
                    <div className="flex flex-col">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-on-surface">Hard Eviction &amp; Immediate Invalidation</span>
                        <span className="bg-error/10 text-error text-[10px] font-bold px-2 py-0.5 rounded-full">Irreversible</span>
                      </div>
                      <p className="text-[11px] text-on-surface-variant mt-0.5 leading-normal">
                        Instant edge cache purge across all AWS Bedrock and LD4 vLLM clusters.
                      </p>
                    </div>
                  </label>
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Operational Justification &amp; Audit Memo <span className="text-error font-bold">*</span>
                </label>
                <textarea
                  className="w-full bg-surface-container p-3 rounded-xl text-xs font-mono text-on-surface leading-relaxed focus:outline-none focus:bg-surface-container-high transition-colors resize-none"
                  id="justification-memo"
                  rows={2}
                  value={archiveMemo}
                  onChange={(e) => setArchiveMemo(e.target.value)}
                />
              </div>
              <label className="flex items-start gap-3 p-3 rounded-xl bg-surface-container-low hover:bg-surface-container cursor-pointer transition-colors">
                <input
                  checked={archiveAttested}
                  className="mt-0.5 accent-primary h-4 w-4 flex-shrink-0"
                  id="attestation-checkbox"
                  type="checkbox"
                  onChange={(e) => setArchiveAttested(e.target.checked)}
                />
                <span className="text-[11px] font-medium text-on-surface leading-snug">
                  <strong className="font-bold text-on-surface">Operator Attestation:</strong> I confirm Level-4 Prompt Governance authority and WORM audit recording.
                </span>
              </label>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                className="bg-surface-container hover:bg-surface-container-high text-on-surface px-4 py-2.5 rounded-xl text-xs font-bold transition-all shadow-sm"
                id="cancel-btn"
                type="button"
                onClick={() => setSo0(false)}
              >
                Cancel &amp; Retain Active
              </button>
              <button
                className="bg-error hover:bg-error/90 text-destructive-foreground px-5 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition-all"
                id="confirm-archive-btn"
                type="button"
                onClick={handleConfirmArchive}
              >
                <PortalIcon name="pause_circle" className="text-[16px]" />
                <span>Confirm &amp; Archive Prompt</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {so1 && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
          onClick={() => setSo1(false)}
        >
          <div
            className="w-full max-w-[880px] bg-surface-container-lowest text-on-surface rounded-2xl shadow-2xl p-6 relative max-h-[90vh] flex flex-col overflow-hidden my-auto"
            id="sandbox-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between pb-3">
              <div className="space-y-1.5 pe-6">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary/10 text-primary font-bold text-[10px] tracking-wider uppercase">
                    <span className="w-1.5 h-1.5 rounded-full bg-primary animate-ping"></span>
                    Interactive Model Test Sandbox
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-secondary-container text-on-secondary-container font-semibold text-[10px] tracking-wide uppercase">
                    <PortalIcon name="dns" className="text-[13px] text-tertiary" />
                    Environment: Sandbox-LD4 (Run #{sandboxRunCount})
                  </span>
                </div>
                <h2 className="text-xl sm:text-2xl font-headline font-semibold text-on-surface tracking-tight leading-snug">
                  Test Prompt Template in Inference Sandbox
                </h2>
                <p className="text-xs text-on-surface-variant leading-relaxed">
                  Execute dry-run inferences for {selectedPrompt.id} ({draftTitle}) using synthetic trade vectors before publishing.
                </p>
              </div>
              <button
                aria-label="Close Sandbox"
                className="flex-shrink-0 w-8 h-8 rounded-full bg-surface-container hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface flex items-center justify-center transition-colors"
                id="close-modal-x"
                title="Close Sandbox"
                type="button"
                onClick={() => setSo1(false)}
              >
                <PortalIcon name="close" className="text-lg" />
              </button>
            </div>
            <div className="overflow-y-auto flex-1 pe-1 space-y-4 pt-1">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex flex-col bg-surface-container-low p-3.5 rounded-xl space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <PortalIcon name="data_object" className="text-base text-primary" />
                      <span className="font-bold text-xs text-on-surface">Runtime Variables Injection</span>
                    </div>
                    <select
                      aria-label="Select sandbox preset"
                      className="bg-surface-container-lowest px-2 py-1 rounded text-[11px] font-medium text-on-surface shadow-sm focus:outline-none"
                      value={sandboxPreset}
                      onChange={(e) => setSandboxPreset(e.target.value as keyof typeof SANDBOX_PRESETS)}
                    >
                      {Object.entries(SANDBOX_PRESETS).map(([k, v]) => (
                        <option key={k} value={k}>
                          Preset: {v.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="relative rounded-xl overflow-hidden shadow-inner bg-[#1e231f] text-[#d4dec9] font-mono text-[11px] leading-relaxed">
                    <div className="flex items-center justify-between px-3 py-1.5 bg-[#171b18] text-[10px] text-stone-400 font-sans border-b border-stone-800">
                      <span className="font-mono text-[#8ecf9e]">payload.schema.json • JINJA2 PAYLOAD</span>
                      <button
                        className="hover:text-white transition-colors flex items-center gap-1"
                        id="copy-json-btn"
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(JSON.stringify(presetData.input, null, 2));
                          toast({ title: "Copied JSON payload", description: `${presetData.label} copied to clipboard.` });
                        }}
                      >
                        <PortalIcon name="content_copy" className="text-xs" />
                        <span>Copy</span>
                      </button>
                    </div>
                    <pre className="p-3.5 h-[240px] overflow-y-auto">{JSON.stringify(presetData.input, null, 2)}</pre>
                  </div>
                </div>
                <div className="flex flex-col bg-surface-container-low p-3.5 rounded-xl space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
                      <span className="font-bold text-xs text-primary">Execution Succeeded (200 OK)</span>
                    </div>
                    <div className="flex items-center gap-1 text-[11px] font-mono font-semibold bg-surface-container-lowest px-2 py-0.5 rounded text-on-surface shadow-sm">
                      <PortalIcon name="timer" className="text-xs text-tertiary" />
                      <span>Latency: {presetData.latency}</span>
                    </div>
                  </div>
                  <div className="relative rounded-xl overflow-hidden shadow-sm bg-surface-container-lowest text-on-surface font-mono text-[11px] leading-relaxed">
                    <div className="flex items-center justify-between px-3 py-1.5 bg-surface-container text-[10px] text-on-surface-variant font-sans">
                      <span className="font-semibold text-muted-foreground uppercase tracking-wider text-[9px]">Model Response JSON ({draftModel})</span>
                      <span className="text-primary font-semibold flex items-center gap-1 text-[10px]">
                        <PortalIcon name="task_alt" className="text-xs" />
                        Validated
                      </span>
                    </div>
                    <pre className="p-3.5 h-[240px] overflow-y-auto text-on-surface">{JSON.stringify(presetData.output, null, 2)}</pre>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 text-center text-[10px]">
                    <div className="bg-surface-container-lowest p-1.5 rounded shadow-sm">
                      <div className="text-muted-foreground font-medium">Tokens</div>
                      <div className="font-mono font-bold text-on-surface">{presetData.tokens}</div>
                    </div>
                    <div className="bg-surface-container-lowest p-1.5 rounded shadow-sm">
                      <div className="text-muted-foreground font-medium">Inference Cost</div>
                      <div className="font-mono font-bold text-primary">{presetData.cost}</div>
                    </div>
                    <div className="bg-surface-container-lowest p-1.5 rounded shadow-sm">
                      <div className="text-muted-foreground font-medium">Schema Match</div>
                      <div className="font-mono font-bold text-primary">100% Pass</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div className="pt-4 mt-3 border-t border-surface-container-high flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-on-surface-variant font-mono text-[11px]">
                <PortalIcon name="lock_clock" className="text-xs text-primary" />
                <span>Sandboxed (Zero Prod Impact)</span>
              </div>
              <div className="flex items-center gap-2.5 justify-end">
                <button
                  className="px-3 py-2 text-xs font-semibold text-muted-foreground hover:text-on-surface hover:bg-surface-container rounded-xl transition-colors"
                  id="close-btn"
                  type="button"
                  onClick={() => setSo1(false)}
                >
                  Close Sandbox
                </button>
                <button
                  className="bg-surface-container-low hover:bg-surface-container text-on-surface px-3.5 py-2.5 rounded-xl font-semibold text-xs flex items-center gap-1.5 transition-all shadow-sm"
                  id="rerun-btn"
                  type="button"
                  onClick={() => {
                    setSandboxRunCount((c) => c + 1);
                    toast({ title: "Sandbox test re-executed", description: `${presetData.label} completed in ${presetData.latency}.` });
                  }}
                >
                  <PortalIcon name="bolt" className="text-sm text-tertiary" />
                  <span>Re-Run Test</span>
                </button>
                <button
                  className="bg-primary hover:bg-[#3d6749] text-primary-foreground px-4 py-2.5 rounded-xl font-semibold text-xs flex items-center gap-1.5 transition-all shadow-sm"
                  id="apply-btn"
                  type="button"
                  onClick={() => {
                    handleSaveTemplate();
                    setSo1(false);
                  }}
                >
                  <PortalIcon name="done_all" className="text-sm" />
                  <span>Apply &amp; Return to Editor</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {diffOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setDiffOpen(false)}
        >
          <div
            className="w-full max-w-xl bg-surface-container-lowest rounded-2xl shadow-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-headline font-bold text-lg text-on-surface">Version Diff — {selectedPrompt.id}</h2>
                <p className="text-xs text-on-surface-variant">Comparing {selectedPrompt.version} against previous sealed revision</p>
              </div>
              <button
                aria-label="Close diff modal"
                className="w-8 h-8 rounded-full bg-surface-container flex items-center justify-center text-muted-foreground hover:text-on-surface"
                type="button"
                onClick={() => setDiffOpen(false)}
              >
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>
            <div className="rounded-xl bg-surface-container-low p-4 font-mono text-[11px] space-y-2">
              <div className="text-error">- Always output confidence scores in freeform prose.</div>
              <div className="text-primary">+ Always output structured reasoning, confidence scores (0-100%), and reference SEC Rule 17a-4.</div>
              <div className="text-on-surface-variant">Last updated: {selectedPrompt.updatedAt} · Tenant: {selectedTenant}</div>
            </div>
            <div className="flex justify-end">
              <button
                className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold"
                type="button"
                onClick={() => setDiffOpen(false)}
              >
                Close Diff
              </button>
            </div>
          </div>
        </div>
      )}

      {importOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setImportOpen(false)}
        >
          <div
            className="w-full max-w-xl bg-surface-container-lowest rounded-2xl shadow-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-headline font-bold text-lg text-on-surface">Import JSON Prompt Bundle</h2>
              <button
                aria-label="Close import modal"
                className="w-8 h-8 rounded-full bg-surface-container flex items-center justify-center text-muted-foreground hover:text-on-surface"
                type="button"
                onClick={() => setImportOpen(false)}
              >
                <PortalIcon name="close" className="text-[18px]" />
              </button>
            </div>
            <textarea
              className="w-full h-56 p-3 rounded-xl bg-surface-container font-mono text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
              value={importJsonText}
              onChange={(e) => setImportJsonText(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <button
                className="px-4 py-2 rounded-xl bg-surface-container text-on-surface text-xs font-semibold"
                type="button"
                onClick={() => setImportOpen(false)}
              >
                Cancel
              </button>
              <button
                className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold"
                type="button"
                onClick={handleImportBundle}
              >
                Import Bundle
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
