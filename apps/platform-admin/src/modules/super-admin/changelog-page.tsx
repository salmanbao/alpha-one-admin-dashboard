"use client";

/**
 * Changelog / What's New (`changelog` + `whats-new` alias).
 * Backed by `docs-ops-store.ts` (`useChangelogReleases`, `createChangelogRelease`,
 * `publishChangelogRelease`, `deleteChangelogRelease`).
 * Computes latest version dynamically from `releases[0]?.version` and preserves
 * selected release type (`major`/`minor`/`patch`/`hotfix`).
 */

import { useMemo, useState } from "react";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { Page, PageContent } from "@/components/platform/page";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  useChangelogReleases,
  createChangelogRelease,
  publishChangelogRelease,
  deleteChangelogRelease,
  type ChangelogRelease,
  type ReleaseType,
} from "@/lib/platform/docs-ops-store";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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
  ArrowRight,
  BookOpen,
  Clock,
  Download,
  Eye,
  GitBranch,
  Lock,
  Plus,
  Search,
  Sparkles,
  Trash2,
  UploadCloud,
  Users,
} from "lucide-react";
import { toast } from "@/hooks/use-toast";

const RELEASE_TYPES: { value: ReleaseType; label: string; badgeClass: string }[] = [
  {
    value: "major",
    label: "Major",
    badgeClass: "border-rose-500/30 text-rose-700 dark:text-rose-400",
  },
  {
    value: "minor",
    label: "Minor",
    badgeClass: "border-amber-500/30 text-amber-700 dark:text-amber-400",
  },
  {
    value: "patch",
    label: "Patch",
    badgeClass: "border-sky-500/30 text-sky-700 dark:text-sky-400",
  },
  {
    value: "hotfix",
    label: "Hotfix",
    badgeClass: "border-rose-500/30 text-rose-700 dark:text-rose-400",
  },
];

