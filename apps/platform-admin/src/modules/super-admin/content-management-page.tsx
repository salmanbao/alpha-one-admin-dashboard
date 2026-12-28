"use client";

/**
 * Content Management & Legal Governance Control Plane — Platform Super Admin.
 *
 * Canonical PFaaS repository for white-label prop firm documents:
 *   - Legal agreements & regulatory risk disclosures (counsel-locked, requiring
 *     two-operator `content.legal_publish` approval via SensitiveActionDialog).
 *   - Shared Help/FAQ & Academy guides syndicated across tenant portals.
 *   - Platform pages, campaign landings, and SEO blog articles.
 *   - Automated SEO health checks, white-label token previews, and revision history.
 */

import { useMemo, useState } from "react";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { StatusBadge } from "@/components/platform/status";
import { DrawerReadOnlyNotice } from "@/components/platform/drawer-parts";
import { exportToCsv } from "@/lib/platform/export-utils";
import { recordAudit, useConsoleStore } from "@/lib/platform/console-store";
import { useTenants } from "@/lib/platform/tenant-store";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "@/hooks/use-toast";
import {
  ALL_CONTENT_TYPES,
  analyzeContentSeo,
  archiveContent,
  CONTENT_LOCALES,
  CONTENT_TYPE_META,
  deleteContent,
  duplicateContent,
  listContent,
  publishContent,
  requestLegalReview,
  restoreContentRevision,
  runSeoAudit,
  submitForLegalReview,
  SYNDICATION_LABELS,
  useContentVersion,
  type ContentItem,
  type ContentStatus,
  type ContentType,
} from "@/lib/platform/content-store";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileCheck,
  FileJson,
  FileText,
  Globe,
  HelpCircle,
  History,
  Layers,
  Lock,
  Newspaper,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  ContentInspectorDrawer,
  ContentStudioDrawer,
  type StudioSubTab,
} from "./content-management-drawers";

const TYPE_ICONS: Record<ContentType, typeof FileText> = {
  legal: FileCheck,
  disclosure: ShieldAlert,
  faq: HelpCircle,
  academy: BookOpen,
  page: FileText,
  landing: Globe,
  blog: Newspaper,
};

const STATUS_TONES: Record<ContentStatus, "success" | "warning" | "info" | "muted"> = {
  published: "success",
  draft: "warning",
  review: "info",
  scheduled: "info",
  archived: "muted",
};

interface AuditDisplayRow {
  id: string;
  at: string;
  actor: string;
  action: string;
  target: string;
  severity: "info" | "warning" | "critical";
  detail: string;
}

const BASELINE_CONTENT_AUDIT: AuditDisplayRow[] = [
  {
    id: "caud-seed-1",
    at: "2026-12-20T14:00:00.000Z",
    actor: "Legal & Treasury",
    action: "content.legal_review",
    target: "cnt-005",
    severity: "warning",
    detail: 'Routed "Refund, Dispute & Chargeback Policy" for counsel review (locked)',
  },
  {
    id: "caud-seed-2",
    at: "2026-10-08T08:30:00.000Z",
    actor: "Legal Team",
    action: "content.legal_review",
    target: "cnt-004",
    severity: "warning",
    detail: 'Routed "Cookie & Telemetry Consent Policy" for counsel review (locked)',
  },
  {
    id: "caud-seed-3",
    at: "2026-10-05T10:00:00.000Z",
    actor: "Legal Team",
    action: "content.legal_approved_publish",
    target: "cnt-001",
    severity: "info",
    detail: 'Published "Terms of Service" (/legal/terms) across 14 adopting prop firms',
  },
];

