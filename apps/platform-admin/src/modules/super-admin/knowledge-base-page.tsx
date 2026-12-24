"use client";

import { useEffect, useState } from "react";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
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
import { BookOpen, Search, Plus, Clock, Users, MessageSquare, CheckCircle2, Edit2 } from "lucide-react";
import { usePlatform } from "@/lib/platform/platform-context";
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
}

const STORAGE_KEY = "pfaas:platform-admin:kb-articles";
const LEGACY_KB_KEY = "pfaas.kb.articles";

const initialArticles: Article[] = [
  { id: "KB-001", title: "Getting Started with PFaaS Platform", category: "Getting Started", status: "published", reads: 1840, helpful: 96, author: "Platform Team", updated: "2d ago", content: "Overview of PFaaS tenant hierarchy, super-admin scopes, and rollout checklists." },
  { id: "KB-002", title: "Tenant Provisioning Guide", category: "Getting Started", status: "published", reads: 920, helpful: 88, author: "Platform Team", updated: "1w ago", content: "Step-by-step provisioning saga from DNS verification through MT5 server allocation." },
  { id: "KB-003", title: "MT5 Bridge Integration", category: "Technical & Bridge", status: "published", reads: 640, helpful: 74, author: "Engineering", updated: "3d ago", content: "Configure low-latency FIX/Manager bridge pools, heartbeat alarms, and failover nodes." },
  { id: "KB-004", title: "Payout Rail Configuration", category: "Payouts & Crypto", status: "published", reads: 410, helpful: 68, author: "Finance Ops", updated: "5d ago", content: "Routing payouts across Rise, Plane, USDT TRC20/ERC20, and manual bank wire rails." },
  { id: "KB-005", title: "Risk Rule Enforcement", category: "Trading Rules", status: "published", reads: 380, helpful: 91, author: "Risk Team", updated: "1d ago", content: "Daily equity drawdown, max trailing drawdown, and IP/news-trading guardrails." },
  { id: "KB-006", title: "Billing & Invoice Management", category: "Billing & Invoices", status: "draft", reads: 0, helpful: 0, author: "Platform Team", updated: "today", content: "Monthly SaaS subscription billing, seat overages, and dunning escalation tiers." },
  { id: "KB-007", title: "Account Security Best Practices", category: "Account & Security", status: "published", reads: 220, helpful: 82, author: "Security", updated: "2w ago", content: "Enforce WebAuthn/TOTP MFA, IP allowlists, and dual-operator payout approval." },
  { id: "KB-008", title: "Platform API Reference", category: "Technical & Bridge", status: "archived", reads: 150, helpful: 55, author: "Engineering", updated: "1mo ago", content: "Legacy v1 REST endpoints superseded by PFaaS v2 webhook & event bus APIs." },
];

const categories = ["All Categories", "Getting Started", "Trading Rules", "Payouts & Crypto", "Account & Security", "Technical & Bridge", "Billing & Invoices"];