function formatReleaseDate(dateStr: string): string {
  const parsed = Date.parse(dateStr);
  if (Number.isNaN(parsed)) return dateStr;
  return new Date(parsed).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function ChangelogPage() {
  const { user, navigate } = usePlatform();
  const actor = user?.name ?? "operator";
  const isReadOnly = getRoleWorkspaceProfile(user).accessLevel === "Read-only review";

  const {
    data: hydrated,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => true, { delayMs: 250 }), []);

  const releases = useChangelogReleases();
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<ReleaseType | "all">("all");
  const [showForm, setShowForm] = useState(false);
  const [version, setVersion] = useState("");
  const [title, setTitle] = useState("");
  const [releaseType, setReleaseType] = useState<ReleaseType>("minor");
  const [notes, setNotes] = useState("");
  const [changes, setChanges] = useState("");

  const [publishTarget, setPublishTarget] = useState<ChangelogRelease | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ChangelogRelease | null>(null);

  const create = () => {
    if (!version.trim() || !title.trim() || isReadOnly) return;
    const rel = createChangelogRelease(
      {
        version: version.trim(),
        title: title.trim(),
        type: releaseType,
        changes: changes
          .split("\n")
          .map((line) => line.replace(/^[-*]\s*/, "").trim())
          .filter(Boolean),
        notes: notes.trim() || "No release notes yet.",
        status: "draft",
      },
      actor,
    );
    setVersion("");
    setTitle("");
    setReleaseType("minor");
    setNotes("");
    setChanges("");
    setShowForm(false);
    toast({ title: "Release draft created", description: `"${rel.version}" (${rel.type}) saved as draft.` });
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return releases.filter((r) => {
      const matchType = typeFilter === "all" || r.type === typeFilter;
      if (!matchType) return false;
      if (!q) return true;
      return (
        r.version.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        r.notes.toLowerCase().includes(q) ||
        r.id.toLowerCase().includes(q)
      );
    });
  }, [releases, search, typeFilter]);

  const publishedCount = useMemo(
    () => releases.filter((r) => r.status === "published").length,
    [releases],
  );
  const totalViews = useMemo(() => releases.reduce((s, r) => s + r.views, 0), [releases]);
  const totalSubscribers = useMemo(
    () => releases.reduce((s, r) => s + r.subscribers, 0),
    [releases],
  );
  const latestVersion = releases[0]?.version ?? "—";

  const handleExportCsv = () => {
    exportToCsv(
      filtered,
      [
        { key: "id", header: "ID", value: (r) => r.id },
        { key: "version", header: "Version", value: (r) => r.version },
        { key: "type", header: "Type", value: (r) => r.type },
        { key: "status", header: "Status", value: (r) => r.status },
        { key: "title", header: "Title", value: (r) => r.title },
        { key: "date", header: "Date", value: (r) => formatReleaseDate(r.date) },
        { key: "views", header: "Views", value: (r) => r.views },
        { key: "subscribers", header: "Subscribers", value: (r) => r.subscribers },
      ],
      `changelog-releases-${new Date().toISOString().slice(0, 10)}.csv`,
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
                Current Release · {latestVersion}
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                What&apos;s New
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Release history, platform changelog, and subscriber release notes with
                maker-checker publication control.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              variant="outline"
              disabled={isReadOnly}
              onClick={() => setShowForm(!showForm)}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" /> {showForm ? "Cancel" : "New Release"}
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
          loadingLabel="Loading changelog…"
        >
          {/* ══ 4-Column Executive KPI Strip ══ */}
          <section
            aria-label="Changelog metrics"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Published Releases</span>
                <GitBranch className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {publishedCount}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Of {releases.length} total entries
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Total Views</span>
                <Eye className="h-4 w-4 shrink-0 text-primary" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {totalViews > 999 ? `${(totalViews / 1000).toFixed(1)}k` : totalViews}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Cumulative release reads
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Subscribers</span>
                <Users className="h-4 w-4 shrink-0 text-primary" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {totalSubscribers}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Notified on publish
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Latest</span>
                <Clock className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {latestVersion}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {releases[0] ? formatReleaseDate(releases[0].date) : "No releases yet"}
              </p>
            </div>
          </section>

          {showForm && (
            <Card>
              <CardHeader className="pb-2">
                <span className="text-sm font-medium">New release</span>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <Label className="text-xs" htmlFor="cl-version">
                      Version
                    </Label>
                    <Input
                      id="cl-version"
                      value={version}
                      onChange={(e) => setVersion(e.target.value)}
                      placeholder="v2.0.0"
                      className="mt-1 font-mono"
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Release Type</Label>
                    <Select value={releaseType} onValueChange={(v) => setReleaseType(v as ReleaseType)}>
                      <SelectTrigger className="mt-1" aria-label="Release type">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {RELEASE_TYPES.map((t) => (
                          <SelectItem key={t.value} value={t.value}>
                            {t.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-xs" htmlFor="cl-title">
                      Title
                    </Label>
                    <Input
                      id="cl-title"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Release title…"
                      className="mt-1"
                    />
                  </div>
                </div>
                <div>
                  <Label className="text-xs" htmlFor="cl-notes">
                    Release notes
                  </Label>
                  <Textarea
                    id="cl-notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Summary of changes…"
                    rows={3}
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label className="text-xs" htmlFor="cl-changes">
                    Detailed changes (one per line)
                  </Label>
                  <Textarea
                    id="cl-changes"
                    value={changes}
                    onChange={(e) => setChanges(e.target.value)}
                    placeholder={"Changed item one\nChanged item two"}
                    rows={4}
                    className="mt-1 font-mono text-xs"
                  />
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    onClick={create}
                    disabled={isReadOnly || !version.trim() || !title.trim()}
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
                  placeholder="Search releases, versions, notes…"
                  className="ps-9"
                  aria-label="Search changelog releases"
                />
              </div>
              <Select
                value={typeFilter}
                onValueChange={(v) => setTypeFilter(v === "all" ? "all" : (v as ReleaseType))}
              >
                <SelectTrigger className="w-full sm:w-[150px]" aria-label="Filter by release type">
                  <SelectValue placeholder="Type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All types</SelectItem>
                  {RELEASE_TYPES.map((t) => (
                    <SelectItem key={t.value} value={t.value}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {filtered.length === 0 ? (
              <Card>
                <CardContent className="py-8 text-center">
                  <BookOpen className="mx-auto mb-2 h-8 w-8 text-muted-foreground" />
                  <p className="text-sm font-medium">No releases found</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Try a different search term or filter.
                  </p>
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-3">
                {filtered.map((r) => {
                  const typeInfo =
                    RELEASE_TYPES.find((t) => t.value === r.type) ?? RELEASE_TYPES[2];
                  return (
                    <Card key={r.id}>
                      <CardContent className="p-4">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge variant="outline" className={`text-[10px] ${typeInfo.badgeClass}`}>
                                {r.type}
                              </Badge>
                              <span className="font-mono text-sm font-semibold tabular-nums">
                                {r.version}
                              </span>
                              <Badge variant="outline" className="font-mono text-[10px]">
                                {r.id}
                              </Badge>
                              {r.status === "draft" ? (
                                <Badge
                                  variant="outline"
                                  className="border-amber-500/30 text-[10px] text-amber-700 dark:text-amber-400"
                                >
                                  Draft
                                </Badge>
                              ) : null}
                            </div>
                            <h3 className="mt-1.5 text-base font-semibold">{r.title}</h3>
                            <p className="mt-1 text-xs text-muted-foreground">
                              {formatReleaseDate(r.date)} · {r.notes}
                            </p>
                            {r.changes.length > 0 ? (
                              <ul className="mt-2.5 space-y-1">
                                {r.changes.map((c, i) => (
                                  <li
                                    key={i}
                                    className="flex items-start gap-2 text-xs text-muted-foreground"
                                  >
                                    <ArrowRight className="mt-0.5 h-3 w-3 shrink-0 text-primary rtl:rotate-180" />
                                    <span>{c}</span>
                                  </li>
                                ))}
                              </ul>
                            ) : null}
                            <div className="mt-2.5 flex items-center gap-4 text-[10px] tabular-nums text-muted-foreground">
                              <span className="flex items-center gap-1">
                                <Eye className="h-3 w-3" />
                                {r.views} views
                              </span>
                              <span className="flex items-center gap-1">
                                <Users className="h-3 w-3" />
                                {r.subscribers} subscribers
                              </span>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {r.status === "draft" ? (
                              <>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={isReadOnly}
                                  className="gap-1 text-xs"
                                  onClick={() => setPublishTarget(r)}
                                >
                                  <UploadCloud className="h-3.5 w-3.5" /> Publish
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  disabled={isReadOnly}
                                  className="gap-1 text-xs text-rose-600 dark:text-rose-400"
                                  onClick={() => setDeleteTarget(r)}
                                >
                                  <Trash2 className="h-3.5 w-3.5" /> Delete
                                </Button>
                              </>
                            ) : null}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        </PageAsyncBoundary>
      </PageContent>

      {/* ── Publish via SensitiveActionDialog (maker-checker) ── */}
      <SensitiveActionDialog
        open={Boolean(publishTarget)}
        onOpenChange={(open) => {
          if (!open) setPublishTarget(null);
        }}
        actionKey="changelog.publish"
        title={publishTarget ? `Publish release ${publishTarget.version}` : "Publish release"}
        consequence="Makes these release notes visible to all subscribed tenant workspaces and updates the public What's New feed."
        blastRadius={
          publishTarget
            ? [
                `Type: ${publishTarget.type}`,
                `Title: ${publishTarget.title}`,
                `${publishTarget.changes.length} change item(s) will be published.`,
              ]
            : []
        }
        twoOperator
        requireReason
        approvalPayload={publishTarget ? { releaseId: publishTarget.id } : undefined}
        beforeState={
          publishTarget
            ? { version: publishTarget.version, status: publishTarget.status, type: publishTarget.type }
            : undefined
        }
        afterState={
          publishTarget
            ? { version: publishTarget.version, status: "published", type: publishTarget.type }
            : undefined
        }
        onExecute={() => {
          if (!publishTarget) return;
          publishChangelogRelease(publishTarget.id, actor);
          toast({
            title: "Release published",
            description: `"${publishTarget.version}" is now live.`,
          });
          setPublishTarget(null);
        }}
      />

      {/* ── Delete draft confirmation ─────────────────────────── */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete draft {deleteTarget?.version}?</AlertDialogTitle>
            <AlertDialogDescription>
              Permanently removes draft release &ldquo;{deleteTarget?.title}&rdquo; from the
              changelog. This action is recorded in the platform audit log.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (!deleteTarget) return;
                deleteChangelogRelease(deleteTarget.id, actor);
                toast({
                  title: "Draft deleted",
                  description: `Removed ${deleteTarget.version} ("${deleteTarget.title}").`,
                });
                setDeleteTarget(null);
              }}
            >
              Delete draft
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
