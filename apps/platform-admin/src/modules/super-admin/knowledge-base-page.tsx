"use client";

import { useEffect, useMemo, useState } from "react";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { Page, PageContent } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { DrawerReadOnlyNotice } from "@/components/platform/drawer-parts";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  BookOpen,
  Search,
  Plus,
  Clock,
  Users,
  MessageSquare,
  CheckCircle2,
  Edit2,
  Download,
  Sparkles,
  Lock,
} from "lucide-react";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import { recordAudit } from "@/lib/platform/console-store";
import { toast } from "@/hooks/use-toast";

interface Article {
  id: string;
  title: string;
  category: string;
  status: "published" | "draft" | "archived";
  reads: number;
  helpful: number;
  author: string;
  updated: string;
  content?: string;
  tags?: string[];
}

const STORAGE_KEY = "pfaas:platform-admin:kb-articles";
const LEGACY_KB_KEY = "pfaas.kb.articles";

const initialArticles: Article[] = [
  { id: "KB-001", title: "Getting Started with PFaaS Platform", category: "Getting Started", status: "published", reads: 1840, helpful: 96, author: "Platform Team", updated: "2d ago", content: "Overview of PFaaS tenant hierarchy, super-admin scopes, and rollout checklists.", tags: ["onboarding", "hierarchy"] },
  { id: "KB-002", title: "Tenant Provisioning Guide", category: "Getting Started", status: "published", reads: 920, helpful: 88, author: "Platform Team", updated: "1w ago", content: "Step-by-step provisioning saga from DNS verification through MT5 server allocation.", tags: ["provisioning", "dns", "mt5"] },
  { id: "KB-003", title: "MT5 Bridge Integration", category: "Technical & Bridge", status: "published", reads: 640, helpful: 74, author: "Engineering", updated: "3d ago", content: "Configure low-latency FIX/Manager bridge pools, heartbeat alarms, and failover nodes.", tags: ["mt5", "fix", "failover"] },
  { id: "KB-004", title: "Payout Rail Configuration", category: "Payouts & Crypto", status: "published", reads: 410, helpful: 68, author: "Finance Ops", updated: "5d ago", content: "Routing payouts across Rise, Plane, USDT TRC20/ERC20, and manual bank wire rails.", tags: ["payouts", "crypto", "wires"] },
  { id: "KB-005", title: "Risk Rule Enforcement", category: "Trading Rules", status: "published", reads: 380, helpful: 91, author: "Risk Team", updated: "1d ago", content: "Daily equity drawdown, max trailing drawdown, and IP/news-trading guardrails.", tags: ["drawdown", "risk"] },
  { id: "KB-006", title: "Billing & Invoice Management", category: "Billing & Invoices", status: "draft", reads: 0, helpful: 0, author: "Platform Team", updated: "today", content: "Monthly SaaS subscription billing, seat overages, and dunning escalation tiers.", tags: ["billing", "dunning"] },
  { id: "KB-007", title: "Account Security Best Practices", category: "Account & Security", status: "published", reads: 220, helpful: 82, author: "Security", updated: "2w ago", content: "Enforce WebAuthn/TOTP MFA, IP allowlists, and dual-operator payout approval.", tags: ["mfa", "security", "maker-checker"] },
  { id: "KB-008", title: "Platform API Reference", category: "Technical & Bridge", status: "archived", reads: 150, helpful: 55, author: "Engineering", updated: "1mo ago", content: "Legacy v1 REST endpoints superseded by PFaaS v2 webhook & event bus APIs.", tags: ["api", "legacy"] },
];

const categories = [
  "All Categories",
  "Getting Started",
  "Trading Rules",
  "Payouts & Crypto",
  "Account & Security",
  "Technical & Bridge",
  "Billing & Invoices",
];