function SeoBadge({ score }: { score: number }) {
  const cls =
    score >= 80
      ? "border-emerald-500/35 text-emerald-700 dark:text-emerald-300"
      : score >= 60
        ? "border-amber-500/35 text-amber-700 dark:text-amber-300"
        : "border-rose-500/35 text-rose-700 dark:text-rose-300";
  return (
    <Badge variant="outline" className={cn("font-mono text-[10px] tabular-nums", cls)}>
      SEO {score}
    </Badge>
  );
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function ContentManagementPage() {
  const { user, navigate, isImpersonating } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly =
    isImpersonating || roleProfile.accessLevel === "Read-only review";
  const actor = user?.name ?? "Console operator";
  const consoleState = useConsoleStore();
  const tenants = useTenants();

  const propFirms = useMemo(
    () => tenants.filter((t) => t.id !== "platform").map((t) => ({ id: t.id, name: t.name })),
    [tenants],
  );

  useContentVersion();
  const content = listContent();

  const [activeTab, setActiveTab] = useState("inventory");
  const [typeFilter, setTypeFilter] = useState<"all" | ContentType>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | ContentStatus>("all");
  const [localeFilter, setLocaleFilter] = useState<string>("all");

  // Studio & Inspector drawers
  const [studioOpen, setStudioOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ContentItem | null>(null);
  const [studioSubTab, setStudioSubTab] = useState<StudioSubTab>("author");
  const [inspectingId, setInspectingId] = useState<string | null>(null);

  // Dialogs
  const [legalReviewDialogOpen, setLegalReviewDialogOpen] = useState(false);
  const [legalNote, setLegalNote] = useState("");
  const [legalPublishTarget, setLegalPublishTarget] = useState<ContentItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ContentItem | null>(null);

  // Audit filters
  const [auditSearch, setAuditSearch] = useState("");
  const [auditSeverityFilter, setAuditSeverityFilter] = useState<
    "all" | "info" | "warning" | "critical"
  >("all");

  const inspectingItem = useMemo(
    () => (inspectingId ? content.find((c) => c.id === inspectingId) ?? null : null),
    [content, inspectingId],
  );

  // Derived collections
  const filteredContent = useMemo(() => {
    return content.filter((item) => {
      if (typeFilter !== "all" && item.type !== typeFilter) return false;
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (localeFilter !== "all" && item.locale !== localeFilter) return false;
      return true;
    });
  }, [content, typeFilter, statusFilter, localeFilter]);

  const legalDocs = useMemo(
    () => content.filter((c) => c.type === "legal" || c.type === "disclosure"),
    [content],
  );
  const eligibleToRouteLegal = useMemo(
    () => legalDocs.filter((c) => c.status !== "review"),
    [legalDocs],
  );

  const syndicatedDocs = useMemo(
    () => content.filter((c) => c.syndication !== "platform_only"),
    [content],
  );

  const seoFindings = useMemo(
    () =>
      content
        .map((item) => ({ item, seo: analyzeContentSeo(item) }))
        .filter((x) => x.seo.score < 80)
        .sort((a, b) => a.seo.score - b.seo.score),
    [content],
  );

  const stats = useMemo(() => {
    const published = content.filter((c) => c.status === "published").length;
    const inReview = content.filter((c) => c.status === "review").length;
    const avgSeo = content.length
      ? Math.round(content.reduce((sum, c) => sum + c.seoScore, 0) / content.length)
      : 0;
    const drifted = content.filter((c) => c.overriddenTenantCount > 0).length;
    const totalViews = content.reduce((sum, c) => sum + c.views, 0);
    return { total: content.length, published, inReview, avgSeo, drifted, totalViews };
  }, [content]);

  const auditRows = useMemo<AuditDisplayRow[]>(() => {
    const live: AuditDisplayRow[] = consoleState.audit
      .filter((entry) => entry.action.toLowerCase().startsWith("content."))
      .map((entry) => ({
        id: entry.id,
        at: typeof entry.at === "number" ? new Date(entry.at).toISOString() : String(entry.at),
        actor: entry.actor,
        action: entry.action,
        target: entry.target ?? "—",
        severity: entry.severity,
        detail: entry.detail ?? "",
      }));
    const merged = [...live, ...BASELINE_CONTENT_AUDIT];
    const q = auditSearch.trim().toLowerCase();
    return merged.filter((r) => {
      if (auditSeverityFilter !== "all" && r.severity !== auditSeverityFilter) return false;
      if (
        q &&
        !r.action.toLowerCase().includes(q) &&
        !r.actor.toLowerCase().includes(q) &&
        !r.target.toLowerCase().includes(q) &&
        !r.detail.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [consoleState.audit, auditSearch, auditSeverityFilter]);

  // Handlers
  const openCreateStudio = () => {
    if (isReadOnly) return;
    setEditingItem(null);
    setStudioSubTab("author");
    setStudioOpen(true);
  };

  const openEditStudio = (item: ContentItem, tab: StudioSubTab = "author") => {
    if (isReadOnly) return;
    setInspectingId(null);
    setEditingItem(item);
    setStudioSubTab(tab);
    setStudioOpen(true);
  };

  const handleDirectPublish = (item: ContentItem) => {
    if (isReadOnly) return;
    if (item.status === "review") {
      toast({
        title: "Legal review lock active",
        description: "Use Approve Legal & Publish for two-operator approval.",
        variant: "destructive",
      });
      return;
    }
    const published = publishContent(item.id, actor);
    if (published) {
      toast({
        title: "Published live",
        description: `"${published.title}" published and CDN purge queued.`,
      });
    }
  };

  const handleSubmitSingleReview = (item: ContentItem) => {
    if (isReadOnly) return;
    const updated = submitForLegalReview(item.id, actor);
    if (updated) {
      toast({
        title: "Routed to Counsel Review",
        description: `"${updated.title}" is now locked from direct publish.`,
      });
    }
  };

  const handleConfirmBatchLegalReview = () => {
    const routed = requestLegalReview(actor);
    if (routed.length > 0 && legalNote.trim()) {
      recordAudit({
        actor,
        action: "content.legal_review_note",
        target: "legal-documents",
        detail: `Counsel review note: ${legalNote.trim()}`,
        severity: "info",
      });
    }
    toast({
      title: routed.length > 0 ? "Counsel review requested" : "No documents eligible",
      description:
        routed.length > 0
          ? `${routed.length} legal/disclosure document(s) locked for review.`
          : "All legal documents are already in review.",
    });
    setLegalNote("");
    setLegalReviewDialogOpen(false);
  };

  const handleArchive = (item: ContentItem) => {
    if (isReadOnly) return;
    const archived = archiveContent(item.id, actor);
    if (archived) {
      toast({
        title: "Archived",
        description: `"${archived.title}" moved to archive.`,
      });
    }
  };

  const handleDuplicate = (item: ContentItem) => {
    if (isReadOnly) return;
    const copy = duplicateContent(item.id, actor);
    if (copy) {
      toast({
        title: "Duplicated as draft",
        description: `Created "${copy.title}" (${copy.slug}).`,
      });
    }
  };

  const handleRestoreRevision = (item: ContentItem, revVersion: number) => {
    if (isReadOnly) return;
    const restored = restoreContentRevision(item.id, revVersion, actor);
    if (restored) {
      toast({
        title: `Restored v${revVersion}`,
        description: `Saved as v${restored.version} on "${restored.title}".`,
      });
    }
  };

  const handleRunSeoAudit = () => {
    const count = runSeoAudit(actor);
    setActiveTab("seo");
    toast({
      title: "Automated SEO audit complete",
      description: `Re-scored ${count} documents across 6 deterministic checks.`,
    });
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    if (deleteContent(deleteTarget.id, actor)) {
      if (inspectingId === deleteTarget.id) setInspectingId(null);
      toast({
        title: "Content deleted",
        description: `Deleted "${deleteTarget.title}" (${deleteTarget.slug}).`,
      });
    }
    setDeleteTarget(null);
  };

  const handleExportCsv = () => {
    exportToCsv(
      filteredContent,
      [
        { key: "id", header: "ID", value: (c) => c.id },
        { key: "title", header: "Title", value: (c) => c.title },
        { key: "type", header: "Type", value: (c) => c.type },
        { key: "slug", header: "Slug", value: (c) => c.slug },
        { key: "locale", header: "Locale", value: (c) => c.locale },
        { key: "status", header: "Status", value: (c) => c.status },
        { key: "syndication", header: "Syndication", value: (c) => c.syndication },
        { key: "jurisdiction", header: "Jurisdiction", value: (c) => c.jurisdiction ?? "" },
        { key: "version", header: "Version", value: (c) => c.version },
        { key: "seoScore", header: "SEO Score", value: (c) => c.seoScore },
        { key: "views", header: "Views", value: (c) => c.views },
      ],
      `content-management-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      total: filteredContent.length,
      items: filteredContent,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `content-management-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast({ title: "JSON snapshot exported", description: "Content repository downloaded." });
  };

  const columns: Column<ContentItem>[] = [
    {
      key: "title",
      header: "Document",
      sortValue: (c) => c.title,
      cell: (item) => {
        const Icon = TYPE_ICONS[item.type];
        return (
          <div className="flex items-start gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-muted/40 text-primary">
              <Icon className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="truncate text-xs font-semibold text-foreground">{item.title}</span>
                {item.requiresReacceptance && (
                  <Badge variant="destructive" className="h-4 px-1 text-[9px]">
                    Re-Sign
                  </Badge>
                )}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-muted-foreground">
                <span>{item.slug}</span>
                <span>·</span>
                <span className="uppercase">{item.locale}</span>
                <span>·</span>
                <span>v{item.version}</span>
              </div>
            </div>
          </div>
        );
      },
    },
    {
      key: "type",
      header: "Type & Scope",
      sortValue: (c) => c.type,
      cell: (item) => (
        <div className="space-y-0.5">
          <Badge variant="outline" className="text-[10px]">
            {CONTENT_TYPE_META[item.type].shortLabel}
          </Badge>
          <div className="text-[10px] text-muted-foreground whitespace-nowrap">
            {SYNDICATION_LABELS[item.syndication]}
          </div>
        </div>
      ),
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
      cell: (item) => (
        <span className="font-mono text-xs tabular-nums">{item.views.toLocaleString()}</span>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortValue: (c) => c.status,
      cell: (item) => <StatusBadge tone={STATUS_TONES[item.status]}>{item.status}</StatusBadge>,
    },
    {
      key: "actions",
      header: "Actions",
      cell: (item) => (
        <div className="flex flex-wrap items-center justify-end gap-0.5" onClick={(e) => e.stopPropagation()}>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 w-7 p-0"
            aria-label={`Inspect ${item.title}`}
            onClick={() => setInspectingId(item.id)}
          >
            <Eye className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 w-7 p-0"
            aria-label={`Edit ${item.title}`}
            disabled={isReadOnly}
            onClick={() => openEditStudio(item, "author")}
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 w-7 p-0"
            aria-label={`Duplicate ${item.title}`}
            disabled={isReadOnly}
            onClick={() => handleDuplicate(item)}
          >
            <Copy className="h-3.5 w-3.5" />
          </Button>
          {item.status === "draft" && (
            <>
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-[11px]"
                disabled={isReadOnly}
                onClick={() =>
                  CONTENT_TYPE_META[item.type].counselLocked
                    ? handleSubmitSingleReview(item)
                    : handleDirectPublish(item)
                }
              >
                {CONTENT_TYPE_META[item.type].counselLocked ? (
                  <>
                    <Lock className="me-1 h-3 w-3" /> Route Review
                  </>
                ) : (
                  <>
                    <Send className="me-1 h-3 w-3" /> Publish
                  </>
                )}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-7 w-7 p-0 text-destructive hover:text-destructive"
                aria-label={`Delete ${item.title}`}
                disabled={isReadOnly}
                onClick={() => setDeleteTarget(item)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </>
          )}
          {item.status === "review" && (
            <>
              <Button size="sm" variant="outline" className="h-7 px-2 text-[11px]" disabled>
                <Lock className="me-1 h-3 w-3" /> Locked
              </Button>
              <Button
                size="sm"
                className="h-7 px-2 text-[11px] whitespace-nowrap"
                disabled={isReadOnly}
                onClick={() => setLegalPublishTarget(item)}
              >
                <ShieldCheck className="me-1 h-3 w-3" /> Approve Legal &amp; Publish
              </Button>
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <Page className="gap-5">
      <PageContent className="gap-5">
        {/* Editorial Command Header */}
        <header className="rounded-xl border border-border bg-card px-5 py-4 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-primary/25 bg-primary/10 text-primary">
                  <FileText className="h-4 w-4" />
                </div>
                <h1 className="font-serif text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
                  Content Management
                </h1>
                <StatusBadge tone={stats.inReview > 0 ? "warning" : "success"}>
                  {stats.inReview > 0
                    ? `${stats.inReview} item${stats.inReview === 1 ? "" : "s"} legal-locked`
                    : "All clear · no legal locks"}
                </StatusBadge>
                <Badge variant="outline" className="font-mono text-[10px] uppercase">
                  {stats.total} Docs · 7 Types
                </Badge>
              </div>
              <p className="max-w-3xl text-xs text-muted-foreground">
                Single source of truth for white-label prop firm legal agreements, CFTC/GDPR risk disclosures, shared Help/FAQ &amp; Academy guides, and corporate SEO pages — with token syndication, immutable revisions, and two-operator legal publish locks.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={handleRunSeoAudit}
                className="h-8 gap-1.5 text-xs"
              >
                <Search className="h-3.5 w-3.5" /> SEO Audit
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handleExportJson}
                className="h-8 gap-1.5 text-xs"
              >
                <FileJson className="h-3.5 w-3.5" /> Export JSON
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handleExportCsv}
                disabled={filteredContent.length === 0}
                className="h-8 gap-1.5 text-xs"
              >
                <Download className="h-3.5 w-3.5" /> Export CSV
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate("ai-copilot")}
                className="h-8 gap-1.5 text-xs"
              >
                <Sparkles className="h-3.5 w-3.5 text-primary" /> Ask Copilot
              </Button>
              <Button
                size="sm"
                disabled={isReadOnly}
                onClick={openCreateStudio}
                className="h-8 gap-1.5 text-xs"
              >
                <Plus className="h-3.5 w-3.5" /> New Content
              </Button>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-border/70 pt-3">
            <span className="mr-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Connected Controls:
            </span>
            {[
              { viewId: "approval-center", label: "Approval Center" },
              { viewId: "global-consent-ledger", label: "Global Consent" },
              { viewId: "compliance-reports", label: "Compliance Reports" },
              { viewId: "residency-report", label: "Data Residency" },
              { viewId: "knowledge-base", label: "Knowledge Base" },
              { viewId: "announcements", label: "Announcements" },
              { viewId: "template-library-admin", label: "Template Library" },
              { viewId: "audit-log", label: "Audit Log" },
            ].map((item) => (
              <Button
                key={item.viewId}
                variant="ghost"
                size="sm"
                className="h-7 gap-1 px-2 text-xs"
                onClick={() => navigate(item.viewId)}
              >
                <ExternalLink className="h-3 w-3" /> {item.label}
              </Button>
            ))}
          </div>
        </header>

        {isReadOnly && <DrawerReadOnlyNotice />}

        {/* 5-Card Interactive KPI Strip */}
        <section
          aria-label="Content governance metrics"
          className="grid grid-cols-2 gap-3 lg:grid-cols-5"
        >
          {[
            {
              label: "Published & Live",
              value: `${stats.published} / ${stats.total}`,
              hint: `${Math.round((stats.published / Math.max(1, stats.total)) * 100)}% live on CDN`,
              icon: CheckCircle2,
              onClick: () => {
                setActiveTab("inventory");
                setStatusFilter("published");
              },
            },
            {
              label: "Legal Review Locks",
              value: String(stats.inReview),
              hint: "Requires 2-operator approval",
              icon: Lock,
              accent: stats.inReview > 0 ? "text-amber-600 dark:text-amber-400" : "text-foreground",
              onClick: () => setActiveTab("legal"),
            },
            {
              label: "Avg SEO Score",
              value: `${stats.avgSeo}/100`,
              hint: `${seoFindings.length} item${seoFindings.length === 1 ? "" : "s"} below 80`,
              icon: Globe,
              accent: stats.avgSeo >= 75 ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400",
              onClick: () => setActiveTab("seo"),
            },
            {
              label: "Tenant Overrides",
              value: String(stats.drifted),
              hint: "Docs with firm-level drift",
              icon: Layers,
              onClick: () => setActiveTab("syndication"),
            },
            {
              label: "Cumulative Views",
              value: stats.totalViews.toLocaleString(),
              hint: "Across platform & portals",
              icon: Eye,
              onClick: () => setActiveTab("inventory"),
            },
          ].map((kpi) => {
            const Icon = kpi.icon;
            return (
              <button
                key={kpi.label}
                type="button"
                onClick={kpi.onClick}
                className="group rounded-xl border border-border bg-card p-3.5 text-left transition-colors hover:border-primary/40 hover:bg-muted/20"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-muted-foreground">{kpi.label}</span>
                  <Icon className="h-3.5 w-3.5 text-muted-foreground group-hover:text-primary" />
                </div>
                <div className={cn("mt-1.5 font-mono text-xl font-bold tabular-nums", kpi.accent ?? "text-foreground")}>
                  {kpi.value}
                </div>
                <div className="mt-0.5 text-[11px] text-muted-foreground">{kpi.hint}</div>
              </button>
            );
          })}
        </section>

        {/* Top-Level Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
          <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 bg-muted/40 p-1">
            <TabsTrigger value="inventory" className="gap-1.5 text-xs">
              <FileText className="h-3.5 w-3.5" /> Content Inventory ({content.length})
            </TabsTrigger>
            <TabsTrigger value="legal" className="gap-1.5 text-xs">
              <ShieldCheck className="h-3.5 w-3.5" /> Legal Governance ({legalDocs.length})
            </TabsTrigger>
            <TabsTrigger value="syndication" className="gap-1.5 text-xs">
              <Layers className="h-3.5 w-3.5" /> White-Label Syndication
            </TabsTrigger>
            <TabsTrigger value="seo" className="gap-1.5 text-xs">
              <Globe className="h-3.5 w-3.5" /> SEO Health ({seoFindings.length} issues)
            </TabsTrigger>
            <TabsTrigger value="audit" className="gap-1.5 text-xs">
              <History className="h-3.5 w-3.5" /> Audit History
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: INVENTORY */}
          <TabsContent value="inventory" className="space-y-4">
            <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  size="sm"
                  className="h-7 px-2.5 text-[11px]"
                  variant={typeFilter === "all" ? "default" : "outline"}
                  onClick={() => setTypeFilter("all")}
                >
                  All ({content.length})
                </Button>
                {ALL_CONTENT_TYPES.map((t) => {
                  const count = content.filter((c) => c.type === t).length;
                  return (
                    <Button
                      key={t}
                      size="sm"
                      className="h-7 px-2.5 text-[11px]"
                      variant={typeFilter === t ? "default" : "outline"}
                      onClick={() => setTypeFilter(t)}
                    >
                      {CONTENT_TYPE_META[t].shortLabel} ({count})
                    </Button>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  value={statusFilter}
                  onValueChange={(v) => setStatusFilter(v as "all" | ContentStatus)}
                >
                  <SelectTrigger className="h-8 w-40 text-xs" aria-label="Filter by status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All statuses</SelectItem>
                    <SelectItem value="published">Published</SelectItem>
                    <SelectItem value="draft">Draft</SelectItem>
                    <SelectItem value="review">In Legal Review</SelectItem>
                    <SelectItem value="scheduled">Scheduled</SelectItem>
                    <SelectItem value="archived">Archived</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={localeFilter} onValueChange={setLocaleFilter}>
                  <SelectTrigger className="h-8 w-36 text-xs" aria-label="Filter by locale">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All locales</SelectItem>
                    {CONTENT_LOCALES.map((l) => (
                      <SelectItem key={l.code} value={l.code}>
                        {l.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <Card className="border-border/80">
              <CardContent className="p-4">
                <DataTable
                  columns={columns}
                  data={filteredContent}
                  rowKey={(c) => c.id}
                  pageSize={10}
                  onRowClick={(item) => setInspectingId(item.id)}
                  searchableText={(c) => `${c.title} ${c.slug} ${c.type} ${c.author} ${c.keywords.join(" ")}`}
                  searchPlaceholder="Search documents by title, slug, keyword, or author…"
                  emptyTitle="No documents match these filters"
                  emptyDescription="Adjust filters or create a new document in Content Studio."
                />
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 2: LEGAL & RISK DISCLOSURE GOVERNANCE */}
          <TabsContent value="legal">
            <Card>
              <CardHeader className="border-b border-border pb-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                      <ShieldCheck className="h-4 w-4 text-primary" /> Legal &amp; Risk Disclosure Governance ({legalDocs.length})
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Binding agreements and regulatory disclaimers require two-operator counsel approval (`content.legal_publish`) before publishing live.
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={isReadOnly || eligibleToRouteLegal.length === 0}
                    onClick={() => setLegalReviewDialogOpen(true)}
                  >
                    <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Route All for Counsel Review
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-[11px]">Document</TableHead>
                        <TableHead className="text-[11px]">Jurisdiction</TableHead>
                        <TableHead className="text-[11px]">Effective</TableHead>
                        <TableHead className="text-[11px]">Re-Accept</TableHead>
                        <TableHead className="text-[11px]">Status</TableHead>
                        <TableHead className="text-right text-[11px]">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {legalDocs.map((doc) => (
                        <TableRow key={doc.id}>
                          <TableCell>
                            <div className="text-xs font-semibold text-foreground">{doc.title}</div>
                            <div className="font-mono text-[10px] text-muted-foreground">
                              {doc.slug} · {doc.locale.toUpperCase()} · v{doc.version}
                            </div>
                          </TableCell>
                          <TableCell className="text-xs">{doc.jurisdiction ?? "Global"}</TableCell>
                          <TableCell className="font-mono text-xs text-muted-foreground">
                            {doc.effectiveDate ?? "Immediate"}
                          </TableCell>
                          <TableCell>
                            {doc.requiresReacceptance ? (
                              <Badge variant="destructive" className="text-[10px]">
                                Required
                              </Badge>
                            ) : (
                              <span className="text-xs text-muted-foreground">Optional</span>
                            )}
                          </TableCell>
                          <TableCell>
                            <StatusBadge tone={STATUS_TONES[doc.status]}>{doc.status}</StatusBadge>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 px-2 text-[11px]"
                                onClick={() => setInspectingId(doc.id)}
                              >
                                Inspect
                              </Button>
                              {doc.status === "review" ? (
                                <Button
                                  size="sm"
                                  className="h-7 px-2 text-[11px]"
                                  disabled={isReadOnly}
                                  onClick={() => setLegalPublishTarget(doc)}
                                >
                                  <ShieldCheck className="mr-1 h-3 w-3" /> Approve Legal &amp; Publish
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 px-2 text-[11px]"
                                  disabled={isReadOnly}
                                  onClick={() => handleSubmitSingleReview(doc)}
                                >
                                  <Lock className="mr-1 h-3 w-3" /> Send to Review
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 3: WHITE-LABEL SYNDICATION */}
          <TabsContent value="syndication">
            <Card>
              <CardHeader className="border-b border-border pb-3">
                <h2 className="text-sm font-semibold text-foreground">
                  Multi-Tenant White-Label Syndication ({syndicatedDocs.length})
                </h2>
                <p className="text-xs text-muted-foreground">
                  Track how canonical templates propagate to prop firms and monitor tenant-level overrides or legal drift.
                </p>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-[11px]">Document</TableHead>
                        <TableHead className="text-[11px]">Scope</TableHead>
                        <TableHead className="text-right text-[11px]">Adopting Firms</TableHead>
                        <TableHead className="text-right text-[11px]">Overrides</TableHead>
                        <TableHead className="text-[11px]">Drift Check</TableHead>
                        <TableHead className="text-right text-[11px]">Preview</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {syndicatedDocs.map((doc) => {
                        const hasLegalDrift =
                          doc.overriddenTenantCount > 0 && CONTENT_TYPE_META[doc.type].counselLocked;
                        return (
                          <TableRow key={doc.id}>
                            <TableCell>
                              <div className="text-xs font-semibold text-foreground">{doc.title}</div>
                              <div className="font-mono text-[10px] text-muted-foreground">{doc.slug}</div>
                            </TableCell>
                            <TableCell className="text-xs">{SYNDICATION_LABELS[doc.syndication]}</TableCell>
                            <TableCell className="text-right font-mono text-xs tabular-nums">
                              {doc.adoptedTenantCount}
                            </TableCell>
                            <TableCell className="text-right font-mono text-xs tabular-nums">
                              {doc.overriddenTenantCount}
                            </TableCell>
                            <TableCell>
                              {hasLegalDrift ? (
                                <StatusBadge tone="warning">Legal Drift</StatusBadge>
                              ) : doc.overriddenTenantCount > 0 ? (
                                <StatusBadge tone="info">Custom Copy</StatusBadge>
                              ) : (
                                <StatusBadge tone="success">Synced</StatusBadge>
                              )}
                            </TableCell>
                            <TableCell className="text-right">
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 px-2 text-[11px]"
                                onClick={() => setInspectingId(doc.id)}
                              >
                                <Eye className="mr-1 h-3 w-3" /> Preview
                              </Button>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 4: AUTOMATED SEO DESK */}
          <TabsContent value="seo" className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {[
                {
                  label: "Excellent (80–100)",
                  count: content.filter((c) => c.seoScore >= 80).length,
                  cls: "text-emerald-700 dark:text-emerald-400",
                },
                {
                  label: "Needs Work (60–79)",
                  count: content.filter((c) => c.seoScore >= 60 && c.seoScore < 80).length,
                  cls: "text-amber-700 dark:text-amber-400",
                },
                {
                  label: "Critical (<60)",
                  count: content.filter((c) => c.seoScore < 60).length,
                  cls: "text-rose-700 dark:text-rose-400",
                },
              ].map((b) => (
                <Card key={b.label}>
                  <CardContent className="flex items-center justify-between p-4">
                    <span className="text-xs font-medium text-muted-foreground">{b.label}</span>
                    <span className={cn("font-mono text-2xl font-bold tabular-nums", b.cls)}>
                      {b.count}
                    </span>
                  </CardContent>
                </Card>
              ))}
            </div>

            <Card>
              <CardHeader className="border-b border-border pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-foreground">
                      Actionable SEO Findings ({seoFindings.length})
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Items scoring below 80 across meta title, description, clean slug, headings, word depth, and keywords.
                    </p>
                  </div>
                  <Button size="sm" variant="outline" onClick={handleRunSeoAudit}>
                    <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Run Full SEO Audit
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="divide-y divide-border p-0">
                {seoFindings.length === 0 ? (
                  <div className="p-8 text-center text-sm text-emerald-700 dark:text-emerald-400">
                    All documents score 80 or above.
                  </div>
                ) : (
                  seoFindings.map(({ item, seo }) => {
                    const issues = seo.checks.filter((c) => c.status !== "pass");
                    return (
                      <div key={item.id} className="flex flex-wrap items-start justify-between gap-4 p-4">
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-foreground">{item.title}</span>
                            <SeoBadge score={seo.score} />
                            <code className="font-mono text-[10px] text-muted-foreground">{item.slug}</code>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {issues.map((iss) => (
                              <Badge
                                key={iss.id}
                                variant="outline"
                                className={cn(
                                  "text-[10px]",
                                  iss.status === "fail"
                                    ? "border-destructive/40 text-destructive"
                                    : "border-amber-500/40 text-amber-800 dark:text-amber-300",
                                )}
                              >
                                {iss.label}
                              </Badge>
                            ))}
                          </div>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={isReadOnly}
                          onClick={() => openEditStudio(item, "seo")}
                        >
                          <Sparkles className="mr-1.5 h-3.5 w-3.5 text-primary" /> Fix in Studio
                        </Button>
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 5: AUDIT HISTORY */}
          <TabsContent value="audit">
            <Card>
              <CardHeader className="border-b border-border pb-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-foreground">
                      Content &amp; Legal Audit History ({auditRows.length})
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Live `content.*` audit entries merged with baseline governance checkpoints.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative w-48">
                      <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                      <Input
                        value={auditSearch}
                        onChange={(e) => setAuditSearch(e.target.value)}
                        placeholder="Search audit events..."
                        className="h-8 pl-8 text-xs"
                      />
                    </div>
                    <Select
                      value={auditSeverityFilter}
                      onValueChange={(v) =>
                        setAuditSeverityFilter(v as "all" | "info" | "warning" | "critical")
                      }
                    >
                      <SelectTrigger className="h-8 w-32 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Severity</SelectItem>
                        <SelectItem value="info">Info</SelectItem>
                        <SelectItem value="warning">Warning</SelectItem>
                        <SelectItem value="critical">Critical</SelectItem>
                      </SelectContent>
                    </Select>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 text-xs"
                      onClick={() => navigate("audit-log")}
                    >
                      <ExternalLink className="mr-1.5 h-3 w-3" /> Platform Audit Log
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-[11px]">Timestamp</TableHead>
                        <TableHead className="text-[11px]">Action</TableHead>
                        <TableHead className="text-[11px]">Actor</TableHead>
                        <TableHead className="text-[11px]">Target</TableHead>
                        <TableHead className="text-[11px]">Severity</TableHead>
                        <TableHead className="text-[11px]">Detail</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {auditRows.map((row) => (
                        <TableRow key={row.id}>
                          <TableCell className="whitespace-nowrap font-mono text-[11px] text-muted-foreground">
                            {formatDate(row.at)}
                          </TableCell>
                          <TableCell className="font-mono text-[11px] font-medium text-foreground">
                            {row.action}
                          </TableCell>
                          <TableCell className="text-xs">{row.actor}</TableCell>
                          <TableCell className="font-mono text-[11px] text-muted-foreground">
                            {row.target}
                          </TableCell>
                          <TableCell>
                            <StatusBadge
                              tone={
                                row.severity === "critical"
                                  ? "danger"
                                  : row.severity === "warning"
                                    ? "warning"
                                    : "muted"
                              }
                            >
                              {row.severity}
                            </StatusBadge>
                          </TableCell>
                          <TableCell className="max-w-md text-xs text-muted-foreground">
                            {row.detail}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </PageContent>

      {/* Studio Drawer */}
      <ContentStudioDrawer
        open={studioOpen}
        onOpenChange={setStudioOpen}
        editingItem={editingItem}
        initialSubTab={studioSubTab}
        propFirms={propFirms}
        actor={actor}
        isReadOnly={isReadOnly}
        onSaved={(saved) => setInspectingId(saved.id)}
      />

      {/* Inspector Drawer */}
      <ContentInspectorDrawer
        item={inspectingItem}
        onClose={() => setInspectingId(null)}
        propFirms={propFirms}
        isReadOnly={isReadOnly}
        onEdit={openEditStudio}
        onDirectPublish={handleDirectPublish}
        onRequestLegalPublish={(target) => {
          setInspectingId(null);
          setLegalPublishTarget(target);
        }}
        onSubmitForReview={handleSubmitSingleReview}
        onArchive={handleArchive}
        onRestoreRevision={handleRestoreRevision}
      />

      {/* Batch Legal Counsel Review Dialog */}
      <Dialog open={legalReviewDialogOpen} onOpenChange={setLegalReviewDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Route Legal Documents for Counsel Review</DialogTitle>
            <DialogDescription>
              Documents routed to review are locked from direct publishing until two-operator counsel sign-off.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="max-h-48 space-y-1.5 overflow-y-auto">
              {eligibleToRouteLegal.map((doc) => (
                <div key={doc.id} className="flex items-center justify-between rounded-md border px-3 py-2 text-xs">
                  <span className="font-medium">{doc.title}</span>
                  <code className="text-muted-foreground">{doc.slug}</code>
                </div>
              ))}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="batch-legal-note" className="text-xs">
                Instructions for Legal Counsel (optional)
              </Label>
              <Textarea
                id="batch-legal-note"
                rows={3}
                value={legalNote}
                onChange={(e) => setLegalNote(e.target.value)}
                placeholder="Highlight regulatory jurisdiction updates, CFTC clauses, or GDPR changes…"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLegalReviewDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleConfirmBatchLegalReview} disabled={eligibleToRouteLegal.length === 0}>
              Route {eligibleToRouteLegal.length} Document{eligibleToRouteLegal.length === 1 ? "" : "s"}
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
          consequence="Lifts the legal review lock and publishes this document live across adopting prop firm portals after a second operator approves."
          blastRadius={[
            `Document ${legalPublishTarget.slug} transitions from "review" to "published"`,
            legalPublishTarget.requiresReacceptance
              ? "Active traders will be prompted to re-accept on next login"
              : "Syndicated immediately to inheriting prop firms",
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

      {/* Delete Confirmation Dialog */}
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
                ? `Permanently removes "${deleteTarget.title}" (${deleteTarget.slug}).`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleConfirmDelete}
            >
              Delete Draft
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