export function KnowledgeBasePage() {
  const { user, navigate } = usePlatform();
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
    if (!title.trim() || !message.trim()) return;
    const art: Article = {
      id: `KB-${Date.now().toString(36).toUpperCase()}`,
      title: title.trim(),
      category: selectedCategory,
      status: "draft",
      reads: 0,
      helpful: 0,
      author: user.name,
      updated: "just now",
      content: message.trim(),
    };
    persistArticles([art, ...articles]);
    setTitle("");
    setMessage("");
    setShowForm(false);
    recordAudit({
      actor: user.name,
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
    if (!activeArticle || !editTitle.trim()) return;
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
      actor: user.name,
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

  const filtered = articles.filter((a) => {
    const matchSearch = !search || a.title.toLowerCase().includes(search.toLowerCase()) || a.category.toLowerCase().includes(search.toLowerCase());
    const matchCat = category === "All Categories" || a.category === category;
    return matchSearch && matchCat;
  });

  const published = articles.filter((a) => a.status === "published").length;
  const drafts = articles.filter((a) => a.status === "draft").length;
  const totalReads = articles.reduce((s, a) => s + a.reads, 0);
  const ratedCount = articles.filter((a) => a.reads > 0).length;

  return (
    <Page>
      <PageHeader
        title="Knowledge Base"
        description="Institutional documentation, operational runbooks, and platform guides — searchable and customer-ready."
        icon={BookOpen}
        actions={
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={() => navigate("user-guide")}>
              <BookOpen className="me-1.5 h-4 w-4" />
              Operator User Guide (147 Views)
            </Button>
            <Button size="sm" variant="outline" onClick={() => setShowForm(!showForm)}>
              <Plus className="me-1 h-4 w-4" /> {showForm ? "Cancel" : "New Article"}
            </Button>
          </div>
        }
      />
      <PageContent>
        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading knowledge base…"
        >
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <MetricCard label="Published Articles" value={published} icon={BookOpen} tone="positive" />
            <MetricCard label="Drafts" value={drafts} icon={Clock} />
            <MetricCard label="Total Reads" value={totalReads > 999 ? `${(totalReads / 1000).toFixed(1)}k` : String(totalReads)} icon={Users} />
            <MetricCard label="Avg Helpful" value={ratedCount > 0 ? `${Math.round(articles.reduce((s, a) => s + a.helpful, 0) / ratedCount)}%` : "0%"} icon={CheckCircle2} tone="positive" />
          </div>

          {showForm && (
            <Card>
              <CardHeader className="pb-2"><span className="text-sm font-medium">New article</span></CardHeader>
              <CardContent className="space-y-3">
                <div>
                  <Label className="text-xs">Title</Label>
                  <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Article title…" className="mt-1" />
                </div>
                <div>
                  <Label className="text-xs">Category</Label>
                  <Select value={selectedCategory} onValueChange={setSelectedCategory}>
                    <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {categories.filter((c) => c !== "All Categories").map((c) => (
                        <SelectItem key={c} value={c}>{c}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs">Content (markdown)</Label>
                  <Textarea value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Write your article content…" rows={6} className="mt-1 font-mono text-xs" />
                </div>
                <div className="flex gap-2">
                  <Button size="sm" onClick={create} disabled={!title.trim() || !message.trim()}>Create draft</Button>
                  <Button size="sm" variant="outline" onClick={() => setShowForm(false)}>Cancel</Button>
                </div>
              </CardContent>
            </Card>
          )}

          <div className="rounded-lg border bg-muted/20 p-3 text-xs text-muted-foreground dark:bg-muted/10">
            <div className="flex items-center gap-2 font-medium text-foreground">
              <Search className="h-4 w-4" /> Knowledge Base Engine: Synchronized
            </div>
            <p className="mt-1 tabular-nums">{published} published · {drafts} drafts · Index: Instant</p>
          </div>

          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search articles, keywords, error codes…" className="flex-1" />
              <Select value={category} onValueChange={(v) => setCategory(v)}>
                <SelectTrigger className="w-[180px]"><SelectValue /></SelectTrigger>
                <SelectContent>{categories.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
              </Select>
            </div>

            {filtered.length === 0 ? (
              <Card>
                <CardContent className="py-8 text-center">
                  <BookOpen className="h-8 w-8 text-muted-foreground mx-auto mb-2" />
                  <p className="text-sm font-medium">No articles found</p>
                  <p className="text-xs text-muted-foreground mt-1">Try a different search term or category.</p>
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
                    <CardContent className="p-3">
                      <div className="flex items-start gap-3">
                        <div className="flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-semibold">{a.title}</h3>
                            <Badge variant="outline" className="font-mono text-[10px]">{a.id}</Badge>
                            <Badge variant={a.status === "published" ? "secondary" : a.status === "draft" ? "outline" : "destructive"} className="text-[9px]">{a.status}</Badge>
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground">{a.category} · {a.author} · Updated {a.updated}</p>
                          <div className="mt-2 flex items-center gap-4 text-[10px] text-muted-foreground tabular-nums">
                            <span className="flex items-center gap-1"><MessageSquare className="h-3 w-3" />{a.reads} reads</span>
                            <span className="flex items-center gap-1"><CheckCircle2 className="h-3 w-3" />{a.helpful}% helpful</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                          <Button size="sm" variant="ghost" className="text-xs" onClick={() => openArticle(a)}>
                            <Edit2 className="me-1 h-3 w-3" />View / Edit
                          </Button>
                          {a.status === "draft" && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-xs"
                              onClick={() => {
                                persistArticles(articles.map((x) => (x.id === a.id ? { ...x, status: "published", updated: "just now" } : x)));
                                toast({ title: "Article published", description: `"${a.title}" is now live.` });
                              }}
                            >
                              Publish
                            </Button>
                          )}
                          {a.status === "published" && (
                            <Button
                              size="sm"
                              variant="ghost"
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
                              className="text-xs"
                              onClick={() => {
                                persistArticles(articles.map((x) => (x.id === a.id ? { ...x, status: "published", updated: "just now" } : x)));
                                toast({ title: "Article restored", description: `"${a.title}" restored to published.` });
                              }}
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

        <Sheet open={!!activeArticle} onOpenChange={(open) => !open && setActiveArticle(null)}>
          <SheetContent className="sm:max-w-lg">
            <SheetHeader>
              <SheetTitle>{activeArticle?.id} · Article Editor</SheetTitle>
              <SheetDescription>
                Review runbook content, update categorization, or change publication status.
              </SheetDescription>
            </SheetHeader>
            {activeArticle && (
              <div className="space-y-4 px-4">
                <div>
                  <Label className="text-xs">Title</Label>
                  <Input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} className="mt-1" />
                </div>
                <div>
                  <Label className="text-xs">Category</Label>
                  <Select value={editCategory} onValueChange={setEditCategory}>
                    <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {categories.filter((c) => c !== "All Categories").map((c) => (
                        <SelectItem key={c} value={c}>{c}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs">Markdown Content</Label>
                  <Textarea
                    rows={8}
                    value={editContent}
                    onChange={(e) => setEditContent(e.target.value)}
                    className="mt-1 font-mono text-xs"
                  />
                </div>
              </div>
            )}
            <SheetFooter className="mt-4 border-t pt-4 sm:flex-row sm:flex-wrap sm:justify-end gap-2">
              <Button variant="outline" onClick={() => setActiveArticle(null)}>Close</Button>
              {activeArticle?.status !== "published" && (
                <Button variant="secondary" onClick={() => saveArticleEdits("published")}>
                  Save & Publish
                </Button>
              )}
              <Button onClick={() => saveArticleEdits()}>Save Changes</Button>
            </SheetFooter>
          </SheetContent>
        </Sheet>

        <AlertDialog open={!!archiveTarget} onOpenChange={(open) => !open && setArchiveTarget(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Archive “{archiveTarget?.title}”?</AlertDialogTitle>
              <AlertDialogDescription>
                This article will be removed from public Knowledge Base search results for tenant operators. You can restore it later from the archived list.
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
                      x.id === archiveTarget.id ? { ...x, status: "archived", updated: "just now" } : x,
                    ),
                  );
                  recordAudit({
                    actor: user.name,
                    action: "kb.article_archived",
                    target: archiveTarget.id,
                    severity: "warning",
                    detail: `Archived KB article ${archiveTarget.id} ("${archiveTarget.title}")`,
                  });
                  toast({ title: "Article archived", description: `"${archiveTarget.title}" moved to archive.` });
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

