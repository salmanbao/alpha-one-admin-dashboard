"use client";

/**
 * Standardized drawers and safe Markdown white-label preview for Content Management:
 *   1. SafeMarkdownPreview — XSS-safe React renderer supporting `##` headings,
 *      bullet lists, `**bold**`, `` `code` ``, and white-label `{{token}}` interpolation.
 *   2. ContentStudioDrawer (`size="xl"`) — 4-tab authoring studio (Author, Legal &
 *      Scheduling, Automated SEO & SERP Preview, White-Label Live Preview).
 *   3. ContentInspectorDrawer (`size="lg"`) — inspect metadata, counsel locks,
 *      white-label rendering, SEO checklist, and immutable revision history.
 */

import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  ALL_CONTENT_TYPES,
  analyzeContentSeo,
  CONTENT_LOCALES,
  CONTENT_TYPE_META,
  createContent,
  interpolateWhiteLabelTokens,
  LEGAL_JURISDICTIONS,
  SYNDICATION_LABELS,
  updateContent,
  validateContentInput,
  WHITE_LABEL_TOKENS,
  type ContentItem,
  type ContentStatus,
  type ContentType,
  type LegalJurisdiction,
  type SyndicationScope,
} from "@/lib/platform/content-store";
import {
  DrawerCopyButton,
  DrawerReadOnlyNotice,
  DrawerSection,
} from "@/components/platform/drawer-parts";
import { StatusBadge } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Eye,
  FileCheck,
  FileText,
  Globe,
  History,
  Lock,
  Pencil,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";

export type StudioSubTab = "author" | "legal" | "seo" | "preview";

const STATUS_TONES: Record<ContentStatus, "success" | "warning" | "info" | "muted"> = {
  published: "success",
  draft: "warning",
  review: "info",
  scheduled: "info",
  archived: "muted",
};

function buildTenantTokenVars(firmName: string, effectiveDate?: string): Record<string, string> {
  const slug = firmName.toLowerCase().replace(/[^a-z0-9]+/g, "") || "alphacapital";
  return {
    tenant_name: firmName,
    legal_entity: `${firmName} Ltd.`,
    support_email: `support@${slug}.example`,
    jurisdiction: "Saint Lucia / EU",
    currency: "USD",
    max_payout_split: "90%",
    effective_date: effectiveDate || "2027-01-01",
  };
}

