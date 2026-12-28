"use client";

/**
 * Shared Template Library Admin (M7 §11.2) — operator-side curation of the
 * global template set (the M4.5 library's source of truth).
 *
 * Persisted via `template-library-store.ts` (`useSharedTemplates`), which
 * auto-extracts template variables (including `{{promo_code}}` on `imp-3`).
 * Deprecations route through `SensitiveActionDialog` (`template.deprecate`).
 * Zero nested Sheet+Dialog: Editor closes before opening PublishDialog.
 */

import { useEffect, useMemo, useState } from "react";
import { Page, PageContent } from "@/components/platform/page";
import { PageAsyncBoundary, EmptyState } from "@/components/platform/guards";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  useSharedTemplates,
  ELIGIBLE_TENANT_TEMPLATES,
  extractTemplateVariables,
  saveSharedTemplate,
  setSharedTemplateStatus,
  promoteTenantTemplate,
  type SharedTemplateRecord,
  type SharedTemplateStatus,
  type SharedTemplateCategory,
  type SharedTemplateVariable,
  type EligibleTenantTemplate,
} from "@/lib/platform/template-library-store";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetBody, SheetContent, SheetFooter, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuTrigger, DropdownMenuSeparator, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  LayoutTemplate,
  Plus,
  FileUp,
  FileText,
  Pencil,
  UploadCloud,
  Eye,
  CheckCircle2,
  AlertTriangle,
  Ban,
  ScrollText,
  Globe,
  Sparkles,
  Download,
  Lock,
  Archive,
  Clock,
} from "lucide-react";

const localeFlags: Record<string, string> = {
  en: "🇬🇧",
  de: "🇩🇪",
  fr: "🇫🇷",
  es: "🇪🇸",
  pt: "🇧🇷",
  ja: "🇯🇵",
};

const categories: SharedTemplateCategory[] = ["Lifecycle", "Campaign", "Transactional", "Digest"];

const statusTone: Record<SharedTemplateStatus, "success" | "warning" | "muted"> = {
  Published: "success",
  Draft: "warning",
  Deprecated: "muted",
};

function usedVariables(content: Record<string, string>): string[] {
  const found = new Set<string>();
  Object.values(content).forEach((body) => {
    const matches = body.match(/\{\{\s*[\w.]+\s*\}\}/g) ?? [];
    matches.forEach((m) => found.add(m.replace(/\s+/g, "")));
  });
  return [...found];
}

function offendingVariables(t: SharedTemplateRecord): string[] {
  const known = new Set(t.variables.map((v) => v.variable));
  return usedVariables(t.content).filter((v) => !known.has(v));
}

function PreviewBody({ body, variables }: { body: string; variables: SharedTemplateVariable[] }) {
  const known = new Map(variables.map((v) => [v.variable, v.example]));
  const parts = body.split(/(\{\{\s*[\w.]+\s*\}\})/g);
  return (
    <p className="text-sm leading-relaxed">
      {parts.map((part, i) => {
        const normalized = part.replace(/\s+/g, "");
        if (/^\{\{[\w.]+\}\}$/.test(normalized)) {
          const example = known.get(normalized);
          return example !== undefined ? (
            <span key={i} className="rounded bg-primary/10 px-1 font-medium text-primary">
              {example}
            </span>
          ) : (
            <span
              key={i}
              className="rounded bg-rose-100 px-1 font-medium text-rose-700 dark:bg-rose-950 dark:text-rose-400"
            >
              {normalized}
            </span>
          );
        }
        return <span key={i}>{part}</span>;
      })}
    </p>
  );
}