export function KnowledgeBasePage() {
  const { user, navigate } = usePlatform();
  const actor = user?.name ?? "operator";
  const isReadOnly = getRoleWorkspaceProfile(user).accessLevel === "Read-only review";

  const {
    data: hydrated,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => true, { delayMs: 250 }), []);

  const [articles, setArticles] = useState(initialArticles);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All Categories");
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("Getting Started");

  const [activeArticle, setActiveArticle] = useState<Article | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editCategory, setEditCategory] = useState("Getting Started");
  const [editContent, setEditContent] = useState("");
  const [archiveTarget, setArchiveTarget] = useState<Article | null>(null);

  useEffect(() => {
    try {
      const saved =
        window.localStorage.getItem(STORAGE_KEY) ?? window.localStorage.getItem(LEGACY_KB_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setArticles(parsed);
          if (!window.localStorage.getItem(STORAGE_KEY)) {
            window.localStorage.setItem(STORAGE_KEY, saved);
          }
        }
      }
    } catch {
      /* ignore corrupt storage */
    }
  }, []);

  const persistArticles = (next: Article[]) => {
    setArticles(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* ignore quota */
    }
  };

  const create = () => {
    if (!title.trim() || !message.trim() || isReadOnly) return;
    const art: Article = {
      id: `KB-${Date.now().toString(36).toUpperCase()}`,
      title: title.trim(),
      category: selectedCategory,
      status: "draft",
      reads: 0,
      helpful: 0,
      author: actor,
      updated: "just now",
      content: message.trim(),
      tags: [],
    };
    persistArticles([art, ...articles]);
    setTitle("");
    setMessage("");
    setShowForm(false);
    recordAudit({
      actor,
      action: "kb.article_created",
      target: art.id,
      severity: "info",
      detail: `Created draft KB article "${art.title}" (${art.category})`,
    });
    toast({ title: "Article created", description: `"${art.title}" saved as draft.` });
  };

  const openArticle = (art: Article) => {
    setActiveArticle(art);
    setEditTitle(art.title);
    setEditCategory(art.category);
    setEditContent(art.content ?? "");
  };

  const saveArticleEdits = (nextStatus?: Article["status"]) => {
    if (!activeArticle || !editTitle.trim() || isReadOnly) return;
    const targetStatus = nextStatus ?? activeArticle.status;
    const next = articles.map((item) =>
      item.id === activeArticle.id
        ? {
            ...item,
            title: editTitle.trim(),
            category: editCategory,
            content: editContent,
            status: targetStatus,
            updated: "just now",
          }
        : item,
    );
    persistArticles(next);
    recordAudit({
      actor,
      action: `kb.article_${targetStatus}`,
      target: activeArticle.id,
      severity: "info",
      detail: `Updated KB article ${activeArticle.id} ("${editTitle.trim()}") [${targetStatus}]`,
    });
    toast({
      title: nextStatus ? `Article ${nextStatus}` : "Article updated",
      description: `"${editTitle.trim()}" saved.`,
    });
    setActiveArticle(null);
  };

  const publishInline = (art: Article) => {
    if (isReadOnly) return;
    persistArticles(
      articles.map((x) =>
        x.id === art.id ? { ...x, status: "published", updated: "just now" } : x,
      ),
    );
    recordAudit({
      actor,
      action: "kb.article_published",
      target: art.id,
      severity: "info",
      detail: `Published KB article ${art.id} ("${art.title}")`,
    });
    toast({ title: "Article published", description: `"${art.title}" is now live.` });
  };

  const restoreInline = (art: Article) => {
    if (isReadOnly) return;
    persistArticles(
      articles.map((x) =>
        x.id === art.id ? { ...x, status: "published", updated: "just now" } : x,
      ),
    );
    recordAudit({
      actor,
      action: "kb.article_restored",
      target: art.id,
      severity: "info",
      detail: `Restored KB article ${art.id} ("${art.title}") to published`,
    });
    toast({ title: "Article restored", description: `"${art.title}" restored to published.` });
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return articles.filter((a) => {
      const matchCat = category === "All Categories" || a.category === category;
      if (!matchCat) return false;
      if (!q) return true;
      const haystack = [
        a.id,
        a.title,
        a.category,
        a.author,
        a.content ?? "",
        (a.tags ?? []).join(" "),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [articles, search, category]);

  const published = articles.filter((a) => a.status === "published").length;
  const drafts = articles.filter((a) => a.status === "draft").length;
  const totalReads = articles.reduce((s, a) => s + a.reads, 0);
  const ratedCount = articles.filter((a) => a.reads > 0).length;
  const avgHelpful =
    ratedCount > 0 ? Math.round(articles.reduce((s, a) => s + a.helpful, 0) / ratedCount) : 0;

  const handleExportCsv = () => {
    exportToCsv(
      filtered,
      [
        { key: "id", header: "ID", value: (a) => a.id },
        { key: "title", header: "Title", value: (a) => a.title },
        { key: "category", header: "Category", value: (a) => a.category },
        { key: "status", header: "Status", value: (a) => a.status },
        { key: "author", header: "Author", value: (a) => a.author },
        { key: "reads", header: "Reads", value: (a) => a.reads },
        { key: "helpful", header: "Helpful (%)", value: (a) => a.helpful },
        { key: "updated", header: "Updated", value: (a) => a.updated },
      ],
      `knowledge-base-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  return (
    <Page>
      <PageContent className="space-y-6">
        {/* ══ Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-600/25 bg-emerald-600/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
              >
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400"
                />
                Knowledge Index Synchronized · {published} Live
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Knowledge Base
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Institutional documentation, operational runbooks, and platform guides — searchable
                across title, content, ID, author, category, and tags.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              onClick={() => navigate("user-guide")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <BookOpen className="h-3.5 w-3.5" />
              Operator User Guide (147 Views)
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={isReadOnly}
              onClick={() => setShowForm(!showForm)}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" /> {showForm ? "Cancel" : "New Article"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={handleExportCsv}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" /> Ask Copilot
            </Button>
          </div>
        </header>

        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading knowledge base…"
        >
          {/* ══ 4-Column Executive KPI Strip ══ */}
          <section
            aria-label="Knowledge base metrics"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Published Articles</span>
                <BookOpen className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {published}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Live for operator search
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Drafts</span>
                <Clock className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {drafts}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                In authoring review
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Total Reads</span>
                <Users className="h-4 w-4 shrink-0 text-primary" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {totalReads > 999 ? `${(totalReads / 1000).toFixed(1)}k` : totalReads}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Across {articles.length} articles
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Avg Helpful</span>
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {avgHelpful}%
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                From {ratedCount} rated runbooks
              </p>
            </div>
          </section>

          {showForm && (
            <Card>
              <CardHeader className="pb-2">
                <span className="text-sm font-medium">New article</span>
              </CardHeader>
              <CardContent className="space-y-3">
                <div>
                  <Label className="text-xs" htmlFor="kb-new-title">
                    Title
                  </Label>
                  <Input
                    id="kb-new-title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Article title…"
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label className="text-xs">Category</Label>
                  <Select value={selectedCategory} onValueChange={setSelectedCategory}>
                    <SelectTrigger className="mt-1">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {categories
                        .filter((c) => c !== "All Categories")
                        .map((c) => (
                          <SelectItem key={c} value={c}>
                            {c}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs" htmlFor="kb-new-content">
                    Content (markdown)
                  </Label>
                  <Textarea
                    id="kb-new-content"
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Write your article content…"
                    rows={6}
                    className="mt-1 font-mono text-xs"
                  />
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    onClick={create}
                    disabled={isReadOnly || !title.trim() || !message.trim()}
                  >
                    Create draft
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setShowForm(false)}>
                    Cancel
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          <div className="space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by title, content, ID, author, category, or tag…"
                  className="ps-9"
                  aria-label="Search knowledge base articles"
                />
              </div>
              <Select value={category} onValueChange={(v) => setCategory(v)}>
                <SelectTrigger className="w-full sm:w-[190px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {filtered.length === 0 ? (
              <Card>
                <CardContent className="py-8 text-center">
                  <BookOpen className="mx-auto mb-2 h-8 w-8 text-muted-foreground" />
                  <p className="text-sm font-medium">No articles found</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Try a different search term or category.
                  </p>
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-2">
                {filtered.map((a) => (
                  <Card
                    key={a.id}
                    className="cursor-pointer transition-colors hover:bg-muted/30"
                    onClick={() => openArticle(a)}
                  >
                    <CardContent className="p-3.5">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-semibold">{a.title}</h3>
                            <Badge variant="outline" className="font-mono text-[10px]">
                              {a.id}
                            </Badge>
                            <Badge
                              variant={
                                a.status === "published"
                                  ? "secondary"
                                  : a.status === "draft"
                                    ? "outline"
                                    : "destructive"
                              }
                              className="text-[10px]"
                            >
                              {a.status}
                            </Badge>
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {a.category} · {a.author} · Updated {a.updated}
                          </p>
                          {a.content ? (
                            <p className="mt-1 line-clamp-1 text-xs text-muted-foreground/90">
                              {a.content}
                            </p>
                          ) : null}
                          <div className="mt-2 flex flex-wrap items-center gap-4 text-[10px] tabular-nums text-muted-foreground">
                            <span className="flex items-center gap-1">
                              <MessageSquare className="h-3 w-3" />
                              {a.reads} reads
                            </span>
                            <span className="flex items-center gap-1">
                              <CheckCircle2 className="h-3 w-3" />
                              {a.helpful}% helpful
                            </span>
                            {a.tags && a.tags.length > 0 ? (
                              <span className="flex flex-wrap items-center gap-1">
                                {a.tags.map((tag) => (
                                  <Badge key={tag} variant="outline" className="px-1.5 py-0 text-[9px]">
                                    #{tag}
                                  </Badge>
                                ))}
                              </span>
                            ) : null}
                          </div>
                        </div>
                        <div
                          className="flex shrink-0 flex-wrap items-center gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-xs"
                            onClick={() => openArticle(a)}
                          >
                            <Edit2 className="me-1 h-3 w-3" />
                            {isReadOnly ? "View" : "View / Edit"}
                          </Button>
                          {a.status === "draft" && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={isReadOnly}
                              className="text-xs"
                              onClick={() => publishInline(a)}
                            >
                              Publish
                            </Button>
                          )}
                          {a.status === "published" && (
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={isReadOnly}
                              className="text-xs text-rose-600 dark:text-rose-400"
                              onClick={() => setArchiveTarget(a)}
                            >
                              Archive
                            </Button>
                          )}
                          {a.status === "archived" && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={isReadOnly}
                              className="text-xs"
                              onClick={() => restoreInline(a)}
                            >
                              Restore
                            </Button>
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>
        </PageAsyncBoundary>

        <Sheet open={Boolean(activeArticle)} onOpenChange={(open) => !open && setActiveArticle(null)}>
          <SheetContent size="lg">
            <SheetHeader>
              <SheetTitle>{activeArticle?.id} · Article Editor</SheetTitle>
              <SheetDescription>
                Review runbook content, update categorization, or change publication status.
              </SheetDescription>
            </SheetHeader>
            {activeArticle && (
              <SheetBody className="space-y-4">
                {isReadOnly ? (
                  <DrawerReadOnlyNotice message="Read-only mode active — editing or publishing runbook articles is disabled." />
                ) : null}
                <div>
                  <Label className="text-xs" htmlFor="kb-edit-title">
                    Title
                  </Label>
                  <Input
                    id="kb-edit-title"
                    value={editTitle}
                    disabled={isReadOnly}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label className="text-xs">Category</Label>
                  <Select value={editCategory} onValueChange={setEditCategory} disabled={isReadOnly}>
                    <SelectTrigger className="mt-1">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {categories
                        .filter((c) => c !== "All Categories")
                        .map((c) => (
                          <SelectItem key={c} value={c}>
                            {c}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs" htmlFor="kb-edit-content">
                    Markdown Content
                  </Label>
                  <Textarea
                    id="kb-edit-content"
                    rows={8}
                    value={editContent}
                    disabled={isReadOnly}
                    onChange={(e) => setEditContent(e.target.value)}
                    className="mt-1 font-mono text-xs"
                  />
                </div>
              </SheetBody>
            )}
            <SheetFooter className="flex-wrap sm:justify-between">
              <Button variant="outline" size="sm" onClick={() => setActiveArticle(null)}>
                Close
              </Button>
              <div className="flex flex-wrap items-center gap-2">
                {activeArticle?.status !== "published" && (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={isReadOnly}
                    onClick={() => saveArticleEdits("published")}
                  >
                    Save &amp; Publish
                  </Button>
                )}
                <Button size="sm" disabled={isReadOnly} onClick={() => saveArticleEdits()}>
                  Save Changes
                </Button>
              </div>
            </SheetFooter>
          </SheetContent>
        </Sheet>

        <AlertDialog open={Boolean(archiveTarget)} onOpenChange={(open) => !open && setArchiveTarget(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Archive “{archiveTarget?.title}”?</AlertDialogTitle>
              <AlertDialogDescription>
                This article will be removed from public Knowledge Base search results for tenant
                operators. You can restore it later from the archived list.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={() => {
                  if (!archiveTarget) return;
                  persistArticles(
                    articles.map((x) =>
                      x.id === archiveTarget.id
                        ? { ...x, status: "archived", updated: "just now" }
                        : x,
                    ),
                  );
                  recordAudit({
                    actor,
                    action: "kb.article_archived",
                    target: archiveTarget.id,
                    severity: "warning",
                    detail: `Archived KB article ${archiveTarget.id} ("${archiveTarget.title}")`,
                  });
                  toast({
                    title: "Article archived",
                    description: `"${archiveTarget.title}" moved to archive.`,
                  });
                  setArchiveTarget(null);
                }}
              >
                Archive article
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </PageContent>
    </Page>
  );
}
