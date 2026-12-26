"use client";

/**
 * Content Management Page — Terra Operations Control Plane.
 *
 * CMS for pages, blogs, FAQs, landing pages, and legal documents.
 * Enforces the Legal Review lock: items with `status === "review"` cannot be
 * directly published and must use "Approve Legal & Publish" routed through
 * `SensitiveActionDialog` (`twoOperator`, `requireReason`, `content.legal_publish`).
 * Draft items support AlertDialog-confirmed deletion.
 */

import { useState, useMemo } from "react";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { exportToCsv } from "@/lib/platform/export-utils";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/platform/console-store";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import {
  listContent,
  publishContent,
  deleteContent,
  createContent,
  updateContent,
  runSeoAudit,
  requestLegalReview,
  useContentVersion,
  type ContentItem,
  type ContentType,
} from "@/lib/platform/content-store";
import { cn } from "@/lib/utils";
import {
  FileText,
  Search,
  Plus,
  Eye,
  Send,
  Globe,
  FileCheck,
  Pencil,
  Newspaper,
  HelpCircle,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Trash2,
  ShieldCheck,
  Download,
  Lock,
  Sparkles,
} from "lucide-react";

const typeMeta: Record<
  ContentType,
  { icon: typeof FileText; iconBg: string; badgeClass: string }
> = {
  page: {
    icon: FileText,
    iconBg: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    badgeClass: "border-emerald-500/30 text-emerald-700 dark:text-emerald-300",
  },
  blog: {
    icon: Newspaper,
    iconBg: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
    badgeClass: "border-amber-500/30 text-amber-700 dark:text-amber-300",
  },
  faq: {
    icon: HelpCircle,
    iconBg: "bg-primary/15 text-primary",
    badgeClass: "border-primary/30 text-primary",
  },
  legal: {
    icon: FileCheck,
    iconBg: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
    badgeClass: "border-rose-500/30 text-rose-700 dark:text-rose-300",
  },
  landing: {
    icon: Globe,
    iconBg: "bg-muted text-muted-foreground",
    badgeClass: "border-border text-muted-foreground",
  },
};

const statusTones: Record<ContentItem["status"], "success" | "warning" | "info"> = {
  published: "success",
  draft: "warning",
  review: "info",
};

function SeoBadge({ score }: { score: number }) {
  const toneClass =
    score >= 80
      ? "border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
      : score >= 60
        ? "border-amber-500/30 text-amber-700 dark:text-amber-300"
        : "border-rose-500/30 text-rose-700 dark:text-rose-300";
  return (
    <Badge variant="outline" className={cn("text-[10px] tabular-nums", toneClass)}>
      SEO {score}
    </Badge>
  );
}

