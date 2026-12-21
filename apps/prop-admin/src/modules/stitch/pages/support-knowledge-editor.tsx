"use client";

import * as React from "react";
import { PortalIcon } from "@/components/stitch/stitch";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { usePlatform } from "@/lib/platform/platform-context";

interface LinkedArticle {
  id: string;
  title: string;
}

const INITIAL_TAGS = [
  "#drawdown",
  "#trailing-risk",
  "#rule-4.2",
  "#gap-slippage",
  "#ld4-bridge",
];

const INITIAL_LINKS: LinkedArticle[] = [
  {
    id: "#KB-1028",
    title: "Weekend holding policy and overnight swap rates (#KB-1028)",
  },
  {
    id: "#KB-1015",
    title: "Resolving 'Off Quotes' and bridge connection timeout (#KB-1015)",
  },
];

const INITIAL_BODY =
  "## Overview & High-Water Mark Calculation\n\nIn all TerraDesk funded evaluation tiers, the **Maximum Trailing Drawdown** recalibrates in real-time at the close of every tick against the account's historical peak equity.\n\n### The Standard Trailing Formula\n`Drawdown Floor = Peak Equity - Max Permitted Loss ($8,000 for 100k Pro)`\n\n> **Prop Rule 4.2 Note:** Once your account equity surpasses the initial starting balance plus the trailing buffer, the trailing floor locks permanently at the starting balance ($100,000.00). This protects trader gains and ceases further upward trailing.\n\n### Handling Weekend & News Market Gaps\nWhen an economic release (such as US Non-Farm Payrolls or CPI) creates a price discontinuity, trades filled with negative slippage through liquidity providers at Equinix LD4 are audited against the top-of-book depth. If an anomalous tick spike exceeds 2.5 pips of interbank spread, the desk automated guard pauses liquidation and routes the incident to tier-2 review.\n\n### Required Action for Disputed Drawdowns\nTraders believing a gap event incorrectly flagged their account should reference {{article:bridge-disconnection-failover}} and open a ticket under the **Trading & Execution** queue within 24 hours of session close.";

const MERGE_TOKENS = [
  { token: "{{firm.name}}", label: "Firm Display Name" },
  { token: "{{program.max_drawdown}}", label: "Challenge Max Drawdown" },
  { token: "{{program.daily_loss}}", label: "Daily Loss Limit" },
  { token: "{{article:bridge-disconnection-failover}}", label: "Bridge Failover KB Link" },
  { token: "{{support.sla_window}}", label: "Support SLA Window" },
  { token: "{{bridge.primary_dc}}", label: "Primary Bridge DC (LD4)" },
];

function slugify(value: string) {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, "")
      .trim()
      .replace(/\s+/g, "-")
      .slice(0, 72) || "untitled-article"
  );
}