function Thumbnail({ name, status }: { name: string; status: SharedTemplateStatus }) {
  return (
    <div
      className={cn(
        "flex h-10 w-10 shrink-0 items-center justify-center rounded-md border",
        status === "Published" && "bg-emerald-50 dark:bg-emerald-950/30",
        status === "Draft" && "bg-muted",
        status === "Deprecated" && "bg-muted/50 opacity-70",
      )}
      aria-hidden="true"
    >
      <FileText className="h-4 w-4 text-muted-foreground" />
      <span className="sr-only">Thumbnail placeholder for {name}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Editor drawer                                                       */
/* ------------------------------------------------------------------ */

function EditorDrawer({
  template,
  isReadOnly,
  onClose,
  onPublish,
  onSaved,
}: {
  template: SharedTemplateRecord;
  isReadOnly: boolean;
  onClose: () => void;
  onPublish: (draftContent: Record<string, string>) => void;
  onSaved: (content: Record<string, string>) => void;
}) {
  const [locale, setLocale] = useState(template.locales[0] ?? "en");
  const [draft, setDraft] = useState<Record<string, string>>(template.content);

  const previewVariables = useMemo(() => {
    const byKey = new Map(template.variables.map((v) => [v.variable, v]));
    for (const v of extractTemplateVariables(draft)) {
      if (!byKey.has(v.variable)) byKey.set(v.variable, v);
    }
    return Array.from(byKey.values());
  }, [draft, template.variables]);

  const newlyDetected = useMemo(() => {
    const declared = new Set(template.variables.map((v) => v.variable));
    return usedVariables(draft).filter((v) => !declared.has(v));
  }, [draft, template.variables]);

  const setLocaleBody = (loc: string, body: string) =>
    setDraft((prev) => ({ ...prev, [loc]: body }));

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent size="2xl">
        <SheetHeader>
          <SheetTitle className="flex flex-wrap items-center gap-2">
            {template.name}
            <StatusBadge tone={statusTone[template.status]}>{template.status}</StatusBadge>
            <Badge variant="outline" className="font-mono text-[10px] tabular-nums">
              v{template.version}
            </Badge>
          </SheetTitle>
          <SheetDescription>
            Content editor per locale, variable dictionary, and sample-data preview. Variables are
            auto-extracted and persisted on save.
          </SheetDescription>
        </SheetHeader>

        <SheetBody className="space-y-5">
          <Tabs value={locale} onValueChange={setLocale}>
            <TabsList>
              {template.locales.map((loc) => (
                <TabsTrigger key={loc} value={loc}>
                  {localeFlags[loc] ?? "🌐"} {loc.toUpperCase()}
                </TabsTrigger>
              ))}
            </TabsList>
            {template.locales.map((loc) => (
              <TabsContent key={loc} value={loc} className="mt-3">
                <Label className="text-xs" htmlFor={`body-${loc}`}>
                  Body ({loc})
                </Label>
                <Textarea
                  id={`body-${loc}`}
                  value={draft[loc] ?? ""}
                  disabled={isReadOnly}
                  onChange={(e) => setLocaleBody(loc, e.target.value)}
                  rows={5}
                  className="mt-1 text-sm"
                />
                <p className="mt-1 text-[10px] tabular-nums text-muted-foreground">
                  {(draft[loc] ?? "").length} characters
                </p>
              </TabsContent>
            ))}
          </Tabs>

          {/* Variable dictionary */}
          <section>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                <ScrollText className="h-3.5 w-3.5" /> Variable dictionary
              </h3>
              <Badge variant="outline" className="text-[10px] tabular-nums">
                {previewVariables.length} keys
              </Badge>
            </div>
            <div className="overflow-hidden rounded-lg border">
              <table className="w-full">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="px-3 py-2 text-start text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Variable
                    </th>
                    <th className="px-3 py-2 text-start text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Description
                    </th>
                    <th className="px-3 py-2 text-start text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Example
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {previewVariables.map((v) => (
                    <tr key={v.variable}>
                      <td className="px-3 py-2">
                        <code className="rounded bg-muted px-1.5 py-0.5 text-xs font-semibold">
                          {v.variable}
                        </code>
                      </td>
                      <td className="px-3 py-2 text-xs text-muted-foreground">{v.description}</td>
                      <td className="px-3 py-2 text-xs">{v.example}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {newlyDetected.length > 0 ? (
              <div className="mt-2 rounded-md border border-sky-500/30 bg-sky-50/40 px-3 py-2 text-xs text-sky-800 dark:bg-sky-950/20 dark:text-sky-300">
                <span className="flex items-center gap-1 font-semibold">
                  <Sparkles className="h-3.5 w-3.5" /> New variables will be added to the dictionary on save:
                </span>
                <span className="mt-1 flex flex-wrap gap-1">
                  {newlyDetected.map((u) => (
                    <code key={u} className="rounded bg-background px-1.5 py-0.5">
                      {u}
                    </code>
                  ))}
                </span>
              </div>
            ) : (
              <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" /> All
                referenced variables validate against the dictionary.
              </p>
            )}
          </section>

          {/* Preview with sample tenant data */}
          <section>
            <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
              <Eye className="h-3.5 w-3.5" /> Preview · sample tenant data
            </h3>
            <div className="rounded-lg border bg-muted/20 p-3">
              <p className="mb-1.5 text-[10px] uppercase tracking-wide text-muted-foreground">
                Alpha Capital · {locale.toUpperCase()} · {localeFlags[locale] ?? "🌐"}
              </p>
              <PreviewBody body={draft[locale] ?? ""} variables={previewVariables} />
            </div>
          </section>
        </SheetBody>

        <SheetFooter className="flex-wrap sm:justify-between">
          <Button size="sm" variant="outline" onClick={onClose}>
            Close
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={isReadOnly}
              onClick={() => onSaved(draft)}
            >
              Save draft
            </Button>
            {template.status !== "Deprecated" ? (
              <Button
                size="sm"
                disabled={isReadOnly}
                onClick={() => {
                  onSaved(draft);
                  onPublish(draft);
                }}
              >
                <UploadCloud className="me-1 h-4 w-4" /> Publish…
              </Button>
            ) : null}
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ */
/* Publish dialog — changelog + impact preview + inline validation     */
/* ------------------------------------------------------------------ */

function PublishDialog({
  template,
  onClose,
  onConfirm,
}: {
  template: SharedTemplateRecord;
  onClose: () => void;
  onConfirm: (changelogNote: string) => void;
}) {
  const [note, setNote] = useState("");
  const [showErrors, setShowErrors] = useState(false);
  const offending = offendingVariables(template);
  const noteOk = note.trim().length >= 10;
  const varsOk = offending.length === 0;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UploadCloud className="h-4 w-4" /> Publish {template.name} — v{template.version + 1}
          </DialogTitle>
          <DialogDescription>
            Publishing creates a new version and queues update banners on every adopter tenant&apos;s
            library view.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div>
            <Label className="text-xs" htmlFor="changelog-note">
              Changelog note (required)
            </Label>
            <Textarea
              id="changelog-note"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Clarify currency wording; add {{promo_code}} example."
              className="mt-1 text-sm"
            />
            {showErrors && !noteOk ? (
              <p className="mt-1 text-xs text-destructive">
                A changelog note is required (at least 10 characters).
              </p>
            ) : null}
          </div>

          {!varsOk ? (
            <div className="rounded-md border border-rose-500/30 bg-rose-50/40 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/20 dark:text-rose-400">
              <span className="flex items-center gap-1 font-semibold">
                <AlertTriangle className="h-3.5 w-3.5" /> Publish blocked — undeclared variables:
              </span>
              <ul className="mt-1 list-disc space-y-0.5 ps-5">
                {offending.map((v) => (
                  <li key={v}>
                    <code>{v}</code>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="rounded-lg border p-3">
            <p className="text-xs font-semibold">Tenant impact preview</p>
            {template.adopters.length === 0 ? (
              <p className="mt-1 text-xs text-muted-foreground">
                No tenants adopted this template yet — publishing updates the shared set only.
              </p>
            ) : (
              <>
                <p className="mt-1 text-xs text-muted-foreground">
                  {template.adopters.length} adopter tenant(s) will see an update banner when they
                  open the library:
                </p>
                <div className="mt-2 flex flex-wrap gap-1">
                  {template.adopters.map((a) => (
                    <Badge key={a.tenant} variant="outline" className="text-[10px]">
                      {a.tenant}
                    </Badge>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              setShowErrors(true);
              if (noteOk && varsOk) onConfirm(note.trim());
            }}
          >
            <UploadCloud className="me-1 h-4 w-4" /> Publish v{template.version + 1}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export function TemplateLibraryAdminPage() {
  const { user, navigate } = usePlatform();
  const actor = user?.name ?? "operator";
  const isReadOnly = getRoleWorkspaceProfile(user).accessLevel === "Read-only review";

  const { data: loaded, loading, error, retry } = useAsyncMock(
    () => mockAsync(() => true, { delayMs: 250 }),
    [],
  );

  const templates = useSharedTemplates();
  const [statusFilter, setStatusFilter] = useState("all");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [publishId, setPublishId] = useState<string | null>(null);
  const [deprecateTarget, setDeprecateTarget] = useState<SharedTemplateRecord | null>(null);
  const [adoptionId, setAdoptionId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [newOpen, setNewOpen] = useState(false);

  const rows = useMemo(
    () => (statusFilter === "all" ? templates : templates.filter((t) => t.status === statusFilter)),
    [templates, statusFilter],
  );

  const byId = (id: string | null) => templates.find((t) => t.id === id) ?? null;

  const editing = byId(editingId);
  const publishing = byId(publishId);
  const adopting = byId(adoptionId);

  const publishedCount = useMemo(
    () => templates.filter((t) => t.status === "Published").length,
    [templates],
  );
  const draftCount = useMemo(
    () => templates.filter((t) => t.status === "Draft").length,
    [templates],
  );
  const deprecatedCount = useMemo(
    () => templates.filter((t) => t.status === "Deprecated").length,
    [templates],
  );
  const totalAdoptions = useMemo(
    () => templates.reduce((sum, t) => sum + t.adopters.length, 0),
    [templates],
  );

  const handleExportCsv = () => {
    exportToCsv(
      rows,
      [
        { key: "id", header: "ID", value: (t) => t.id },
        { key: "name", header: "Template", value: (t) => t.name },
        { key: "category", header: "Category", value: (t) => t.category },
        { key: "status", header: "Status", value: (t) => t.status },
        { key: "version", header: "Version", value: (t) => `v${t.version}` },
        { key: "locales", header: "Locales", value: (t) => t.locales.join(" ") },
        { key: "variables", header: "Variables", value: (t) => t.variables.map((v) => v.variable).join(" ") },
        { key: "adopters", header: "Adopters", value: (t) => t.adopters.length },
        { key: "updated", header: "Updated", value: (t) => t.updated },
      ],
      `shared-templates-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const saveDraft = (content: Record<string, string>) => {
    if (!editing) return;
    saveSharedTemplate({ ...editing, content }, actor, "Draft saved");
    toast({
      title: "Draft saved",
      description: `${editing.name} — content and auto-extracted variables persisted.`,
    });
  };

  const confirmPublish = (note: string) => {
    if (!publishing) return;
    const newVersion = publishing.version + 1;
    const today = new Date().toISOString().slice(0, 10);
    saveSharedTemplate(
      {
        ...publishing,
        status: "Published",
        version: newVersion,
        updated: today,
        changelog: [{ version: newVersion, note, at: today }, ...publishing.changelog],
      },
      actor,
      note,
    );
    setPublishId(null);
    toast({
      title: `Published v${newVersion}`,
      description: `${publishing.name} — update banners queued for ${publishing.adopters.length} adopter tenant(s).`,
    });
  };

  const importTemplate = (el: EligibleTenantTemplate) => {
    const promoted = promoteTenantTemplate(el, actor);
    toast({
      title: "Imported from tenant",
      description: `${promoted.name} promoted as Draft with ${promoted.variables.length} variables extracted (credit: ${el.author}, ${el.tenant}).`,
    });
  };

  const createTemplate = (name: string, category: SharedTemplateCategory) => {
    const id = `tpl-${Date.now().toString(36)}`;
    const today = new Date().toISOString().slice(0, 10);
    const content = { en: "Write the first shared body for {{firm_name}} — prices in {{currency}}." };
    saveSharedTemplate(
      {
        id,
        name,
        category,
        locales: ["en"],
        status: "Draft",
        adopters: [],
        updated: today,
        version: 1,
        content,
        variables: extractTemplateVariables(content),
        changelog: [{ version: 1, note: "Initial draft created.", at: today }],
      },
      actor,
      "Initial draft",
    );
    setNewOpen(false);
    setEditingId(id);
    toast({ title: "Draft created", description: `${name} added to the shared library as a draft.` });
  };

  const isEligibleImported = (el: EligibleTenantTemplate) =>
    templates.some(
      (t) =>
        t.name === el.name &&
        t.importedFrom?.tenant === el.tenant &&
        t.importedFrom?.author === el.author,
    );

  const columns: Column<SharedTemplateRecord>[] = [
    {
      key: "name",
      header: "Template",
      sortValue: (t) => t.name,
      cell: (t) => (
        <div className="flex items-center gap-2.5">
          <Thumbnail name={t.name} status={t.status} />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate font-medium text-foreground">{t.name}</span>
              <Badge variant="outline" className="font-mono text-[10px] tabular-nums">
                v{t.version}
              </Badge>
            </div>
            {t.importedFrom ? (
              <p className="text-[11px] text-muted-foreground">
                Imported from {t.importedFrom.tenant} · credit {t.importedFrom.author}
              </p>
            ) : (
              <p className="text-[11px] text-muted-foreground">
                {t.changelog[0]?.note ?? "No changelog yet"}
              </p>
            )}
          </div>
        </div>
      ),
    },
    {
      key: "category",
      header: "Category",
      sortValue: (t) => t.category,
      cell: (t) => (
        <Badge variant="outline" className="text-[10px]">
          {t.category}
        </Badge>
      ),
    },
    {
      key: "locales",
      header: "Locales",
      sortValue: (t) => t.locales.length,
      cell: (t) => (
        <span className="flex items-center gap-1 text-xs" title={t.locales.join(", ")}>
          <span aria-hidden="true">{t.locales.map((l) => localeFlags[l] ?? "🌐").join(" ")}</span>
          <span className="tabular-nums text-muted-foreground">{t.locales.length}</span>
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortValue: (t) => t.status,
      cell: (t) => <StatusBadge tone={statusTone[t.status]}>{t.status}</StatusBadge>,
    },
    {
      key: "adopters",
      header: "Tenants adopted",
      sortValue: (t) => t.adopters.length,
      cell: (t) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 gap-1 px-2 text-xs font-semibold tabular-nums"
              aria-label={`${t.adopters.length} tenants adopted — show list`}
            >
              {t.adopters.length}
              <Globe className="h-3 w-3 opacity-60" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56">
            <DropdownMenuLabel>Adopting tenants ({t.adopters.length})</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {t.adopters.length === 0 ? (
              <p className="px-2 py-1.5 text-xs text-muted-foreground">
                No tenant has adopted this template yet.
              </p>
            ) : (
              t.adopters.map((a) => (
                <DropdownMenuItem key={a.tenant} onSelect={(e) => e.preventDefault()}>
                  <CheckCircle2 className="me-1.5 h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span className="flex-1">{a.tenant}</span>
                  <span className="text-[10px] tabular-nums text-muted-foreground">{a.since}</span>
                </DropdownMenuItem>
              ))
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
    {
      key: "updated",
      header: "Updated",
      sortValue: (t) => t.updated,
      cell: (t) => <span className="text-xs tabular-nums text-muted-foreground">{t.updated}</span>,
    },
    {
      key: "actions",
      header: "Actions",
      cell: (t) => (
        <div className="flex flex-wrap items-center gap-1">
          <Button
            size="sm"
            variant="ghost"
            className="h-7 gap-1 px-2 text-[11px]"
            aria-label={`Edit ${t.name}`}
            onClick={() => setEditingId(t.id)}
          >
            <Pencil className="h-3 w-3" /> Edit
          </Button>
          {t.status !== "Deprecated" ? (
            <Button
              size="sm"
              variant="outline"
              disabled={isReadOnly}
              className="h-7 gap-1 px-2 text-[11px]"
              aria-label={`Publish ${t.name}`}
              onClick={() => setPublishId(t.id)}
            >
              <UploadCloud className="h-3 w-3" /> Publish
            </Button>
          ) : null}
          {t.status !== "Deprecated" ? (
            <Button
              size="sm"
              variant="destructive"
              disabled={isReadOnly}
              className="h-7 gap-1 px-2 text-[11px]"
              aria-label={`Deprecate ${t.name}`}
              onClick={() => setDeprecateTarget(t)}
            >
              <Ban className="h-3 w-3" /> Deprecate
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            className="h-7 gap-1 px-2 text-[11px]"
            aria-label={`View adoption for ${t.name}`}
            onClick={() => setAdoptionId(t.id)}
          >
            <Eye className="h-3 w-3" /> Adoption
          </Button>
        </div>
      ),
    },
  ];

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
                Shared Library · {templates.length} Templates
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Shared Template Library
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Curate the global template set: version, publish, deprecate with maker-checker
                review, promote tenant templates with auto-extracted variables, and track adoption.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              disabled={isReadOnly}
              onClick={() => setNewOpen(true)}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" /> New Template
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={isReadOnly}
              onClick={() => setImportOpen(true)}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <FileUp className="h-3.5 w-3.5" /> Import from tenant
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
          hasData={loaded !== undefined}
          loadingLabel="Loading shared templates…"
        >
          {/* ══ 4-Column Executive KPI Strip ══ */}
          <section
            aria-label="Template library metrics"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <button
              type="button"
              onClick={() => setStatusFilter((cur) => (cur === "Published" ? "all" : "Published"))}
              className={cn(
                "flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                statusFilter === "Published" && "ring-2 ring-primary/60",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Published</span>
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {publishedCount}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Click to filter live templates
              </p>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter((cur) => (cur === "Draft" ? "all" : "Draft"))}
              className={cn(
                "flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                statusFilter === "Draft" && "ring-2 ring-primary/60",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Drafts</span>
                <Clock className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {draftCount}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Pending review &amp; publish
              </p>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter((cur) => (cur === "Deprecated" ? "all" : "Deprecated"))}
              className={cn(
                "flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                statusFilter === "Deprecated" && "ring-2 ring-primary/60",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Deprecated</span>
                <Archive className="h-4 w-4 shrink-0 text-muted-foreground" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {deprecatedCount}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Blocked for new instantiation
              </p>
            </button>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Tenant Adoptions</span>
                <Globe className="h-4 w-4 shrink-0 text-primary" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {totalAdoptions}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Active instances across prop firms
              </p>
            </div>
          </section>

          {templates.length === 0 ? (
            <EmptyState
              icon={LayoutTemplate}
              title="No shared templates"
              description="The shared library is the source of truth every tenant builds campaigns from. Create a draft or promote a tenant template to begin."
              action={
                <Button size="sm" disabled={isReadOnly} onClick={() => setNewOpen(true)}>
                  <Plus className="me-1 h-4 w-4" /> New template
                </Button>
              }
            />
          ) : (
            <Card>
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-semibold">Templates</h2>
                  <Select value={statusFilter} onValueChange={setStatusFilter}>
                    <SelectTrigger className="h-8 w-[150px] text-xs" aria-label="Filter by status">
                      <SelectValue placeholder="All statuses" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All statuses</SelectItem>
                      <SelectItem value="Published">Published</SelectItem>
                      <SelectItem value="Draft">Draft</SelectItem>
                      <SelectItem value="Deprecated">Deprecated</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </CardHeader>
              <CardContent>
                <DataTable
                  columns={columns}
                  data={rows}
                  rowKey={(t) => t.id}
                  loading={loading}
                  searchableText={(t) =>
                    `${t.id} ${t.name} ${t.category} ${t.status} ${t.locales.join(" ")} ${t.variables.map((v) => v.variable).join(" ")}`
                  }
                  searchPlaceholder="Search templates, locales, variables…"
                  pageSize={8}
                  emptyTitle="No shared templates"
                  emptyDescription="No template matches this filter. Clear the filter or create a new draft."
                />
              </CardContent>
            </Card>
          )}
        </PageAsyncBoundary>
      </PageContent>

      {/* ── Editor drawer (closes cleanly before opening PublishDialog) ── */}
      {editing ? (
        <EditorDrawer
          key={`editor-${editing.id}-${editing.version}`}
          template={editing}
          isReadOnly={isReadOnly}
          onClose={() => setEditingId(null)}
          onPublish={() => {
            const targetId = editing.id;
            setEditingId(null);
            setPublishId(targetId);
          }}
          onSaved={saveDraft}
        />
      ) : null}

      {/* ── Publish dialog ────────────────────────────────────── */}
      {publishing ? (
        <PublishDialog
          key={`publish-${publishing.id}-${publishing.version}`}
          template={publishing}
          onClose={() => setPublishId(null)}
          onConfirm={confirmPublish}
        />
      ) : null}

      {/* ── Deprecate via SensitiveActionDialog (maker-checker) ── */}
      <SensitiveActionDialog
        open={Boolean(deprecateTarget)}
        onOpenChange={(open) => {
          if (!open) setDeprecateTarget(null);
        }}
        actionKey="template.deprecate"
        title={deprecateTarget ? `Deprecate "${deprecateTarget.name}"` : "Deprecate template"}
        consequence="Blocks new instantiation across all tenants while keeping existing live flows untouched."
        blastRadius={
          deprecateTarget
            ? [
                `${deprecateTarget.adopters.length} adopting tenant(s) will see a migration banner.`,
                `Recommended successor: ${deprecateTarget.successor ?? "tpl-welcome"}.`,
                "Status change is recorded in the platform audit trail.",
              ]
            : []
        }
        twoOperator
        requireReason
        approvalPayload={
          deprecateTarget
            ? {
                templateId: deprecateTarget.id,
                successor: deprecateTarget.successor ?? "tpl-welcome",
              }
            : undefined
        }
        beforeState={
          deprecateTarget
            ? { id: deprecateTarget.id, status: deprecateTarget.status, version: deprecateTarget.version }
            : undefined
        }
        afterState={
          deprecateTarget
            ? {
                id: deprecateTarget.id,
                status: "Deprecated",
                successor: deprecateTarget.successor ?? "tpl-welcome",
              }
            : undefined
        }
        onExecute={() => {
          if (!deprecateTarget) return;
          setSharedTemplateStatus(
            deprecateTarget.id,
            "Deprecated",
            actor,
            deprecateTarget.successor ?? "tpl-welcome",
          );
          toast({
            title: "Template deprecated",
            description: `${deprecateTarget.name}: new instantiation blocked everywhere.`,
          });
          setDeprecateTarget(null);
        }}
      />

      {/* ── View adoption ─────────────────────────────────────── */}
      {adopting ? (
        <Dialog open onOpenChange={(o) => !o && setAdoptionId(null)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Adoption — {adopting.name}</DialogTitle>
              <DialogDescription>
                {adopting.adopters.length} tenant(s) instantiate this template in their live flows.
              </DialogDescription>
            </DialogHeader>
            {adopting.adopters.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No tenants have adopted this template yet.
              </p>
            ) : (
              <div className="divide-y rounded-lg border">
                {adopting.adopters.map((a) => (
                  <div key={a.tenant} className="flex items-center justify-between px-3 py-2">
                    <span className="text-sm font-medium">{a.tenant}</span>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      since {a.since}
                    </span>
                  </div>
                ))}
              </div>
            )}
            <DialogFooter>
              <Button onClick={() => setAdoptionId(null)}>Close</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}

      {/* ── Import from tenant ────────────────────────────────── */}
      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileUp className="h-4 w-4" /> Import from tenant
            </DialogTitle>
            <DialogDescription>
              Promote an eligible tenant template into the shared set. Original-author credit and
              all template variables (e.g. <code>{"{{promo_code}}"}</code>) are preserved.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {ELIGIBLE_TENANT_TEMPLATES.map((el) => {
              const done = isEligibleImported(el);
              return (
                <div key={el.id} className="rounded-lg border p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{el.name}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {el.tenant} · author {el.author} · {el.category} · {el.locales.join(", ")}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">{el.snippet}</p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={done || isReadOnly}
                      onClick={() => importTemplate(el)}
                    >
                      {done ? "Imported" : "Import"}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
          <DialogFooter>
            <Button onClick={() => setImportOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── New template ──────────────────────────────────────── */}
      <NewTemplateDialog
        open={newOpen}
        onClose={() => setNewOpen(false)}
        onCreate={createTemplate}
      />
    </Page>
  );
}

/* ------------------------------------------------------------------ */
/* New template dialog                                                 */
/* ------------------------------------------------------------------ */

function NewTemplateDialog({
  open,
  onClose,
  onCreate,
}: {
  open: boolean;
  onClose: () => void;
  onCreate: (name: string, category: SharedTemplateCategory) => void;
}) {
  const [name, setName] = useState("");
  const [category, setCategory] = useState<SharedTemplateCategory>("Lifecycle");
  const [showError, setShowError] = useState(false);

  useEffect(() => {
    setName("");
    setCategory("Lifecycle");
    setShowError(false);
  }, [open]);

  const ok = name.trim().length >= 3;

  const handleClose = () => {
    setName("");
    setCategory("Lifecycle");
    setShowError(false);
    onClose();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) handleClose();
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Plus className="h-4 w-4" /> New shared template
          </DialogTitle>
          <DialogDescription>
            Creates a draft in the shared library and opens the editor.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label className="text-xs" htmlFor="tpl-name">
              Template name
            </Label>
            <Input
              id="tpl-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Challenge Result Notice"
              className="mt-1"
            />
            {showError && !ok ? (
              <p className="mt-1 text-xs text-destructive">
                Give the template a name (at least 3 characters).
              </p>
            ) : null}
          </div>
          <div>
            <Label className="text-xs">Category</Label>
            <Select value={category} onValueChange={(v) => setCategory(v as SharedTemplateCategory)}>
              <SelectTrigger className="mt-1 w-full">
                <SelectValue placeholder="Category" />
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
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={handleClose}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              setShowError(true);
              if (ok) onCreate(name.trim(), category);
            }}
          >
            Create draft
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