export function ContentManagementPage() {
  const { user, navigate } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const actor = user?.name ?? "Console operator";

  const {
    data: hydrated,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => true, { delayMs: 320 }), []);

  useContentVersion();
  const content = listContent();

  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [previewId, setPreviewId] = useState<string | null>(null);

  // Create Content dialog state
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newType, setNewType] = useState<ContentType>("page");
  const [newSlug, setNewSlug] = useState("");
  const [newMetaTitle, setNewMetaTitle] = useState("");

  // Edit Content dialog state
  const [editId, setEditId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editType, setEditType] = useState<ContentType>("page");
  const [editSlug, setEditSlug] = useState("");
  const [editMetaTitle, setEditMetaTitle] = useState("");
  const [editSeoScore, setEditSeoScore] = useState<number>(75);

  // SEO Audit findings dialog state
  const [seoAuditOpen, setSeoAuditOpen] = useState(false);

  // Legal counsel review dialog state
  const [legalReviewOpen, setLegalReviewOpen] = useState(false);
  const [legalNote, setLegalNote] = useState("");

  // Legal-locked two-operator publish target
  const [legalPublishTarget, setLegalPublishTarget] = useState<ContentItem | null>(null);

  // Delete draft AlertDialog target
  const [deleteTarget, setDeleteTarget] = useState<ContentItem | null>(null);

  const previewItem = content.find((c) => c.id === previewId) ?? null;
  const editItem = content.find((c) => c.id === editId) ?? null;

  const openCreateDialog = () => {
    if (isReadOnly) return;
    setNewTitle("");
    setNewType("page");
    setNewSlug("");
    setNewMetaTitle("");
    setCreateOpen(true);
  };

  const openEditDialog = (item: ContentItem) => {
    if (isReadOnly) return;
    setEditId(item.id);
    setEditTitle(item.title);
    setEditType(item.type);
    setEditSlug(item.slug);
    setEditMetaTitle(item.metaTitle);
    setEditSeoScore(item.seoScore);
  };

  const handleDirectPublish = (item: ContentItem) => {
    if (isReadOnly) return;
    if (item.status === "review") {
      toast({
        title: "Legal review lock active",
        description: "Use 'Approve Legal & Publish' to obtain two-operator counsel approval.",
        variant: "destructive",
      });
      return;
    }
    const published = publishContent(item.id, actor);
    if (published) {
      toast({
        title: "Published",
        description: `${published.title} is now live — CDN purge queued.`,
      });
    }
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    const ok = deleteContent(deleteTarget.id, actor);
    if (ok) {
      toast({
        title: "Draft deleted",
        description: `Deleted "${deleteTarget.title}" (${deleteTarget.slug}).`,
      });
    }
    setDeleteTarget(null);
  };

  const handleOpenSeoAudit = () => {
    const count = runSeoAudit(actor);
    setSeoAuditOpen(true);
    toast({
      title: "SEO audit completed",
      description: `Audited ${count} content item(s). Review findings below.`,
    });
  };

  const handleCreateSubmit = () => {
    const trimmed = newTitle.trim();
    if (!trimmed) {
      toast({
        title: "Title required",
        description: "Provide a page or document title.",
        variant: "destructive",
      });
      return;
    }
    const normalizedSlug = newSlug.trim()
      ? newSlug.trim().startsWith("/")
        ? newSlug.trim()
        : `/${newSlug.trim()}`
      : undefined;
    const item = createContent(
      {
        title: trimmed,
        type: newType,
        slug: normalizedSlug,
        metaTitle: newMetaTitle.trim() || trimmed,
      },
      actor,
    );
    toast({
      title: "Content created",
      description: `"${item.title}" created at ${item.slug} as a draft.`,
    });
    setCreateOpen(false);
  };

  const handleEditSubmit = () => {
    if (!editId) return;
    if (!editTitle.trim() || !editSlug.trim()) {
      toast({
        title: "Missing required fields",
        description: "Title and URL slug cannot be empty.",
        variant: "destructive",
      });
      return;
    }
    const slug = editSlug.trim().startsWith("/") ? editSlug.trim() : `/${editSlug.trim()}`;
    const clampedScore = Math.max(0, Math.min(100, Number(editSeoScore) || 0));
    const updated = updateContent(
      editId,
      {
        title: editTitle.trim(),
        type: editType,
        slug,
        metaTitle: editMetaTitle.trim() || editTitle.trim(),
        seoScore: clampedScore,
      },
      actor,
    );
    if (updated) {
      toast({
        title: "Content updated",
        description: `Saved "${updated.title}" (${updated.slug}, SEO ${updated.seoScore}).`,
      });
    }
    setEditId(null);
  };

  const eligibleLegalDocs = useMemo(
    () => content.filter((c) => c.type === "legal" && c.status !== "review"),
    [content],
  );

  const handleConfirmLegalReview = () => {
    const routed = requestLegalReview(actor);
    if (routed.length === 0) {
      toast({
        title: "No documents to route",
        description: "All legal documents are already in review.",
      });
      setLegalReviewOpen(false);
      return;
    }
    if (legalNote.trim()) {
      recordAudit({
        actor,
        action: "content.legal_review_note",
        target: "legal-documents",
        detail: `Counsel review note: ${legalNote.trim()}`,
        severity: "info",
      });
    }
    toast({
      title: "Legal review requested",
      description: `${routed.length} document(s) routed for counsel review.`,
    });
    setLegalNote("");
    setLegalReviewOpen(false);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return content.filter((item) => {
      const matchesSearch =
        q === "" ||
        item.title.toLowerCase().includes(q) ||
        item.slug.toLowerCase().includes(q);
      const matchesType = typeFilter === "all" || item.type === typeFilter;
      const matchesStatus = statusFilter === "all" || item.status === statusFilter;
      return matchesSearch && matchesType && matchesStatus;
    });
  }, [content, search, typeFilter, statusFilter]);

  const seoFindings = useMemo(
    () => content.filter((c) => c.seoScore < 80).sort((a, b) => a.seoScore - b.seoScore),
    [content],
  );

  const stats = useMemo(
    () => ({
      total: content.length,
      published: content.filter((c) => c.status === "published").length,
      drafts: content.filter((c) => c.status === "draft").length,
      inReview: content.filter((c) => c.status === "review").length,
      avgSeo: content.length
        ? Math.round(content.reduce((s, c) => s + c.seoScore, 0) / content.length)
        : 0,
      totalViews: content.reduce((s, c) => s + c.views, 0),
    }),
    [content],
  );

  const handleExport = () => {
    exportToCsv(
      filtered,
      [
        { key: "id", header: "ID", value: (c) => c.id },
        { key: "title", header: "Title", value: (c) => c.title },
        { key: "type", header: "Type", value: (c) => c.type },
        { key: "slug", header: "Slug", value: (c) => c.slug },
        { key: "status", header: "Status", value: (c) => c.status },
        { key: "author", header: "Author", value: (c) => c.author },
        { key: "seoScore", header: "SEO Score", value: (c) => c.seoScore },
        { key: "views", header: "Views", value: (c) => c.views },
        { key: "updatedAt", header: "Updated At", value: (c) => c.updatedAt },
      ],
      `content-inventory-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const columns: Column<ContentItem>[] = [
    {
      key: "title",
      header: "Title",
      sortValue: (c) => c.title,
      cell: (item) => {
        const meta = typeMeta[item.type];
        const Icon = meta?.icon ?? FileText;
        return (
          <div className="flex items-center gap-2.5">
            <div className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded", meta?.iconBg)}>
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            </div>
            <span className="text-sm font-medium text-foreground">{item.title}</span>
          </div>
        );
      },
    },
    {
      key: "type",
      header: "Type",
      sortValue: (c) => c.type,
      cell: (item) => (
        <Badge variant="outline" className={cn("text-[10px] capitalize", typeMeta[item.type]?.badgeClass)}>
          {item.type}
        </Badge>
      ),
    },
    {
      key: "slug",
      header: "Slug",
      sortValue: (c) => c.slug,
      cell: (item) => (
        <code className="block max-w-[140px] truncate rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{item.slug}</code>
      ),
    },
    {
      key: "author",
      header: "Author",
      sortValue: (c) => c.author,
      cell: (item) => <span className="text-xs text-muted-foreground">{item.author}</span>,
    },
    {
      key: "seoScore",
      header: "SEO",
      numeric: true,
      sortValue: (c) => c.seoScore,
      cell: (item) => <SeoBadge score={item.seoScore} />,
    },
    {
      key: "views",
      header: "Views",
      numeric: true,
      sortValue: (c) => c.views,
      cell: (item) => <span className="text-xs tabular-nums">{item.views.toLocaleString()}</span>,
    },
    {
      key: "status",
      header: "Status",
      sortValue: (c) => c.status,
      cell: (item) => <StatusBadge tone={statusTones[item.status]}>{item.status}</StatusBadge>,
    },
    {
      key: "actions",
      header: "Actions",
      cell: (item) => (
        <div className="flex flex-wrap items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-1.5 text-[10px]"
            onClick={() => setPreviewId(item.id)}
          >
            <Eye className="me-1 h-3 w-3" aria-hidden="true" /> Preview
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-1.5 text-[10px]"
            disabled={isReadOnly}
            onClick={() => openEditDialog(item)}
          >
            <Pencil className="me-1 h-3 w-3" aria-hidden="true" /> Edit
          </Button>
          {item.status === "draft" ? (
            <>
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-[11px]"
                disabled={isReadOnly}
                onClick={() => handleDirectPublish(item)}
              >
                <Send className="me-1 h-3 w-3" aria-hidden="true" /> Publish
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-7 w-7 p-0 text-destructive hover:text-destructive"
                aria-label={`Delete draft ${item.title}`}
                title="Delete draft"
                disabled={isReadOnly}
                onClick={() => setDeleteTarget(item)}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </>
          ) : null}
          {item.status === "review" ? (
            <>
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-[11px]"
                disabled
                title="Locked pending counsel sign-off"
              >
                <Lock className="me-1 h-3 w-3" aria-hidden="true" /> Publish Locked
              </Button>
              <Button
                size="sm"
                variant="default"
                className="h-7 px-2 text-[11px] whitespace-nowrap"
                disabled={isReadOnly}
                onClick={() => setLegalPublishTarget(item)}
              >
                <ShieldCheck className="me-1 h-3 w-3" aria-hidden="true" /> Approve Legal &amp; Publish
              </Button>
            </>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <Page>
      <PageContent>
        {/* Editorial Command Header */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  stats.inReview === 0
                    ? "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
                    : "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    stats.inReview === 0
                      ? "bg-emerald-600 dark:bg-emerald-400"
                      : "bg-amber-600 dark:bg-amber-400",
                  )}
                />
                {stats.inReview === 0
                  ? `${stats.published} published · no legal locks`
                  : `${stats.inReview} item${stats.inReview === 1 ? "" : "s"} legal-locked · two-operator publish required`}
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" aria-hidden="true" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Content Management
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Pages, blogs, FAQs, landing pages, and counsel-locked legal documents with SEO health tracking.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={handleExport}
              disabled={filtered.length === 0}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" /> Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={handleOpenSeoAudit}
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" /> SEO Audit
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("ai-copilot")}
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" /> Ask Copilot
            </Button>
            {!isReadOnly ? (
              <Button
                size="sm"
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
                onClick={openCreateDialog}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" /> New Content
              </Button>
            ) : null}
          </div>
        </header>

        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading content…"
        >
          {/* 4-Column Executive KPI Strip */}
          <section
            aria-label="Content management metrics"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Content Items</span>
                <FileText className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.total}
              </p>
              <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
                {stats.totalViews.toLocaleString()} cumulative views
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Published</span>
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.published}
              </p>
              <p className="mt-1 text-[11px] tabular-nums text-emerald-700 dark:text-emerald-400">
                {stats.total > 0 ? Math.round((stats.published / stats.total) * 100) : 0}% live on CDN
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Drafts / Review</span>
                <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.drafts} / {stats.inReview}
              </p>
              <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
                {stats.inReview} locked awaiting counsel approval
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Avg SEO Score</span>
                <Globe
                  className={cn(
                    "h-4 w-4",
                    stats.avgSeo >= 70
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-amber-600 dark:text-amber-400",
                  )}
                  aria-hidden="true"
                />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.avgSeo}
              </p>
              <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
                {seoFindings.length} item{seoFindings.length === 1 ? "" : "s"} below 80
              </p>
            </div>
          </section>

          {/* Filters */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input
                placeholder="Search content by title or slug…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-9 ps-9 text-sm"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button size="sm" className="h-7 px-2.5 text-xs" variant={typeFilter === "all" ? "default" : "outline"} onClick={() => setTypeFilter("all")}>
                All Types
              </Button>
              {(Object.keys(typeMeta) as ContentType[]).map((t) => (
                <Button key={t} size="sm" variant={typeFilter === t ? "default" : "outline"} onClick={() => setTypeFilter(t)} className="h-7 px-2.5 text-xs capitalize">
                  {t}
                </Button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(["all", "published", "draft", "review"] as const).map((s) => (
                <Button key={s} size="sm" variant={statusFilter === s ? "default" : "outline"} onClick={() => setStatusFilter(s)} className="h-7 px-2.5 text-xs capitalize">
                  {s === "all" ? "Any Status" : s}
                </Button>
              ))}
            </div>
          </div>

          {/* Content DataTable */}
          <Card className="border-border/80">
            <CardContent className="p-4">
              <DataTable
                columns={columns}
                data={filtered}
                rowKey={(c) => c.id}
                pageSize={10}
                emptyTitle="No content found"
                emptyDescription="Try adjusting your search or filter."
              />
            </CardContent>
          </Card>

          {/* SEO + legal summary */}
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="border-border/80">
              <CardHeader className="pb-2">
                <h2 className="text-sm font-semibold">SEO Health</h2>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {[
                  {
                    label: "Score 80+ (Excellent)",
                    count: content.filter((c) => c.seoScore >= 80).length,
                    cls: "text-emerald-700 dark:text-emerald-300",
                  },
                  {
                    label: "Score 60–79 (Needs work)",
                    count: content.filter((c) => c.seoScore >= 60 && c.seoScore < 80).length,
                    cls: "text-amber-700 dark:text-amber-300",
                  },
                  {
                    label: "Score <60 (Critical)",
                    count: content.filter((c) => c.seoScore < 60).length,
                    cls: "text-rose-700 dark:text-rose-300",
                  },
                ].map((row) => (
                  <div key={row.label} className="flex items-center justify-between rounded-md bg-muted/40 px-3 py-2">
                    <span className={cn("text-xs font-medium", row.cls)}>{row.label}</span>
                    <span className="text-sm font-semibold tabular-nums">{row.count}</span>
                  </div>
                ))}
                <p className="text-xs tabular-nums text-muted-foreground">
                  Total page views (all content): {stats.totalViews.toLocaleString()}
                </p>
              </CardContent>
            </Card>

            <Card className="border-border/80">
              <CardHeader className="pb-2">
                <h2 className="text-sm font-semibold">Legal Documents</h2>
              </CardHeader>
              <CardContent className="space-y-2">
                {content
                  .filter((c) => c.type === "legal")
                  .map((doc) => (
                    <div key={doc.id} className="flex items-center justify-between gap-2 rounded-md bg-muted/40 px-3 py-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <FileCheck className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                        <span className="truncate text-xs font-medium">{doc.title}</span>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="text-[11px] tabular-nums text-muted-foreground">
                          {new Date(doc.updatedAt).toLocaleDateString()}
                        </span>
                        <StatusBadge tone={statusTones[doc.status]}>{doc.status}</StatusBadge>
                      </div>
                    </div>
                  ))}
                <Separator className="my-2" />
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full"
                  disabled={isReadOnly}
                  onClick={() => setLegalReviewOpen(true)}
                >
                  <RefreshCw className="me-1 h-3.5 w-3.5" aria-hidden="true" /> Request Legal Review
                </Button>
              </CardContent>
            </Card>
          </div>
        </PageAsyncBoundary>
      </PageContent>

      {/* Preview dialog */}
      <Dialog
        open={previewId !== null}
        onOpenChange={(open) => {
          if (!open) setPreviewId(null);
        }}
      >
        <DialogContent>
          {previewItem ? (
            <>
              <DialogHeader>
                <DialogTitle>{previewItem.title}</DialogTitle>
                <DialogDescription>
                  {previewItem.type} · <code className="font-mono">{previewItem.slug}</code> · {previewItem.status}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-2 text-sm">
                <div className="rounded-md bg-muted/40 px-3 py-2">
                  <p className="text-xs uppercase tracking-wide text-muted-foreground">Meta title</p>
                  <p className="mt-0.5">{previewItem.metaTitle}</p>
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="rounded-md bg-muted/40 px-3 py-2">
                    <p className="text-muted-foreground">SEO score</p>
                    <p className="mt-0.5 font-semibold tabular-nums">{previewItem.seoScore}</p>
                  </div>
                  <div className="rounded-md bg-muted/40 px-3 py-2">
                    <p className="text-muted-foreground">Views</p>
                    <p className="mt-0.5 font-semibold tabular-nums">{previewItem.views.toLocaleString()}</p>
                  </div>
                  <div className="rounded-md bg-muted/40 px-3 py-2">
                    <p className="text-muted-foreground">Updated</p>
                    <p className="mt-0.5 font-semibold tabular-nums">
                      {new Date(previewItem.updatedAt).toLocaleDateString()}
                    </p>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">Author: {previewItem.author}</p>
              </div>
              <DialogFooter>
                <Button variant="outline" size="sm" onClick={() => setPreviewId(null)}>
                  Close
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isReadOnly}
                  onClick={() => {
                    const target = previewItem;
                    setPreviewId(null);
                    openEditDialog(target);
                  }}
                >
                  <Pencil className="me-1 h-3 w-3" aria-hidden="true" /> Edit
                </Button>
                {previewItem.status === "draft" ? (
                  <Button
                    size="sm"
                    disabled={isReadOnly}
                    onClick={() => {
                      const target = previewItem;
                      setPreviewId(null);
                      handleDirectPublish(target);
                    }}
                  >
                    Publish
                  </Button>
                ) : null}
                {previewItem.status === "review" ? (
                  <Button
                    size="sm"
                    disabled={isReadOnly}
                    onClick={() => {
                      const target = previewItem;
                      setPreviewId(null);
                      setLegalPublishTarget(target);
                    }}
                  >
                    <ShieldCheck className="me-1 h-3.5 w-3.5" aria-hidden="true" /> Approve Legal &amp; Publish
                  </Button>
                ) : null}
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Create Content Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Create Content Item</DialogTitle>
            <DialogDescription>
              Draft a new platform page, blog article, FAQ, landing page, or legal document.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="cms-new-title" className="text-xs">
                Title
              </Label>
              <Input
                id="cms-new-title"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. Institutional Broker Bridge Architecture"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs">Content type</Label>
                <Select value={newType} onValueChange={(v) => setNewType(v as ContentType)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="page">Page</SelectItem>
                    <SelectItem value="blog">Blog</SelectItem>
                    <SelectItem value="faq">FAQ</SelectItem>
                    <SelectItem value="landing">Landing Page</SelectItem>
                    <SelectItem value="legal">Legal Document</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cms-new-slug" className="text-xs">
                  URL slug (optional)
                </Label>
                <Input
                  id="cms-new-slug"
                  value={newSlug}
                  onChange={(e) => setNewSlug(e.target.value)}
                  placeholder="/auto-from-title"
                  className="font-mono text-xs"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cms-new-meta" className="text-xs">
                SEO meta title
              </Label>
              <Input
                id="cms-new-meta"
                value={newMetaTitle}
                onChange={(e) => setNewMetaTitle(e.target.value)}
                placeholder="Search engine title (50–60 characters recommended)"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleCreateSubmit} disabled={!newTitle.trim()}>
              Create Draft
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Content & SEO Dialog */}
      <Dialog
        open={editId !== null}
        onOpenChange={(open) => {
          if (!open) setEditId(null);
        }}
      >
        <DialogContent className="max-w-lg">
          {editItem ? (
            <>
              <DialogHeader>
                <DialogTitle>Edit Content &amp; SEO Metadata</DialogTitle>
                <DialogDescription>
                  Update routing slug, content classification, and search metadata for {editItem.id}.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="cms-edit-title" className="text-xs">
                    Title
                  </Label>
                  <Input
                    id="cms-edit-title"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Content type</Label>
                    <Select value={editType} onValueChange={(v) => setEditType(v as ContentType)}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="page">Page</SelectItem>
                        <SelectItem value="blog">Blog</SelectItem>
                        <SelectItem value="faq">FAQ</SelectItem>
                        <SelectItem value="landing">Landing Page</SelectItem>
                        <SelectItem value="legal">Legal Document</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="cms-edit-slug" className="text-xs">
                      URL slug
                    </Label>
                    <Input
                      id="cms-edit-slug"
                      value={editSlug}
                      onChange={(e) => setEditSlug(e.target.value)}
                      className="font-mono text-xs"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cms-edit-meta" className="text-xs">
                    SEO meta title
                  </Label>
                  <Input
                    id="cms-edit-meta"
                    value={editMetaTitle}
                    onChange={(e) => setEditMetaTitle(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cms-edit-seo" className="text-xs">
                    SEO readiness score (0–100)
                  </Label>
                  <Input
                    id="cms-edit-seo"
                    type="number"
                    min={0}
                    max={100}
                    value={editSeoScore}
                    onChange={(e) => setEditSeoScore(Number(e.target.value))}
                    className="tabular-nums"
                  />
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setEditId(null)}>
                  Cancel
                </Button>
                <Button onClick={handleEditSubmit}>Save Changes</Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* SEO Audit Findings Dialog */}
      <Dialog open={seoAuditOpen} onOpenChange={setSeoAuditOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>SEO Audit Findings</DialogTitle>
            <DialogDescription>
              {seoFindings.length} of {content.length} items score below 80 and benefit from updated meta titles or structured copy.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-72 space-y-2 overflow-y-auto pe-1">
            {seoFindings.length === 0 ? (
              <div className="rounded-md border bg-emerald-500/5 p-4 text-center text-sm text-emerald-700 dark:text-emerald-300">
                All content items score 80 or above.
              </div>
            ) : (
              seoFindings.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-3 rounded-md border p-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{item.title}</p>
                    <p className="truncate font-mono text-muted-foreground">{item.slug}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <SeoBadge score={item.seoScore} />
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      disabled={isReadOnly}
                      onClick={() => {
                        setSeoAuditOpen(false);
                        openEditDialog(item);
                      }}
                    >
                      Fix SEO
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSeoAuditOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Legal Counsel Review Confirmation Dialog */}
      <Dialog open={legalReviewOpen} onOpenChange={setLegalReviewOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Route Legal Documents for Counsel Review</DialogTitle>
            <DialogDescription>
              Documents routed to review are locked from direct publishing until two-operator counsel sign-off.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {eligibleLegalDocs.length === 0 ? (
              <div className="rounded-md border bg-muted/40 p-3 text-xs text-muted-foreground">
                All legal documents are already in review.
              </div>
            ) : (
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">
                  Documents to route ({eligibleLegalDocs.length})
                </p>
                <div className="space-y-1.5">
                  {eligibleLegalDocs.map((doc) => (
                    <div key={doc.id} className="flex items-center justify-between rounded-md border px-3 py-2 text-xs">
                      <span className="font-medium">{doc.title}</span>
                      <code className="text-muted-foreground">{doc.slug}</code>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="legal-review-note" className="text-xs">
                Instructions for legal counsel (optional)
              </Label>
              <Textarea
                id="legal-review-note"
                rows={3}
                value={legalNote}
                onChange={(e) => setLegalNote(e.target.value)}
                placeholder="Highlight regulatory jurisdiction changes, payout terms, or GDPR clause updates…"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLegalReviewOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleConfirmLegalReview} disabled={eligibleLegalDocs.length === 0}>
              Route {eligibleLegalDocs.length} Document{eligibleLegalDocs.length === 1 ? "" : "s"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Two-Operator Legal Approval & Publish Dialog */}
      {legalPublishTarget ? (
        <SensitiveActionDialog
          open
          onOpenChange={(open) => {
            if (!open) setLegalPublishTarget(null);
          }}
          actionKey="content.legal_publish"
          title={`Approve Legal & Publish "${legalPublishTarget.title}"`}
          consequence="Lifts the legal review lock and publishes this document live to the CDN after a second operator approves."
          blastRadius={[
            `Document ${legalPublishTarget.slug} transitions from "review" to "published"`,
            "CDN cache purge is queued immediately after approval",
            "Two-operator approval required — self-approval is denied",
          ]}
          beforeState={{
            id: legalPublishTarget.id,
            slug: legalPublishTarget.slug,
            status: legalPublishTarget.status,
            legalApproved: false,
          }}
          afterState={{
            id: legalPublishTarget.id,
            slug: legalPublishTarget.slug,
            status: "published",
            legalApproved: true,
          }}
          detail={`Legal publish · ${legalPublishTarget.slug}`}
          requireReason
          twoOperator
          approvalPayload={{ contentId: legalPublishTarget.id }}
          onExecute={() => undefined}
          onApprovalInitiated={() =>
            toast({
              title: "Legal publish pending approval",
              description: "A second operator must approve within 10 minutes in the Approval Center.",
            })
          }
        />
      ) : null}

      {/* Delete Draft AlertDialog */}
      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete draft content?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget
                ? `This permanently removes the draft "${deleteTarget.title}" (${deleteTarget.slug}).`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleConfirmDelete}>
              <Trash2 className="me-1 h-3.5 w-3.5" aria-hidden="true" /> Delete Draft
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