function renderInlineMarkdown(line: string): ReactNode[] {
  const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-foreground">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-muted px-1 py-0.5 font-mono text-[11px] text-foreground"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

export function SafeMarkdownPreview({
  body,
  vars,
}: {
  body: string;
  vars: Record<string, string>;
}) {
  const rendered = interpolateWhiteLabelTokens(body, vars);
  const blocks = rendered.split(/\n{2,}/);

  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-5 text-sm leading-relaxed text-foreground/90">
      {blocks.map((block, i) => {
        const trimmed = block.trim();
        if (!trimmed) return null;
        if (trimmed.startsWith("## ")) {
          return (
            <h3
              key={i}
              className="border-b border-border/60 pb-1 font-serif text-base font-semibold text-foreground"
            >
              {trimmed.slice(3)}
            </h3>
          );
        }
        if (trimmed.startsWith("# ")) {
          return (
            <h2 key={i} className="font-serif text-lg font-semibold text-foreground">
              {trimmed.slice(2)}
            </h2>
          );
        }
        const lines = trimmed.split("\n");
        if (lines.every((l) => l.trim().startsWith("- "))) {
          return (
            <ul key={i} className="list-disc space-y-1 pl-5 text-xs leading-relaxed">
              {lines.map((l, idx) => (
                <li key={idx}>{renderInlineMarkdown(l.trim().slice(2))}</li>
              ))}
            </ul>
          );
        }
        return (
          <p key={i} className="whitespace-pre-wrap text-xs leading-relaxed">
            {renderInlineMarkdown(trimmed)}
          </p>
        );
      })}
    </div>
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

export function ContentStudioDrawer({
  open,
  onOpenChange,
  editingItem,
  initialSubTab = "author",
  propFirms,
  actor,
  isReadOnly,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingItem: ContentItem | null;
  initialSubTab?: StudioSubTab;
  propFirms: Array<{ id: string; name: string }>;
  actor: string;
  isReadOnly: boolean;
  onSaved: (item: ContentItem) => void;
}) {
  const [subTab, setSubTab] = useState<StudioSubTab>(initialSubTab);
  const [title, setTitle] = useState("");
  const [type, setType] = useState<ContentType>("page");
  const [slug, setSlug] = useState("");
  const [locale, setLocale] = useState("en");
  const [status, setStatus] = useState<ContentStatus>("draft");
  const [syndication, setSyndication] = useState<SyndicationScope>("all_tenants");
  const [targetTenantIds, setTargetTenantIds] = useState<string[]>([]);
  const [body, setBody] = useState("");

  const [jurisdiction, setJurisdiction] = useState<LegalJurisdiction>("Global");
  const [effectiveDate, setEffectiveDate] = useState("2027-01-01");
  const [requiresReacceptance, setRequiresReacceptance] = useState(false);
  const [scheduledPublishAt, setScheduledPublishAt] = useState("");

  const [metaTitle, setMetaTitle] = useState("");
  const [metaDescription, setMetaDescription] = useState("");
  const [canonicalUrl, setCanonicalUrl] = useState("");
  const [keywordsRaw, setKeywordsRaw] = useState("");

  const [previewFirmName, setPreviewFirmName] = useState(propFirms[0]?.name ?? "Alpha Capital");

  useEffect(() => {
    if (!open) return;
    setSubTab(initialSubTab);
    setPreviewFirmName(propFirms[0]?.name ?? "Alpha Capital");
    if (editingItem) {
      setTitle(editingItem.title);
      setType(editingItem.type);
      setSlug(editingItem.slug);
      setLocale(editingItem.locale);
      setStatus(editingItem.status);
      setSyndication(editingItem.syndication);
      setTargetTenantIds([...editingItem.targetTenantIds]);
      setBody(editingItem.body);
      setJurisdiction(editingItem.jurisdiction ?? "Global");
      setEffectiveDate(editingItem.effectiveDate ?? "2027-01-01");
      setRequiresReacceptance(editingItem.requiresReacceptance);
      setScheduledPublishAt(editingItem.scheduledPublishAt ?? "");
      setMetaTitle(editingItem.metaTitle);
      setMetaDescription(editingItem.metaDescription);
      setCanonicalUrl(editingItem.canonicalUrl ?? "");
      setKeywordsRaw(editingItem.keywords.join(", "));
    } else {
      setTitle("");
      setType("disclosure");
      setSlug("/legal/new-disclosure");
      setLocale("en");
      setStatus("draft");
      setSyndication("all_tenants");
      setTargetTenantIds([]);
      setBody(
        "## Overview\n\nThis document governs services provided by **{{legal_entity}}** (\"{{tenant_name}}\").\n\n## Key Terms\n\n- Contact support via `{{support_email}}`.\n- Effective date: {{effective_date}}.",
      );
      setJurisdiction("Global");
      setEffectiveDate("2027-01-01");
      setRequiresReacceptance(true);
      setScheduledPublishAt("");
      setMetaTitle("");
      setMetaDescription("");
      setCanonicalUrl("");
      setKeywordsRaw("prop firm, compliance");
    }
  }, [open, editingItem?.id, initialSubTab]);

  const keywords = useMemo(
    () =>
      keywordsRaw
        .split(",")
        .map((k) => k.trim())
        .filter(Boolean),
    [keywordsRaw],
  );

  const seoResult = useMemo(
    () =>
      analyzeContentSeo({
        title,
        slug,
        metaTitle,
        metaDescription,
        body,
        keywords,
      }),
    [title, slug, metaTitle, metaDescription, body, keywords],
  );

  const errors = useMemo(
    () =>
      validateContentInput({
        title,
        slug,
        body,
        status,
        scheduledPublishAt,
      }),
    [title, slug, body, status, scheduledPublishAt],
  );

  const hasErrors = Object.keys(errors).length > 0;
  const isCounselType = CONTENT_TYPE_META[type].counselLocked;

  const handleAutoOptimizeMeta = () => {
    if (isReadOnly) return;
    const baseTitle = title.trim() || "PFaaS Documentation";
    setMetaTitle(`${baseTitle} — {{tenant_name}} Guide`.slice(0, 58));
    setMetaDescription(
      `Official ${CONTENT_TYPE_META[type].label.toLowerCase()} for {{tenant_name}} covering policies, trading rules, compliance safeguards, and trader support.`,
    );
    if (keywords.length < 2) {
      setKeywordsRaw(`${type}, prop firm, ${baseTitle.toLowerCase().split(" ").slice(0, 2).join(" ")}`);
    }
    toast({
      title: "SEO metadata optimized",
      description: "Populated target meta title, description, and focus keywords.",
    });
  };

  const handleSave = () => {
    if (isReadOnly || hasErrors) return;
    const payload = {
      title: title.trim(),
      type,
      slug: slug.trim(),
      locale,
      status: editingItem ? editingItem.status : status,
      body,
      metaTitle: metaTitle.trim() || title.trim(),
      metaDescription: metaDescription.trim(),
      canonicalUrl: canonicalUrl.trim() || undefined,
      keywords,
      syndication,
      targetTenantIds: syndication === "selected_tenants" ? targetTenantIds : [],
      jurisdiction: isCounselType ? jurisdiction : undefined,
      effectiveDate: isCounselType ? effectiveDate : undefined,
      requiresReacceptance,
      scheduledPublishAt: status === "scheduled" ? scheduledPublishAt.trim() : undefined,
    };

    const saved = editingItem
      ? updateContent(editingItem.id, payload, actor)
      : createContent(payload, actor);

    if (saved) {
      toast({
        title: editingItem ? "Content saved" : "Draft created",
        description: `"${saved.title}" v${saved.version} (SEO ${saved.seoScore}).`,
      });
      onSaved(saved);
      onOpenChange(false);
    }
  };

  const toggleTenant = (id: string) => {
    if (isReadOnly) return;
    setTargetTenantIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const previewVars = useMemo(
    () => buildTenantTokenVars(previewFirmName, effectiveDate),
    [previewFirmName, effectiveDate],
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent size="xl" className="flex flex-col p-0">
        <SheetHeader className="border-b border-border px-6 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <SheetTitle className="flex items-center gap-2 text-base">
                <FileText className="h-4 w-4 text-primary" />
                {editingItem ? `Edit — ${editingItem.title}` : "New Content Studio"}
              </SheetTitle>
              <SheetDescription className="text-xs">
                Author white-label Markdown content, configure legal jurisdiction &amp; re-acceptance flags, optimize SEO metadata, and preview live per prop firm.
              </SheetDescription>
            </div>
            <Badge
              variant="outline"
              className={cn(
                "font-mono text-xs tabular-nums",
                seoResult.score >= 80
                  ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
                  : seoResult.score >= 60
                    ? "border-amber-500/40 text-amber-700 dark:text-amber-300"
                    : "border-rose-500/40 text-rose-700 dark:text-rose-300",
              )}
            >
              SEO {seoResult.score}/100
            </Badge>
          </div>
        </SheetHeader>

        <SheetBody className="flex-1 overflow-y-auto px-6 py-5">
          {isReadOnly && (
            <div className="mb-4">
              <DrawerReadOnlyNotice />
            </div>
          )}

          <Tabs value={subTab} onValueChange={(v) => setSubTab(v as StudioSubTab)} className="space-y-4">
            <TabsList className="grid w-full grid-cols-4 bg-muted/40">
              <TabsTrigger value="author" className="gap-1.5 text-xs">
                <Pencil className="h-3.5 w-3.5" /> Author
              </TabsTrigger>
              <TabsTrigger value="legal" className="gap-1.5 text-xs">
                <FileCheck className="h-3.5 w-3.5" /> Legal &amp; Schedule
              </TabsTrigger>
              <TabsTrigger value="seo" className="gap-1.5 text-xs">
                <Globe className="h-3.5 w-3.5" /> SEO &amp; SERP
              </TabsTrigger>
              <TabsTrigger value="preview" className="gap-1.5 text-xs">
                <Eye className="h-3.5 w-3.5" /> White-Label Preview
              </TabsTrigger>
            </TabsList>

            {/* AUTHOR */}
            <TabsContent value="author" className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="studio-title" className="text-xs">
                    Document Title
                  </Label>
                  <Input
                    id="studio-title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Simulated Trading Risk Disclosure"
                    disabled={isReadOnly}
                  />
                  {errors.title && <p className="text-[11px] text-destructive">{errors.title}</p>}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="studio-type" className="text-xs">
                    Content Type
                  </Label>
                  <Select
                    value={type}
                    onValueChange={(v) => setType(v as ContentType)}
                    disabled={isReadOnly}
                  >
                    <SelectTrigger id="studio-type">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ALL_CONTENT_TYPES.map((t) => (
                        <SelectItem key={t} value={t}>
                          {CONTENT_TYPE_META[t].label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="studio-locale" className="text-xs">
                    Locale
                  </Label>
                  <Select value={locale} onValueChange={setLocale} disabled={isReadOnly}>
                    <SelectTrigger id="studio-locale">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CONTENT_LOCALES.map((l) => (
                        <SelectItem key={l.code} value={l.code}>
                          {l.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="studio-slug" className="text-xs">
                    URL Slug
                  </Label>
                  <Input
                    id="studio-slug"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    placeholder="/legal/risk-disclosure"
                    disabled={isReadOnly}
                    className="font-mono text-xs"
                  />
                  {errors.slug && <p className="text-[11px] text-destructive">{errors.slug}</p>}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="studio-syndication" className="text-xs">
                    Tenant Syndication Scope
                  </Label>
                  <Select
                    value={syndication}
                    onValueChange={(v) => setSyndication(v as SyndicationScope)}
                    disabled={isReadOnly}
                  >
                    <SelectTrigger id="studio-syndication">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(Object.keys(SYNDICATION_LABELS) as SyndicationScope[]).map((s) => (
                        <SelectItem key={s} value={s}>
                          {SYNDICATION_LABELS[s]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {syndication === "selected_tenants" && (
                <div className="space-y-1.5 rounded-lg border border-border bg-muted/15 p-3">
                  <div className="text-[11px] font-medium text-muted-foreground">
                    Select Target Prop Firms
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {propFirms.map((f) => (
                      <Button
                        key={f.id}
                        type="button"
                        size="sm"
                        variant={targetTenantIds.includes(f.id) ? "default" : "outline"}
                        className="h-7 text-xs"
                        disabled={isReadOnly}
                        onClick={() => toggleTenant(f.id)}
                      >
                        {f.name}
                      </Button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label htmlFor="studio-body" className="text-xs font-semibold">
                    Markdown Document Body
                  </Label>
                  <div className="flex flex-wrap items-center gap-1">
                    {[
                      { label: "+ Section", snippet: "\n\n## New Section\n\nDescribe policy details here." },
                      { label: "+ Rule List", snippet: "\n\n- Rule one\n- Rule two\n- Rule three" },
                      { label: "+ Risk Callout", snippet: "\n\n## Important Risk Warning\n\n**Simulated capital only.** Contact `{{support_email}}` for clarification." },
                    ].map((s) => (
                      <Button
                        key={s.label}
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isReadOnly}
                        className="h-6 px-2 text-[10px]"
                        onClick={() => setBody((prev) => `${prev}${s.snippet}`)}
                      >
                        {s.label}
                      </Button>
                    ))}
                  </div>
                </div>
                <Textarea
                  id="studio-body"
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  rows={12}
                  disabled={isReadOnly}
                  className="font-mono text-xs leading-relaxed"
                />
                {errors.body && <p className="text-[11px] text-destructive">{errors.body}</p>}
              </div>

              <div className="space-y-1.5 rounded-lg border border-border bg-muted/15 p-3">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Insert White-Label Token
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {WHITE_LABEL_TOKENS.map((t) => (
                    <button
                      key={t.token}
                      type="button"
                      disabled={isReadOnly}
                      onClick={() => setBody((prev) => `${prev} {{${t.token}}}`)}
                      className="rounded bg-primary/10 px-2 py-0.5 font-mono text-[10px] text-primary hover:bg-primary/20 disabled:opacity-50"
                      title={t.label}
                    >
                      {`{{${t.token}}}`}
                    </button>
                  ))}
                </div>
              </div>
            </TabsContent>

            {/* LEGAL & SCHEDULE */}
            <TabsContent value="legal" className="space-y-4">
              {isCounselType && (
                <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/35 bg-amber-500/5 p-3.5 text-xs">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <div>
                    <div className="font-semibold text-foreground">
                      Counsel-Locked Content Classification
                    </div>
                    <p className="mt-0.5 text-muted-foreground">
                      Legal documents and Risk Disclosures require two-operator approval (`content.legal_publish`) once routed to Counsel Review before going live on tenant portals.
                    </p>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="studio-jurisdiction" className="text-xs">
                    Legal Jurisdiction
                  </Label>
                  <Select
                    value={jurisdiction}
                    onValueChange={(v) => setJurisdiction(v as LegalJurisdiction)}
                    disabled={isReadOnly}
                  >
                    <SelectTrigger id="studio-jurisdiction">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {LEGAL_JURISDICTIONS.map((j) => (
                        <SelectItem key={j} value={j}>
                          {j}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="studio-effective-date" className="text-xs">
                    Effective Date
                  </Label>
                  <Input
                    id="studio-effective-date"
                    type="date"
                    value={effectiveDate}
                    onChange={(e) => setEffectiveDate(e.target.value)}
                    disabled={isReadOnly}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between rounded-lg border border-border bg-muted/20 p-3.5">
                <div>
                  <div className="text-xs font-semibold text-foreground">
                    Require Trader Re-Acceptance
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    Prompts active traders across adopting prop firms to re-sign on next login after publish.
                  </div>
                </div>
                <Switch
                  checked={requiresReacceptance}
                  onCheckedChange={setRequiresReacceptance}
                  disabled={isReadOnly}
                  aria-label="Require trader re-acceptance"
                />
              </div>

              {!editingItem && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="studio-initial-status" className="text-xs">
                      Initial Status
                    </Label>
                    <Select
                      value={status}
                      onValueChange={(v) => setStatus(v as ContentStatus)}
                      disabled={isReadOnly}
                    >
                      <SelectTrigger id="studio-initial-status">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="draft">Draft</SelectItem>
                        <SelectItem value="review">Route to Counsel Review</SelectItem>
                        <SelectItem value="scheduled">Scheduled Publish</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {status === "scheduled" && (
                    <div className="space-y-1.5">
                      <Label htmlFor="studio-sched-at" className="text-xs">
                        Publish Timestamp (ISO)
                      </Label>
                      <Input
                        id="studio-sched-at"
                        value={scheduledPublishAt}
                        onChange={(e) => setScheduledPublishAt(e.target.value)}
                        placeholder="2027-01-10T14:00:00Z"
                        disabled={isReadOnly}
                        className="font-mono text-xs"
                      />
                      {errors.scheduledPublishAt && (
                        <p className="text-[11px] text-destructive">{errors.scheduledPublishAt}</p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </TabsContent>

            {/* SEO & SERP */}
            <TabsContent value="seo" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-muted-foreground">
                  Deterministic SEO readiness computed live across title, description, slug, headings, depth, and keywords.
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isReadOnly}
                  onClick={handleAutoOptimizeMeta}
                  className="h-7 gap-1.5 text-xs"
                >
                  <Sparkles className="h-3.5 w-3.5 text-primary" /> Auto-Optimize Meta
                </Button>
              </div>

              <div className="space-y-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="studio-meta-title" className="text-xs">
                      SEO Meta Title
                    </Label>
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {metaTitle.length}/60
                    </span>
                  </div>
                  <Input
                    id="studio-meta-title"
                    value={metaTitle}
                    onChange={(e) => setMetaTitle(e.target.value)}
                    disabled={isReadOnly}
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="studio-meta-desc" className="text-xs">
                      Meta Description
                    </Label>
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {metaDescription.length}/160
                    </span>
                  </div>
                  <Textarea
                    id="studio-meta-desc"
                    rows={3}
                    value={metaDescription}
                    onChange={(e) => setMetaDescription(e.target.value)}
                    disabled={isReadOnly}
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="studio-keywords" className="text-xs">
                      Focus Keywords (comma-separated)
                    </Label>
                    <Input
                      id="studio-keywords"
                      value={keywordsRaw}
                      onChange={(e) => setKeywordsRaw(e.target.value)}
                      placeholder="prop firm, risk disclosure, cftc"
                      disabled={isReadOnly}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="studio-canonical" className="text-xs">
                      Canonical URL (optional)
                    </Label>
                    <Input
                      id="studio-canonical"
                      value={canonicalUrl}
                      onChange={(e) => setCanonicalUrl(e.target.value)}
                      placeholder="https://portal.example/legal/terms"
                      disabled={isReadOnly}
                      className="font-mono text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* SERP Snippet Preview */}
              <div className="rounded-lg border border-border bg-muted/15 p-4">
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Search Engine Snippet Preview
                </div>
                <div className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                  https://portal.{previewFirmName.toLowerCase().replace(/[^a-z0-9]/g, "") || "firm"}.example{slug || "/"}
                </div>
                <div className="mt-0.5 text-base font-medium text-primary">
                  {interpolateWhiteLabelTokens(metaTitle || title || "Untitled Document", previewVars)}
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {interpolateWhiteLabelTokens(
                    metaDescription || "Add a 90–160 character description to control how this page appears in search results.",
                    previewVars,
                  )}
                </p>
              </div>

              <div className="space-y-1.5">
                {seoResult.checks.map((chk) => (
                  <div
                    key={chk.id}
                    className="flex items-center justify-between gap-2 rounded-md border border-border bg-card px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      {chk.status === "pass" ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      ) : chk.status === "warn" ? (
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5 text-destructive" />
                      )}
                      <span className="font-medium text-foreground">{chk.label}</span>
                    </div>
                    <span className="text-[11px] text-muted-foreground">{chk.detail}</span>
                  </div>
                ))}
              </div>
            </TabsContent>

            {/* WHITE-LABEL PREVIEW */}
            <TabsContent value="preview" className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-muted-foreground">
                  Preview how white-label tokens render when syndicated to a prop firm&apos;s trader portal.
                </div>
                <Select value={previewFirmName} onValueChange={setPreviewFirmName}>
                  <SelectTrigger className="h-8 w-48 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {propFirms.map((f) => (
                      <SelectItem key={f.id} value={f.name}>
                        {f.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <SafeMarkdownPreview body={body} vars={previewVars} />
            </TabsContent>
          </Tabs>
        </SheetBody>

        <SheetFooter className="border-t border-border px-6 py-3">
          <div className="flex w-full items-center justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button size="sm" disabled={isReadOnly || hasErrors} onClick={handleSave}>
              {editingItem ? "Save New Revision" : "Create Draft"}
            </Button>
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

export function ContentInspectorDrawer({
  item,
  onClose,
  propFirms,
  isReadOnly,
  onEdit,
  onDirectPublish,
  onRequestLegalPublish,
  onSubmitForReview,
  onArchive,
  onRestoreRevision,
}: {
  item: ContentItem | null;
  onClose: () => void;
  propFirms: Array<{ id: string; name: string }>;
  isReadOnly: boolean;
  onEdit: (item: ContentItem, subTab?: StudioSubTab) => void;
  onDirectPublish: (item: ContentItem) => void;
  onRequestLegalPublish: (item: ContentItem) => void;
  onSubmitForReview: (item: ContentItem) => void;
  onArchive: (item: ContentItem) => void;
  onRestoreRevision: (item: ContentItem, revVersion: number) => void;
}) {
  const [previewFirmName, setPreviewFirmName] = useState(propFirms[0]?.name ?? "Alpha Capital");

  useEffect(() => {
    if (propFirms[0]?.name) setPreviewFirmName(propFirms[0].name);
  }, [propFirms]);

  const seo = useMemo(() => (item ? analyzeContentSeo(item) : null), [item]);
  const vars = useMemo(
    () => buildTenantTokenVars(previewFirmName, item?.effectiveDate),
    [previewFirmName, item?.effectiveDate],
  );

  return (
    <Sheet open={item !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent size="lg" className="flex flex-col p-0">
        <SheetHeader className="border-b border-border px-6 py-4">
          <SheetTitle className="text-base">{item?.title ?? "Document Inspector"}</SheetTitle>
          <SheetDescription className="text-xs">
            {item ? `${CONTENT_TYPE_META[item.type].label} · ${item.slug}` : ""}
          </SheetDescription>
          {item && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <Badge variant="outline" className="text-[10px] uppercase">
                {item.locale} · v{item.version}
              </Badge>
              <StatusBadge tone={STATUS_TONES[item.status]}>{item.status}</StatusBadge>
              <Badge variant="secondary" className="font-mono text-[10px]">
                SEO {item.seoScore}
              </Badge>
              {item.requiresReacceptance && (
                <Badge variant="destructive" className="text-[10px]">
                  Re-Acceptance Required
                </Badge>
              )}
              <DrawerCopyButton value={item.id} label="Copy ID" />
              <DrawerCopyButton value={item.slug} label="Copy Slug" />
            </div>
          )}
        </SheetHeader>

        <SheetBody className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {isReadOnly && <DrawerReadOnlyNotice />}

          {item && (
            <>
              {item.status === "review" && (
                <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3.5 text-xs">
                  <div className="flex items-start gap-2">
                    <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                    <div>
                      <div className="font-semibold text-foreground">
                        Counsel Review Lock Active
                      </div>
                      <p className="mt-0.5 text-muted-foreground">
                        Direct publish is disabled. Requires two-operator approval (`content.legal_publish`) before syndication.
                      </p>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    disabled={isReadOnly}
                    onClick={() => onRequestLegalPublish(item)}
                  >
                    <ShieldCheck className="mr-1.5 h-3.5 w-3.5" /> Approve Legal &amp; Publish
                  </Button>
                </div>
              )}

              <DrawerSection title="Governance & Syndication">
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {[
                    { label: "Syndication", value: SYNDICATION_LABELS[item.syndication] },
                    { label: "Jurisdiction", value: item.jurisdiction ?? "N/A" },
                    { label: "Effective Date", value: item.effectiveDate ?? "Immediate" },
                    { label: "Adopting Firms", value: `${item.adoptedTenantCount} (${item.overriddenTenantCount} overridden)` },
                    { label: "Views", value: item.views.toLocaleString() },
                    { label: "Author", value: item.author },
                  ].map((tile) => (
                    <div key={tile.label} className="rounded-lg border border-border bg-muted/20 px-3 py-2">
                      <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                        {tile.label}
                      </div>
                      <div className="mt-0.5 text-xs font-semibold text-foreground">{tile.value}</div>
                    </div>
                  ))}
                </div>
              </DrawerSection>

              <DrawerSection
                title="White-Label Rendered Preview"
                action={
                  <Select value={previewFirmName} onValueChange={setPreviewFirmName}>
                    <SelectTrigger className="h-7 w-44 text-[11px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {propFirms.map((f) => (
                        <SelectItem key={f.id} value={f.name}>
                          {f.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                }
              >
                <SafeMarkdownPreview body={item.body} vars={vars} />
              </DrawerSection>

              {seo && (
                <DrawerSection
                  title="Automated SEO Checklist"
                  badge={
                    <Badge variant="outline" className="font-mono text-[10px]">
                      {seo.score}/100
                    </Badge>
                  }
                >
                  <div className="space-y-1.5">
                    {seo.checks.map((c) => (
                      <div
                        key={c.id}
                        className="flex items-center justify-between gap-2 rounded-md border border-border bg-card px-3 py-1.5 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          {c.status === "pass" ? (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                          ) : c.status === "warn" ? (
                            <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                          ) : (
                            <XCircle className="h-3.5 w-3.5 text-destructive" />
                          )}
                          <span>{c.label}</span>
                        </div>
                        <span className="text-[11px] text-muted-foreground">{c.detail}</span>
                      </div>
                    ))}
                  </div>
                </DrawerSection>
              )}

              <DrawerSection
                title="Revision History"
                badge={
                  <Badge variant="outline" className="font-mono text-[10px]">
                    <History className="mr-1 h-3 w-3" /> {item.revisions.length}
                  </Badge>
                }
              >
                <div className="overflow-x-auto rounded-lg border border-border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-[11px]">Version</TableHead>
                        <TableHead className="text-[11px]">Note</TableHead>
                        <TableHead className="text-[11px]">Author</TableHead>
                        <TableHead className="text-[11px]">Timestamp</TableHead>
                        <TableHead className="text-right text-[11px]">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {item.revisions.map((rev) => (
                        <TableRow key={rev.version}>
                          <TableCell className="font-mono text-xs font-semibold">v{rev.version}</TableCell>
                          <TableCell className="text-xs">{rev.note}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">{rev.savedBy}</TableCell>
                          <TableCell className="font-mono text-[11px] text-muted-foreground">
                            {formatDate(rev.savedAt)}
                          </TableCell>
                          <TableCell className="text-right">
                            {rev.version === item.version ? (
                              <StatusBadge tone="success">Current</StatusBadge>
                            ) : (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-6 px-2 text-[10px]"
                                disabled={isReadOnly}
                                onClick={() => onRestoreRevision(item, rev.version)}
                              >
                                <RotateCcw className="mr-1 h-3 w-3" /> Restore
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </DrawerSection>
            </>
          )}
        </SheetBody>

        <SheetFooter className="border-t border-border px-6 py-3">
          {item && (
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <Button variant="outline" size="sm" onClick={onClose}>
                Close
              </Button>
              <div className="flex flex-wrap items-center gap-2">
                {item.status !== "archived" && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={isReadOnly}
                    onClick={() => onArchive(item)}
                  >
                    <Archive className="mr-1.5 h-3.5 w-3.5" /> Archive
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  disabled={isReadOnly}
                  onClick={() => onEdit(item, "author")}
                >
                  <Pencil className="mr-1.5 h-3.5 w-3.5" /> Edit in Studio
                </Button>
                {item.status === "draft" && !CONTENT_TYPE_META[item.type].counselLocked && (
                  <Button
                    size="sm"
                    disabled={isReadOnly}
                    onClick={() => onDirectPublish(item)}
                  >
                    <Send className="mr-1.5 h-3.5 w-3.5" /> Publish
                  </Button>
                )}
                {item.status === "draft" && CONTENT_TYPE_META[item.type].counselLocked && (
                  <Button
                    size="sm"
                    disabled={isReadOnly}
                    onClick={() => onSubmitForReview(item)}
                  >
                    <Lock className="mr-1.5 h-3.5 w-3.5" /> Route to Counsel
                  </Button>
                )}
                {item.status === "review" && (
                  <Button
                    size="sm"
                    disabled={isReadOnly}
                    onClick={() => onRequestLegalPublish(item)}
                  >
                    <ShieldCheck className="mr-1.5 h-3.5 w-3.5" /> Approve Legal &amp; Publish
                  </Button>
                )}
              </div>
            </div>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