export function SupportKnowledgeEditorStitchPage() {
  const { navigate } = usePlatform();

  const [title, setTitle] = React.useState(
    "How is maximum trailing drawdown calculated during market gap events?",
  );
  const [slug, setSlug] = React.useState("trailing-drawdown-market-gap-calculation");
  const [slugLocked, setSlugLocked] = React.useState(true);
  const [category, setCategory] = React.useState("Trading Rules & Execution");
  const [visibility, setVisibility] = React.useState("Public (All Visitors & Traders)");
  const [tags, setTags] = React.useState<string[]>(INITIAL_TAGS);
  const [showTagInput, setShowTagInput] = React.useState(false);
  const [newTag, setNewTag] = React.useState("");
  const [summary, setSummary] = React.useState(
    "Comprehensive breakdown of how high-water mark trailing drawdown recalculates on each tick and how market gap slippage is handled under Prop Rule 4.2.",
  );
  const [bodyMarkdown, setBodyMarkdown] = React.useState(INITIAL_BODY);
  const [linkedArticles, setLinkedArticles] = React.useState<LinkedArticle[]>(INITIAL_LINKS);
  const [showLinkInput, setShowLinkInput] = React.useState(false);
  const [newLinkTitle, setNewLinkTitle] = React.useState("");

  const [status, setStatus] = React.useState<"Draft" | "Published">("Draft");
  const [revision, setRevision] = React.useState("v2.4");
  const [dirty, setDirty] = React.useState(true);
  const [lastSavedText, setLastSavedText] = React.useState("Autosaved 14s ago");
  const [previewDevice, setPreviewDevice] = React.useState<"mobile" | "desktop">("mobile");
  const [helpfulPct, setHelpfulPct] = React.useState(98);
  const [userVote, setUserVote] = React.useState<"up" | "down" | null>(null);
  const [bookmarked, setBookmarked] = React.useState(false);
  const [previewSearch, setPreviewSearch] = React.useState("");

  const [showTokenPicker, setShowTokenPicker] = React.useState(false);
  const [showPreviewModal, setShowPreviewModal] = React.useState(false);
  const [showDeleteModal, setShowDeleteModal] = React.useState(false);
  const [deleteReason, setDeleteReason] = React.useState("");

  const bodyRef = React.useRef<HTMLTextAreaElement>(null);

  useEscapeKey(showTokenPicker, () => setShowTokenPicker(false));
  useEscapeKey(showPreviewModal, () => setShowPreviewModal(false));
  useEscapeKey(showDeleteModal, () => setShowDeleteModal(false));

  const wordCount = React.useMemo(() => {
    const trimmed = bodyMarkdown.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }, [bodyMarkdown]);

  const readMinutes = Math.max(1, Math.ceil(wordCount / 120));

  const audienceLabel = React.useMemo(() => {
    if (visibility.startsWith("Public")) return "Evaluation & Funded Traders";
    if (visibility.startsWith("Authenticated")) return "Verified Traders Only";
    return "Internal Prop Ops Staff";
  }, [visibility]);

  const markModified = () => {
    setDirty(true);
  };

  const insertSnippet = (before: string, after = "", placeholder = "text") => {
    const el = bodyRef.current;
    if (!el) {
      setBodyMarkdown((prev) => `${prev}\n${before}${placeholder}${after}`);
      markModified();
      return;
    }
    const start = el.selectionStart ?? bodyMarkdown.length;
    const end = el.selectionEnd ?? bodyMarkdown.length;
    const selected = bodyMarkdown.slice(start, end) || placeholder;
    const next =
      bodyMarkdown.slice(0, start) + before + selected + after + bodyMarkdown.slice(end);
    setBodyMarkdown(next);
    markModified();
    requestAnimationFrame(() => {
      el.focus();
      const cursorPos = start + before.length + selected.length + after.length;
      el.setSelectionRange(cursorPos, cursorPos);
    });
  };

  const bumpRevision = () => {
    const parts = revision.replace("v", "").split(".");
    const major = Number(parts[0] || 2);
    const minor = Number(parts[1] || 4) + 1;
    setRevision(`v${major}.${minor}`);
  };

  const handleSaveDraft = () => {
    if (!title.trim()) {
      toast({ title: "Title required", description: "Enter an article title before saving.", variant: "destructive" });
      return;
    }
    bumpRevision();
    setStatus("Draft");
    setDirty(false);
    setLastSavedText("Saved just now");
    recordAudit({
      action: "Save KB Draft",
      entity: "KnowledgeArticle",
      entityId: "#KB-1042",
      summary: `Saved draft revision for "${title}"`,
      module: "support",
    });
    toast({
      title: "Draft saved to WORM CMS",
      description: `${title.slice(0, 60)} (${slug}) stored safely.`,
    });
  };

  const handlePublish = () => {
    if (!title.trim() || !bodyMarkdown.trim()) {
      toast({
        title: "Missing required fields",
        description: "Both title and markdown body content are required to publish.",
        variant: "destructive",
      });
      return;
    }
    bumpRevision();
    setStatus("Published");
    setDirty(false);
    setLastSavedText("Published just now");
    setShowPreviewModal(false);
    recordAudit({
      action: "Publish KB Article",
      entity: "KnowledgeArticle",
      entityId: "#KB-1042",
      summary: `Published knowledge article "${title}" (${visibility})`,
      module: "support",
    });
    toast({
      title: "Article published to Knowledge Core",
      description: `Live at /kb/trading-rules/${slug}`,
    });
  };

  const handleConfirmDelete = () => {
    recordAudit({
      action: "Delete KB Article",
      entity: "KnowledgeArticle",
      entityId: "#KB-1042",
      summary: `Archived #KB-1042 (${title}). Reason: ${deleteReason || "Superseded by desk policy"}`,
      severity: "warning",
      module: "support",
    });
    setShowDeleteModal(false);
    toast({
      title: "Article moved to WORM Archive",
      description: "#KB-1042 removed from public Knowledge Core index.",
    });
    navigate("support-knowledge");
  };

  const handleAddTag = () => {
    const cleaned = newTag.trim().toLowerCase().replace(/\s+/g, "-");
    if (!cleaned) return;
    const formatted = cleaned.startsWith("#") ? cleaned : `#${cleaned}`;
    if (!tags.includes(formatted)) {
      setTags((prev) => [...prev, formatted]);
      markModified();
    }
    setNewTag("");
    setShowTagInput(false);
  };

  const handleAddLink = () => {
    const cleaned = newLinkTitle.trim();
    if (!cleaned) return;
    const nextId = `#KB-${1050 + linkedArticles.length}`;
    setLinkedArticles((prev) => [
      ...prev,
      { id: nextId, title: cleaned.includes("#KB-") ? cleaned : `${cleaned} (${nextId})` },
    ]);
    setNewLinkTitle("");
    setShowLinkInput(false);
    markModified();
  };

  const previewLines = React.useMemo(() => {
    const lines = bodyMarkdown
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    if (!previewSearch.trim()) return lines;
    const q = previewSearch.toLowerCase();
    return lines.filter((l) => l.toLowerCase().includes(q));
  }, [bodyMarkdown, previewSearch]);

  const handleVote = (vote: "up" | "down") => {
    if (userVote === vote) return;
    setUserVote(vote);
    setHelpfulPct((prev) => (vote === "up" ? Math.min(100, prev + 1) : Math.max(0, prev - 2)));
    toast({
      title: vote === "up" ? "Positive feedback recorded" : "Feedback logged for editor",
      description: "Preview feedback simulation updated.",
    });
  };

  return (
    <>
      <div className="flex flex-col w-full">
        <section className="w-full bg-surface-container-low px-8 py-3.5 flex flex-wrap items-center justify-between gap-4 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
            <button
              className="hover:text-primary transition-colors cursor-pointer uppercase"
              type="button"
              onClick={() => navigate("overview")}
            >
              Operations
            </button>
            <span className="text-muted-foreground/60 font-normal">/</span>
            <button
              className="hover:text-primary transition-colors cursor-pointer uppercase"
              type="button"
              onClick={() => navigate("support")}
            >
              Support &amp; Helpdesk
            </button>
            <span className="text-muted-foreground/60 font-normal">/</span>
            <button
              className="hover:text-primary transition-colors cursor-pointer uppercase"
              type="button"
              onClick={() => navigate("support-knowledge")}
            >
              Knowledge Base
            </button>
            <span className="text-muted-foreground/60 font-normal">/</span>
            <span className="text-primary font-bold">Article Editor (#KB-1042)</span>
          </div>
          <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-surface-container text-xs font-mono text-on-surface-variant">
            <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
            <span className="font-semibold text-primary">CMS SYNC: Active</span>
            <span className="text-muted-foreground/60">·</span>
            <span>{lastSavedText}</span>
            <span className="text-muted-foreground/60">·</span>
            <span className="text-tertiary font-medium">Revision {revision}</span>
            <span className="text-muted-foreground/60">·</span>
            <span>Node: LND-PROD-01 (12ms)</span>
            <span className="text-muted-foreground/60">·</span>
            <span className="px-1.5 py-0.5 rounded bg-surface-container-high text-[10px] uppercase font-bold text-muted-foreground">
              WORM Compliant
            </span>
          </div>
        </section>

        <div className="p-8 space-y-8 max-w-7xl mx-auto w-full">
          <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 pb-2">
            <div className="space-y-2">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-primary-container/30 text-primary flex items-center justify-center shadow-sm">
                  <PortalIcon name="description" className="text-2xl" />
                </div>
                <div>
                  <div className="flex items-center gap-3 flex-wrap">
                    <h1 className="font-headline font-bold text-2xl lg:text-3xl text-on-surface tracking-tight">
                      Article Editor
                    </h1>
                    <span
                      className={`px-2.5 py-1 rounded-full text-xs font-semibold flex items-center gap-1.5 shadow-sm ${
                        status === "Published" && !dirty
                          ? "bg-primary-fixed text-primary-foreground-fixed"
                          : "bg-tertiary-fixed text-on-tertiary-fixed"
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          status === "Published" && !dirty ? "bg-primary" : "bg-tertiary"
                        }`}
                      ></span>
                      {status} ({revision} {dirty ? "Unsaved Changes" : "Synced"})
                    </span>
                    <span className="text-xs text-muted-foreground font-medium">
                      Author: <strong className="text-on-surface">Marcus Vance</strong> (Desk Lead)
                    </span>
                  </div>
                  <p className="text-sm text-on-surface-variant mt-1">
                    Author, preview, and govern institutional knowledge base articles, trader
                    runbooks, and platform dispute FAQs.
                  </p>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <button
                className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-surface-container hover:bg-error-container hover:text-destructive-foreground-container text-muted-foreground text-xs font-semibold transition-all"
                type="button"
                onClick={() => setShowDeleteModal(true)}
              >
                <PortalIcon name="delete" className="text-base" />
                Delete
              </button>
              <button
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-surface-container-high text-on-surface hover:bg-surface-container-highest text-xs font-semibold transition-all shadow-sm"
                type="button"
                onClick={handleSaveDraft}
              >
                <PortalIcon name="save" className="text-base" />
                Save Draft
              </button>
              <button
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-secondary-container text-on-secondary-container hover:bg-secondary-fixed text-xs font-semibold transition-all"
                type="button"
                onClick={() => setShowPreviewModal(true)}
              >
                <PortalIcon name="visibility" className="text-base" />
                Preview (Full)
              </button>
              <button
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground hover:opacity-95 font-semibold text-xs tracking-wide shadow-md transition-all"
                type="button"
                onClick={handlePublish}
              >
                <span>Publish Article</span>
                <PortalIcon name="arrow_forward" className="text-base" />
              </button>
            </div>
          </header>

          <div className="grid lg:grid-cols-2 gap-8 items-start">
            <div className="bg-surface-container-lowest rounded-2xl p-6 sm:p-7 shadow-sm space-y-7">
              <div className="space-y-5">
                <div className="flex items-center justify-between pb-2 border-b border-surface-container">
                  <h2 className="font-headline font-bold text-lg text-on-surface flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-primary"></span>
                    Core Article Identity
                  </h2>
                  <span className="text-[11px] font-mono text-muted-foreground uppercase tracking-wider">
                    SEC Tier-1 Doc
                  </span>
                </div>

                <div className="space-y-1.5">
                  <label
                    className="text-xs font-bold text-on-surface uppercase tracking-wider flex items-center justify-between"
                    htmlFor="article-title"
                  >
                    <span>
                      Article Title <span className="text-error">*</span>
                    </span>
                    <span className="text-[11px] font-normal text-muted-foreground">Unique Slug Key</span>
                  </label>
                  <input
                    className="w-full px-4 py-3 rounded-xl bg-surface-container text-sm font-semibold text-on-surface focus:outline-none focus:ring-2 focus:ring-primary shadow-inner"
                    id="article-title"
                    type="text"
                    value={title}
                    onChange={(e) => {
                      const val = e.target.value;
                      setTitle(val);
                      if (!slugLocked) setSlug(slugify(val));
                      markModified();
                    }}
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    className="text-xs font-bold text-on-surface uppercase tracking-wider flex items-center gap-1.5"
                    htmlFor="article-slug"
                  >
                    <PortalIcon name="link" className="text-sm text-muted-foreground" />
                    <span>Canonical Permalink Slug</span>
                  </label>
                  <div className="flex items-center rounded-xl bg-surface-container px-3.5 py-2.5 text-xs text-muted-foreground font-mono focus-within:ring-2 focus-within:ring-primary">
                    <span className="text-primary font-bold pe-1">/kb/trading-rules/</span>
                    <input
                      className="bg-transparent text-on-surface font-mono flex-1 outline-none text-xs"
                      id="article-slug"
                      type="text"
                      readOnly={slugLocked}
                      value={slug}
                      onChange={(e) => {
                        setSlug(e.target.value);
                        markModified();
                      }}
                    />
                    <button
                      className="p-1 rounded hover:bg-surface-container-high text-muted-foreground hover:text-primary transition-colors"
                      title={slugLocked ? "Unlock permalink slug" : "Lock permalink slug"}
                      type="button"
                      onClick={() => {
                        setSlugLocked((v) => !v);
                        toast({
                          title: slugLocked ? "Permalink unlocked" : "Permalink locked",
                          description: slugLocked
                            ? "You can now edit the canonical URL slug."
                            : "Slug locked against accidental URL drift.",
                        });
                      }}
                    >
                      <PortalIcon name={slugLocked ? "lock" : "lock_open"} className="text-sm" />
                    </button>
                  </div>
                  <p className="text-[11px] text-muted-foreground flex items-center gap-1">
                    <PortalIcon name="info" className="text-xs" />
                    Permalinks are preserved across revisions &amp; audited for broker compliance.
                  </p>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label
                      className="text-xs font-bold text-on-surface uppercase tracking-wider"
                      htmlFor="category-select"
                    >
                      Category
                    </label>
                    <div className="relative">
                      <select
                        className="w-full appearance-none px-4 py-2.5 rounded-xl bg-surface-container text-xs font-semibold text-on-surface focus:outline-none focus:ring-2 focus:ring-primary pe-9"
                        id="category-select"
                        value={category}
                        onChange={(e) => {
                          setCategory(e.target.value);
                          markModified();
                        }}
                      >
                        <option>Getting Started</option>
                        <option>Trading Rules &amp; Execution</option>
                        <option>Payouts &amp; Crypto</option>
                        <option>Account &amp; Security</option>
                        <option>Technical &amp; Bridge</option>
                        <option>Billing &amp; Invoices</option>
                      </select>
                      <PortalIcon
                        name="expand_more"
                        className="absolute end-3 top-2.5 pointer-events-none text-base text-muted-foreground"
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label
                      className="text-xs font-bold text-on-surface uppercase tracking-wider"
                      htmlFor="visibility-select"
                    >
                      Access &amp; Visibility
                    </label>
                    <div className="relative">
                      <select
                        className="w-full appearance-none px-4 py-2.5 rounded-xl bg-surface-container text-xs font-semibold text-on-surface focus:outline-none focus:ring-2 focus:ring-primary pe-9"
                        id="visibility-select"
                        value={visibility}
                        onChange={(e) => {
                          setVisibility(e.target.value);
                          markModified();
                        }}
                      >
                        <option>Public (All Visitors &amp; Traders)</option>
                        <option>Authenticated Traders Only</option>
                        <option>Internal / Staff Only</option>
                      </select>
                      <PortalIcon
                        name="expand_more"
                        className="absolute end-3 top-2.5 pointer-events-none text-base text-muted-foreground"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold text-on-surface uppercase tracking-wider">
                    Search &amp; Algorithmic Tags
                  </label>
                  <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-surface-container-low min-h-12">
                    {tags.map((tag, idx) => (
                      <span
                        key={tag}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold ${
                          idx === 2
                            ? "bg-primary-fixed text-primary-foreground-fixed-variant"
                            : "bg-surface-container-highest text-on-surface"
                        }`}
                      >
                        {tag}
                        <button
                          aria-label={`Remove ${tag}`}
                          className="hover:text-error transition-colors"
                          type="button"
                          onClick={() => {
                            setTags((prev) => prev.filter((t) => t !== tag));
                            markModified();
                          }}
                        >
                          <PortalIcon name="close" className="text-[14px]" />
                        </button>
                      </span>
                    ))}
                    {showTagInput ? (
                      <div className="inline-flex items-center gap-1">
                        <input
                          autoFocus
                          className="px-2.5 py-1 rounded-lg bg-surface-container text-xs text-on-surface outline-none focus:ring-1 focus:ring-primary w-32"
                          placeholder="new-tag"
                          type="text"
                          value={newTag}
                          onChange={(e) => setNewTag(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleAddTag();
                            } else if (e.key === "Escape") {
                              setShowTagInput(false);
                            }
                          }}
                        />
                        <button
                          className="px-2 py-1 rounded-lg bg-primary text-primary-foreground text-xs font-semibold"
                          type="button"
                          onClick={handleAddTag}
                        >
                          Add
                        </button>
                      </div>
                    ) : (
                      <button
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-container text-xs font-semibold text-primary hover:bg-primary hover:text-primary-foreground transition-all"
                        type="button"
                        onClick={() => setShowTagInput(true)}
                      >
                        <PortalIcon name="add" className="text-sm" />
                        Add Tag
                      </button>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      className="text-xs font-bold text-on-surface uppercase tracking-wider"
                      htmlFor="article-summary"
                    >
                      Search Excerpt &amp; Meta Description
                    </label>
                    <span
                      className={`text-[11px] font-mono font-medium ${
                        summary.length > 200 ? "text-error" : "text-muted-foreground"
                      }`}
                    >
                      {summary.length}/200 chars
                    </span>
                  </div>
                  <textarea
                    className="w-full px-4 py-2.5 rounded-xl bg-surface-container text-xs text-on-surface leading-relaxed focus:outline-none focus:ring-2 focus:ring-primary shadow-inner"
                    id="article-summary"
                    rows={2}
                    value={summary}
                    onChange={(e) => {
                      setSummary(e.target.value);
                      markModified();
                    }}
                  />
                </div>
              </div>

              <div className="space-y-3 pt-2">
                <div className="flex items-center justify-between">
                  <label
                    className="text-xs font-bold text-on-surface uppercase tracking-wider flex items-center gap-1.5"
                    htmlFor="article-body"
                  >
                    <PortalIcon name="edit_document" className="text-sm text-primary" />
                    Article Body Content (Markdown &amp; Merge-Tokens Supported)
                  </label>
                  <span className="text-[11px] font-medium text-primary bg-primary/10 px-2 py-0.5 rounded-md">
                    Live Sync Active
                  </span>
                </div>

                <div className="relative flex flex-wrap items-center gap-1 p-1.5 rounded-xl bg-surface-container text-on-surface-variant">
                  <button
                    className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-surface-container-high transition-colors font-bold text-xs"
                    title="Bold"
                    type="button"
                    onClick={() => insertSnippet("**", "**", "bold text")}
                  >
                    B
                  </button>
                  <button
                    className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-surface-container-high transition-colors italic text-xs"
                    title="Italic"
                    type="button"
                    onClick={() => insertSnippet("_", "_", "italic text")}
                  >
                    I
                  </button>
                  <button
                    className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-surface-container-high transition-colors line-through text-xs"
                    title="Strikethrough"
                    type="button"
                    onClick={() => insertSnippet("~~", "~~", "strikethrough")}
                  >
                    S
                  </button>
                  <span className="h-4 w-px bg-border/40 mx-0.5"></span>
                  <button
                    className="px-2 h-8 rounded-lg flex items-center justify-center hover:bg-surface-container-high transition-colors font-headline font-bold text-xs"
                    title="H2 Heading"
                    type="button"
                    onClick={() => insertSnippet("\n## ", "", "Section Heading")}
                  >
                    H2
                  </button>
                  <button
                    className="px-2 h-8 rounded-lg flex items-center justify-center hover:bg-surface-container-high transition-colors font-headline font-semibold text-xs"
                    title="H3 Heading"
                    type="button"
                    onClick={() => insertSnippet("\n### ", "", "Subsection")}
                  >
                    H3
                  </button>
                  <span className="h-4 w-px bg-border/40 mx-0.5"></span>
                  <button
                    className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-surface-container-high transition-colors"
                    title="Bullet List"
                    type="button"
                    onClick={() => insertSnippet("\n- ", "", "List item")}
                  >
                    <PortalIcon name="format_list_bulleted" className="text-sm" />
                  </button>
                  <button
                    className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-surface-container-high transition-colors"
                    title="Numbered List"
                    type="button"
                    onClick={() => insertSnippet("\n1. ", "", "Step one")}
                  >
                    <PortalIcon name="format_list_numbered" className="text-sm" />
                  </button>
                  <button
                    className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-surface-container-high transition-colors"
                    title="Code Block"
                    type="button"
                    onClick={() => insertSnippet("`", "`", "Drawdown Formula")}
                  >
                    <PortalIcon name="code" className="text-sm" />
                  </button>
                  <button
                    className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-surface-container-high transition-colors"
                    title="Blockquote"
                    type="button"
                    onClick={() => insertSnippet("\n> **Prop Rule Note:** ", "", "Guidance")}
                  >
                    <PortalIcon name="format_quote" className="text-sm" />
                  </button>
                  <button
                    className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-surface-container-high transition-colors"
                    title="Insert Link"
                    type="button"
                    onClick={() => insertSnippet("[", "](https://kb.terradesk.internal)", "Rule Reference")}
                  >
                    <PortalIcon name="link" className="text-sm" />
                  </button>
                  <button
                    className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-surface-container-high transition-colors"
                    title="Embed Image"
                    type="button"
                    onClick={() => insertSnippet("\n![", "](https://cdn.terradesk.internal/diagrams/trailing-floor.png)", "Drawdown Diagram")}
                  >
                    <PortalIcon name="image" className="text-sm" />
                  </button>
                  <button
                    className="ms-auto flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-tertiary-container/30 text-on-tertiary-container text-xs font-bold hover:bg-tertiary-container/50 transition-colors"
                    type="button"
                    onClick={() => setShowTokenPicker((v) => !v)}
                  >
                    <PortalIcon name="data_object" className="text-sm" />
                    &#123; &#125; Insert Token
                  </button>
                </div>

                {showTokenPicker && (
                  <div className="p-3 rounded-xl bg-surface-container-high border border-border/40 space-y-2">
                    <div className="flex items-center justify-between text-xs font-bold text-on-surface">
                      <span>Insert Dynamic Merge Token</span>
                      <button
                        className="text-muted-foreground hover:text-on-surface"
                        type="button"
                        onClick={() => setShowTokenPicker(false)}
                      >
                        <PortalIcon name="close" className="text-sm" />
                      </button>
                    </div>
                    <div className="grid sm:grid-cols-2 gap-1.5">
                      {MERGE_TOKENS.map((item) => (
                        <button
                          key={item.token}
                          className="text-start p-2 rounded-lg bg-surface-container-lowest hover:bg-primary/10 transition-colors"
                          type="button"
                          onClick={() => {
                            insertSnippet(item.token, "", "");
                            setShowTokenPicker(false);
                          }}
                        >
                          <div className="font-mono text-[11px] font-bold text-primary">
                            {item.token}
                          </div>
                          <div className="text-[10px] text-muted-foreground">{item.label}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <textarea
                  ref={bodyRef}
                  className="w-full p-4 rounded-xl bg-surface-container font-mono text-xs text-on-surface leading-relaxed focus:outline-none focus:ring-2 focus:ring-primary shadow-inner selection:bg-primary-fixed selection:text-primary-foreground-fixed"
                  id="article-body"
                  rows={16}
                  value={bodyMarkdown}
                  onChange={(e) => {
                    setBodyMarkdown(e.target.value);
                    markModified();
                  }}
                />
              </div>

              <div className="space-y-4 pt-4 border-t border-surface-container">
                <div className="space-y-2">
                  <span className="text-xs font-bold text-on-surface uppercase tracking-wider block">
                    Cross-Linked Knowledge Nodes
                  </span>
                  <div className="space-y-2">
                    {linkedArticles.map((article) => (
                      <div
                        key={article.id}
                        className="flex items-center justify-between p-2.5 rounded-xl bg-surface-container text-xs"
                      >
                        <span className="flex items-center gap-2 font-medium text-on-surface">
                          <PortalIcon name="link" className="text-sm text-primary" />
                          {article.title}
                        </span>
                        <button
                          aria-label={`Unlink ${article.id}`}
                          className="text-muted-foreground hover:text-error transition-colors"
                          type="button"
                          onClick={() => {
                            setLinkedArticles((prev) => prev.filter((a) => a.id !== article.id));
                            markModified();
                          }}
                        >
                          <PortalIcon name="remove_circle_outline" className="text-sm" />
                        </button>
                      </div>
                    ))}
                    {showLinkInput ? (
                      <div className="flex items-center gap-2">
                        <input
                          autoFocus
                          className="flex-1 px-3 py-1.5 rounded-lg bg-surface-container text-xs text-on-surface outline-none focus:ring-1 focus:ring-primary"
                          placeholder="Related article title..."
                          type="text"
                          value={newLinkTitle}
                          onChange={(e) => setNewLinkTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleAddLink();
                            } else if (e.key === "Escape") {
                              setShowLinkInput(false);
                            }
                          }}
                        />
                        <button
                          className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold"
                          type="button"
                          onClick={handleAddLink}
                        >
                          Link
                        </button>
                        <button
                          className="px-2 py-1.5 rounded-lg text-xs text-muted-foreground hover:text-on-surface"
                          type="button"
                          onClick={() => setShowLinkInput(false)}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-primary hover:bg-surface-container transition-all"
                        type="button"
                        onClick={() => setShowLinkInput(true)}
                      >
                        <PortalIcon name="add_link" className="text-sm" />
                        + Link Related Article
                      </button>
                    )}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-surface-container flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground font-medium">
                  <div className="flex items-center gap-4">
                    <span>
                      Words: <strong className="text-on-surface">{wordCount}</strong>
                    </span>
                    <span>·</span>
                    <span>
                      Estimated Read Time:{" "}
                      <strong className="text-on-surface">{readMinutes} mins</strong>
                    </span>
                  </div>
                  <div className="text-[11px] px-2.5 py-0.5 rounded-full bg-surface-container-high text-on-surface-variant font-semibold">
                    Audience: {audienceLabel}
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-6">
              <div className="flex items-center justify-between bg-surface-container-lowest p-4 rounded-2xl shadow-sm">
                <div className="flex items-center gap-2">
                  <PortalIcon name="devices" className="text-primary text-xl" />
                  <span className="font-headline font-bold text-sm text-on-surface">
                    Trader Experience Live Preview
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex items-center bg-surface-container p-1 rounded-xl">
                    <button
                      className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs transition-all ${
                        previewDevice === "mobile"
                          ? "font-bold bg-primary text-primary-foreground shadow-sm"
                          : "font-medium text-muted-foreground hover:text-on-surface"
                      }`}
                      type="button"
                      onClick={() => setPreviewDevice("mobile")}
                    >
                      <PortalIcon name="smartphone" className="text-sm" />
                      Mobile App
                    </button>
                    <button
                      className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs transition-all ${
                        previewDevice === "desktop"
                          ? "font-bold bg-primary text-primary-foreground shadow-sm"
                          : "font-medium text-muted-foreground hover:text-on-surface"
                      }`}
                      type="button"
                      onClick={() => setPreviewDevice("desktop")}
                    >
                      <PortalIcon name="laptop_mac" className="text-sm" />
                      Desktop Web
                    </button>
                  </div>
                  <button
                    className="w-8 h-8 rounded-xl bg-surface-container flex items-center justify-center text-muted-foreground hover:text-on-surface transition-colors"
                    title="Refresh Live Mirror"
                    type="button"
                    onClick={() => {
                      setPreviewSearch("");
                      toast({ title: "Live mirror refreshed", description: `Synced ${wordCount} words in ${previewDevice} view.` });
                    }}
                  >
                    <PortalIcon name="cached" className="text-base" />
                  </button>
                </div>
              </div>

              <div className="w-full flex justify-center py-2">
                <div
                  className={`w-full transition-all shadow-2xl relative ${
                    previewDevice === "mobile"
                      ? "max-w-[390px] rounded-[44px] p-3.5 bg-inverse-surface"
                      : "max-w-full rounded-2xl p-2 bg-surface-container-high"
                  }`}
                >
                  <div
                    className={`bg-background overflow-hidden flex flex-col text-on-surface shadow-inner overflow-y-auto ${
                      previewDevice === "mobile"
                        ? "rounded-[34px] min-h-[680px] max-h-[720px]"
                        : "rounded-xl min-h-[600px] max-h-[720px]"
                    }`}
                  >
                    {previewDevice === "mobile" && (
                      <div className="px-6 pt-3 pb-2 flex items-center justify-between text-xs font-semibold text-on-surface select-none">
                        <span className="font-mono text-[11px]">09:41</span>
                        <div className="w-20 h-4 bg-inverse-surface rounded-full mx-auto -mt-1"></div>
                        <div className="flex items-center gap-1 text-[11px]">
                          <PortalIcon name="signal_cellular_alt" className="text-xs" />
                          <PortalIcon name="wifi" className="text-xs" />
                          <PortalIcon name="battery_full" className="text-xs" />
                        </div>
                      </div>
                    )}
                    <div className="px-5 py-3 flex items-center justify-between border-b border-surface-container">
                      <div className="flex items-center gap-2">
                        <button
                          aria-label="Back to Knowledge Base"
                          className="text-on-surface hover:text-primary"
                          type="button"
                          onClick={() => navigate("support-knowledge")}
                        >
                          <PortalIcon name="arrow_back" className="text-lg" />
                        </button>
                        <div className="w-6 h-6 rounded-lg bg-primary flex items-center justify-center text-primary-foreground text-xs font-bold">
                          T
                        </div>
                        <span className="font-headline font-bold text-xs tracking-tight text-on-surface">
                          Knowledge Core
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <input
                          aria-label="Filter preview content"
                          className="w-24 px-2 py-0.5 rounded bg-surface-container text-[11px] text-on-surface outline-none"
                          placeholder="Find..."
                          type="text"
                          value={previewSearch}
                          onChange={(e) => setPreviewSearch(e.target.value)}
                        />
                        <button
                          aria-label="Toggle bookmark"
                          className={bookmarked ? "text-primary" : "hover:text-on-surface"}
                          type="button"
                          onClick={() => setBookmarked((b) => !b)}
                        >
                          <PortalIcon name={bookmarked ? "bookmark" : "bookmark_border"} className="text-lg" />
                        </button>
                      </div>
                    </div>

                    <div className="p-5 space-y-4 flex-1">
                      <div className="space-y-2">
                        <span className="inline-block px-2.5 py-1 rounded-md text-[10px] font-bold tracking-wider uppercase bg-primary-fixed text-primary-foreground-fixed-variant">
                          {category}
                        </span>
                        <h1 className="font-headline font-bold text-lg text-on-surface leading-snug">
                          {title || "Untitled Article"}
                        </h1>
                        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                          <span>{readMinutes} min read</span>
                          <span>•</span>
                          <span className="text-primary font-semibold">
                            {status === "Published" ? "Published Live" : "Draft Preview"}
                          </span>
                          <span>•</span>
                          <span>By Risk Desk</span>
                        </div>
                      </div>

                      <div className="p-3.5 rounded-xl bg-surface-container-high space-y-1.5 shadow-sm">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-tertiary">
                          <PortalIcon name="speed" className="text-sm" />
                          Executive Summary
                        </div>
                        <p className="text-xs text-on-surface-variant leading-relaxed">
                          {summary}
                        </p>
                      </div>

                      <div className="space-y-2.5">
                        {previewLines.slice(0, 6).map((line, i) => {
                          if (line.startsWith("## ")) {
                            return (
                              <h2 key={i} className="font-headline font-bold text-sm text-on-surface">
                                {line.replace(/^##\s+/, "")}
                              </h2>
                            );
                          }
                          if (line.startsWith("### ")) {
                            return (
                              <h3 key={i} className="font-headline font-bold text-xs text-primary">
                                {line.replace(/^###\s+/, "")}
                              </h3>
                            );
                          }
                          if (line.startsWith(">")) {
                            return (
                              <div
                                key={i}
                                className="p-3 rounded-xl bg-tertiary-fixed text-on-tertiary-fixed text-[11px] leading-relaxed shadow-sm"
                              >
                                {line.replace(/^>\s*/, "").replace(/\*\*/g, "")}
                              </div>
                            );
                          }
                          if (line.startsWith("`") && line.endsWith("`")) {
                            return (
                              <div
                                key={i}
                                className="p-3 rounded-xl bg-surface-container-highest font-mono text-[11px] text-on-surface"
                              >
                                <span className="text-muted-foreground block text-[9px] uppercase font-bold tracking-wider mb-1">
                                  Formula / Rule Block
                                </span>
                                {line.slice(1, -1)}
                              </div>
                            );
                          }
                          return (
                            <p key={i} className="text-[11px] text-on-surface-variant leading-relaxed">
                              {line.replace(/\*\*/g, "")}
                            </p>
                          );
                        })}
                      </div>

                      {linkedArticles.length > 0 && (
                        <div className="p-3 rounded-xl bg-surface-container-low space-y-1">
                          <div className="text-[10px] font-bold uppercase text-muted-foreground">
                            Related Guides
                          </div>
                          {linkedArticles.map((link) => (
                            <div key={link.id} className="text-[11px] text-primary font-medium">
                              • {link.title}
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="pt-4 border-t border-surface-container space-y-3">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-on-surface">
                            Was this article helpful?
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                                userVote === "up"
                                  ? "bg-primary text-primary-foreground"
                                  : "bg-surface-container hover:bg-primary-fixed hover:text-primary-foreground-fixed"
                              }`}
                              type="button"
                              onClick={() => handleVote("up")}
                            >
                              👍 {helpfulPct}%
                            </button>
                            <button
                              className={`px-2.5 py-1 rounded-lg text-xs transition-colors ${
                                userVote === "down"
                                  ? "bg-error text-destructive-foreground"
                                  : "bg-surface-container hover:bg-error-container hover:text-destructive-foreground-container"
                              }`}
                              type="button"
                              onClick={() => handleVote("down")}
                            >
                              👎
                            </button>
                          </div>
                        </div>
                        <button
                          className="w-full py-2.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-xs font-bold text-primary flex items-center justify-center gap-1.5 transition-colors"
                          type="button"
                          onClick={() => navigate("support-contact")}
                        >
                          <PortalIcon name="support_agent" className="text-sm" />
                          Have questions? Open Support Ticket
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-surface-container-lowest p-4 rounded-2xl shadow-sm text-xs text-muted-foreground space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-on-surface uppercase tracking-wider text-[11px]">
                    Rendering Engine Target
                  </span>
                  <span className="font-mono text-primary font-semibold">WebKit / Blink Core</span>
                </div>
                <p className="text-[11px] leading-relaxed">
                  Viewport: <strong className="text-on-surface">iOS Safari 17.4 / Android Chrome 124</strong> ·
                  Responsive Container: <span className="text-primary font-semibold">Validated</span> ·
                  Dynamic Tokens: <span className="text-primary font-semibold">Active</span> ·
                  SEO Canonical Tag: <span className="text-primary font-semibold">/kb/trading-rules/{slug}</span>
                </p>
              </div>
            </div>
          </div>

          <footer className="mt-8 pt-6 pb-4 border-t border-surface-container text-center lg:text-start flex flex-col lg:flex-row items-center justify-between gap-4 text-xs text-muted-foreground">
            <div className="flex items-center gap-3">
              <PortalIcon name="verified_user" className="text-primary text-xl" />
              <div>
                <p className="font-semibold text-on-surface">
                  SEC Rule 17a-4 &amp; FINRA Rule 4511 Knowledge Governance System
                </p>
                <p className="text-[11px] font-mono text-muted-foreground">
                  SHA-256 Hash: 0x9f18a24c88e7b9921c54ef02da19f18e2023d8c1042 · Storage: Immutable WORM CMS Vault
                </p>
              </div>
            </div>
            <div className="text-[11px] font-medium bg-surface-container px-3 py-1.5 rounded-xl">
              Desk Head Sign-off Required prior to Public CDN Invalidation
            </div>
          </footer>
        </div>
      </div>

      {showPreviewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="w-full max-w-3xl max-h-[90vh] bg-surface-container-lowest rounded-2xl shadow-2xl border border-border flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-surface-container flex items-center justify-between">
              <div>
                <span className="text-[11px] font-mono uppercase text-primary font-bold">
                  Full-Screen Trader Portal Preview · {visibility}
                </span>
                <h2 className="font-headline font-bold text-xl text-on-surface mt-0.5">{title}</h2>
              </div>
              <button
                className="p-2 rounded-lg text-muted-foreground hover:text-on-surface hover:bg-surface-container"
                type="button"
                onClick={() => setShowPreviewModal(false)}
              >
                <PortalIcon name="close" className="text-lg" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="px-2.5 py-1 rounded-md bg-primary-fixed text-primary-foreground-fixed-variant font-bold uppercase text-[10px]">
                  {category}
                </span>
                {tags.map((t) => (
                  <span key={t} className="px-2 py-0.5 rounded bg-surface-container text-muted-foreground font-mono text-[11px]">
                    {t}
                  </span>
                ))}
              </div>
              <p className="text-sm text-on-surface-variant italic bg-surface-container-low p-3 rounded-xl">
                {summary}
              </p>
              <div className="whitespace-pre-wrap font-body text-sm text-on-surface leading-relaxed">
                {bodyMarkdown}
              </div>
            </div>
            <div className="px-6 py-4 border-t border-surface-container flex items-center justify-end gap-3 bg-surface-container-low">
              <button
                className="px-4 py-2 rounded-xl bg-surface-container text-xs font-semibold text-on-surface"
                type="button"
                onClick={() => setShowPreviewModal(false)}
              >
                Back to Editor
              </button>
              <button
                className="px-5 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold"
                type="button"
                onClick={handlePublish}
              >
                Publish Now
              </button>
            </div>
          </div>
        </div>
      )}

      {showDeleteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="w-full max-w-md bg-surface-container-lowest rounded-2xl shadow-2xl border border-border p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-error-container text-destructive-foreground-container">
                <PortalIcon name="delete_forever" className="text-xl" />
              </div>
              <div>
                <h2 className="font-headline font-bold text-lg text-on-surface">
                  Archive Knowledge Article?
                </h2>
                <p className="text-xs text-on-surface-variant mt-1">
                  #KB-1042 will be unpublished and archived to the SEC 17a-4 WORM retention vault.
                </p>
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-on-surface" htmlFor="kb-delete-reason">
                Audit Reason
              </label>
              <textarea
                className="w-full px-3 py-2 rounded-xl bg-surface-container text-xs text-on-surface outline-none focus:ring-2 focus:ring-error"
                id="kb-delete-reason"
                placeholder="Reason for archiving..."
                rows={2}
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                className="px-4 py-2 rounded-xl bg-surface-container text-xs font-semibold text-on-surface"
                type="button"
                onClick={() => setShowDeleteModal(false)}
              >
                Cancel
              </button>
              <button
                className="px-4 py-2 rounded-xl bg-error text-destructive-foreground text-xs font-semibold"
                type="button"
                onClick={handleConfirmDelete}
              >
                Confirm Archive
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
