"use client";

import { useMemo, useState } from "react";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary, EmptyState } from "@/components/platform/guards";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageContent } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/platform/status";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
  Bell,
  Plus,
  Clock,
  CheckCircle2,
  Globe,
  FileEdit,
  Trash2,
  CalendarClock,
  Send,
  Archive,
  RotateCcw,
  Download,
  Sparkles,
  Lock,
} from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { exportToCsv } from "@/lib/platform/export-utils";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { cn } from "@/lib/utils";
import {
  listAnnouncements,
  publishAnnouncement,
  updateAnnouncement,
  deleteAnnouncement,
  expireAnnouncement,
  useAnnouncementsVersion,
  type Announcement,
} from "@/lib/platform/announcements-store";

const sevTone = (s: Announcement["severity"]) =>
  s === "critical" ? "danger" : s === "warning" ? "warning" : "info";

const statusTone = (s: Announcement["status"]) =>
  s === "visible" ? "success" : s === "scheduled" ? "info" : s === "expired" ? "muted" : "warning";

const STATUS_FILTERS: Array<"all" | Announcement["status"]> = [
  "all",
  "visible",
  "scheduled",
  "draft",
  "expired",
];

export function AnnouncementsPage() {
  const { user, navigate } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const actor = user?.name ?? "operator";

  const {
    data: hydrated,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => true, { delayMs: 350 }), []);

  useAnnouncementsVersion();
  const announcements = listAnnouncements();

  const [statusFilter, setStatusFilter] = useState<"all" | Announcement["status"]>("all");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [scope, setScope] = useState("All tenants");
  const [severity, setSeverity] = useState<Announcement["severity"]>("info");
  const [formStatus, setFormStatus] = useState<Announcement["status"]>("draft");
  const [startWindow, setStartWindow] = useState("just now");
  const [endWindow, setEndWindow] = useState("in 7d");
  const [expireTarget, setExpireTarget] = useState<Announcement | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Announcement | null>(null);

  const resetForm = () => {
    setEditingId(null);
    setTitle("");
    setMessage("");
    setScope("All tenants");
    setSeverity("info");
    setFormStatus("draft");
    setStartWindow("just now");
    setEndWindow("in 7d");
    setShowForm(false);
  };

  const openCreate = () => {
    if (isReadOnly) return;
    resetForm();
    setShowForm(true);
  };

  const openEdit = (ann: Announcement) => {
    if (isReadOnly) return;
    setEditingId(ann.id);
    setTitle(ann.title);
    setMessage(ann.message);
    setScope(ann.scope);
    setSeverity(ann.severity);
    setFormStatus(ann.status);
    setStartWindow(ann.start);
    setEndWindow(ann.end);
    setShowForm(true);
  };

  const handleSubmit = () => {
    if (isReadOnly || !title.trim() || !message.trim()) return;
    if (editingId) {
      updateAnnouncement(
        editingId,
        {
          title: title.trim(),
          message: message.trim(),
          scope: scope.trim() || "All tenants",
          severity,
          status: formStatus,
          start: startWindow.trim() || (formStatus === "visible" ? "just now" : "scheduled"),
          end: endWindow.trim() || "in 7d",
        },
        actor,
      );
      toast({
        title: "Announcement updated",
        description: `"${title.trim()}" saved with status ${formStatus}.`,
      });
    } else {
      const ann = publishAnnouncement(
        {
          title: title.trim(),
          message: message.trim(),
          scope: scope.trim() || "All tenants",
          severity,
          status: formStatus,
          start: startWindow.trim() || (formStatus === "visible" ? "just now" : "scheduled"),
          end: endWindow.trim() || "in 7d",
        },
        actor,
      );
      toast({
        title:
          formStatus === "visible"
            ? "Announcement published"
            : formStatus === "scheduled"
              ? "Announcement scheduled"
              : "Draft saved",
        description: `"${ann.title}" (${ann.status}) for ${ann.scope}.`,
      });
    }
    resetForm();
  };

  const handleTransition = (ann: Announcement, nextStatus: Announcement["status"]) => {
    if (isReadOnly) return;
    updateAnnouncement(
      ann.id,
      {
        status: nextStatus,
        start: nextStatus === "visible" ? "just now" : nextStatus === "scheduled" ? "scheduled" : ann.start,
      },
      actor,
    );
    toast({
      title: `Status set to ${nextStatus}`,
      description: `"${ann.title}" moved from ${ann.status} to ${nextStatus}.`,
    });
  };

  const handleExportCsv = () => {
    exportToCsv(
      announcements,
      [
        { key: "id", header: "ID", value: (a) => a.id },
        { key: "title", header: "Title", value: (a) => a.title },
        { key: "scope", header: "Scope", value: (a) => a.scope },
        { key: "severity", header: "Severity", value: (a) => a.severity },
        { key: "status", header: "Status", value: (a) => a.status },
        { key: "start", header: "Start", value: (a) => a.start },
        { key: "end", header: "End", value: (a) => a.end },
      ],
      "platform-announcements.csv",
    );
  };

  const visibleCount = announcements.filter((a) => a.status === "visible").length;
  const scheduledCount = announcements.filter((a) => a.status === "scheduled").length;
  const draftCount = announcements.filter((a) => a.status === "draft").length;
  const expiredCount = announcements.filter((a) => a.status === "expired").length;

  const filtered = useMemo(() => {
    if (statusFilter === "all") return announcements;
    return announcements.filter((a) => a.status === statusFilter);
  }, [announcements, statusFilter]);

  return (
    <Page className="gap-5">
      <PageContent className="gap-5">
        {/* ══ ZONE 1: Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  visibleCount > 0
                    ? "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
                    : "border-border bg-muted/50 text-muted-foreground",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    visibleCount > 0 ? "bg-emerald-600 dark:bg-emerald-400" : "bg-muted-foreground",
                  )}
                />
                {visibleCount} live broadcast{visibleCount === 1 ? "" : "s"} across tenants
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Announcements
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Platform-wide and tenant-scoped communications managed across the draft, scheduled, visible, and expired lifecycle.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
            <Button
              size="sm"
              disabled={isReadOnly}
              onClick={showForm && !editingId ? resetForm : openCreate}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Create
            </Button>
          </div>
        </header>

        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading announcements…"
        >
          {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
          <section
            aria-label="Announcement lifecycle metrics"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <button
              type="button"
              onClick={() => setStatusFilter((s) => (s === "visible" ? "all" : "visible"))}
              className={cn(
                "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:bg-muted/30",
                statusFilter === "visible" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Visible</span>
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {visibleCount}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">Synced to tenant banners</p>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter((s) => (s === "scheduled" ? "all" : "scheduled"))}
              className={cn(
                "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:bg-muted/30",
                statusFilter === "scheduled" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Scheduled</span>
                <CalendarClock className="h-4 w-4 shrink-0 text-sky-700 dark:text-sky-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {scheduledCount}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">Queued for release window</p>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter((s) => (s === "draft" ? "all" : "draft"))}
              className={cn(
                "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:bg-muted/30",
                statusFilter === "draft" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Drafts</span>
                <FileEdit className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {draftCount}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">Hidden pending review</p>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter((s) => (s === "expired" ? "all" : "expired"))}
              className={cn(
                "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:bg-muted/30",
                statusFilter === "expired" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Expired</span>
                <Clock className="h-4 w-4 shrink-0 text-muted-foreground" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {expiredCount}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">Archived historical notices</p>
            </button>
          </section>

          {showForm && !isReadOnly && (
            <Card>
              <CardHeader className="pb-2">
                <span className="font-serif text-base font-semibold">
                  {editingId ? `Edit announcement (${editingId})` : "New announcement"}
                </span>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="ann-title" className="text-xs">Title</Label>
                    <Input
                      id="ann-title"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Announcement title…"
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label htmlFor="ann-scope" className="text-xs">Target scope</Label>
                    <Input
                      id="ann-scope"
                      value={scope}
                      onChange={(e) => setScope(e.target.value)}
                      placeholder="All tenants or firm names…"
                      className="mt-1"
                    />
                  </div>
                </div>
                <div>
                  <Label htmlFor="ann-msg" className="text-xs">Message</Label>
                  <Textarea
                    id="ann-msg"
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Announcement message…"
                    rows={3}
                    className="mt-1"
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-4">
                  <div>
                    <Label className="text-xs">Severity</Label>
                    <Select value={severity} onValueChange={(v) => setSeverity(v as Announcement["severity"])}>
                      <SelectTrigger className="mt-1 w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="info">Info</SelectItem>
                        <SelectItem value="warning">Warning</SelectItem>
                        <SelectItem value="critical">Critical</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-xs">Lifecycle status</Label>
                    <Select value={formStatus} onValueChange={(v) => setFormStatus(v as Announcement["status"])}>
                      <SelectTrigger className="mt-1 w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="draft">Draft</SelectItem>
                        <SelectItem value="scheduled">Scheduled</SelectItem>
                        <SelectItem value="visible">Visible</SelectItem>
                        <SelectItem value="expired">Expired</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="ann-start" className="text-xs">Start window</Label>
                    <Input
                      id="ann-start"
                      value={startWindow}
                      onChange={(e) => setStartWindow(e.target.value)}
                      placeholder="just now"
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label htmlFor="ann-end" className="text-xs">End window</Label>
                    <Input
                      id="ann-end"
                      value={endWindow}
                      onChange={(e) => setEndWindow(e.target.value)}
                      placeholder="in 7d"
                      className="mt-1"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button
                    size="sm"
                    onClick={handleSubmit}
                    disabled={!title.trim() || !message.trim()}
                  >
                    {editingId
                      ? "Save changes"
                      : formStatus === "visible"
                        ? "Publish now"
                        : formStatus === "scheduled"
                          ? "Schedule"
                          : "Save draft"}
                  </Button>
                  <Button size="sm" variant="outline" onClick={resetForm}>
                    Cancel
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Lifecycle Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {STATUS_FILTERS.map((sf) => (
              <Button
                key={sf}
                size="sm"
                variant={statusFilter === sf ? "default" : "outline"}
                className="h-7 text-xs capitalize"
                onClick={() => setStatusFilter(sf)}
              >
                {sf}
              </Button>
            ))}
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              icon={Bell}
              title="No announcements match this filter"
              description="Switch lifecycle filters or create a new platform announcement."
            />
          ) : (
            <div className="space-y-2.5">
              {filtered.map((a) => (
                <Card key={a.id}>
                  <CardContent className="p-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold">{a.title}</h3>
                          <StatusBadge tone={sevTone(a.severity)}>{a.severity}</StatusBadge>
                          <StatusBadge tone={statusTone(a.status)}>{a.status}</StatusBadge>
                          <Badge variant="outline" className="font-mono text-[10px]">{a.id}</Badge>
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">{a.message}</p>
                        <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                          <span className="flex items-center gap-1">
                            <Globe className="h-3 w-3" />
                            {a.scope}
                          </span>
                          <span>Start: {a.start}</span>
                          <span>End: {a.end}</span>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        {a.status === "draft" ? (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs"
                              disabled={isReadOnly}
                              onClick={() => handleTransition(a, "scheduled")}
                            >
                              <CalendarClock className="me-1 h-3 w-3" /> Schedule
                            </Button>
                            <Button
                              size="sm"
                              className="h-7 text-xs"
                              disabled={isReadOnly}
                              onClick={() => handleTransition(a, "visible")}
                            >
                              <Send className="me-1 h-3 w-3" /> Publish
                            </Button>
                          </>
                        ) : null}

                        {a.status === "scheduled" ? (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs"
                              disabled={isReadOnly}
                              onClick={() => handleTransition(a, "draft")}
                            >
                              To Draft
                            </Button>
                            <Button
                              size="sm"
                              className="h-7 text-xs"
                              disabled={isReadOnly}
                              onClick={() => handleTransition(a, "visible")}
                            >
                              <Send className="me-1 h-3 w-3" /> Publish now
                            </Button>
                          </>
                        ) : null}

                        {a.status === "visible" ? (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs text-amber-700 dark:text-amber-400"
                            disabled={isReadOnly}
                            onClick={() => setExpireTarget(a)}
                          >
                            <Archive className="me-1 h-3 w-3" /> Expire now
                          </Button>
                        ) : null}

                        {a.status === "expired" ? (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs"
                            disabled={isReadOnly}
                            onClick={() => handleTransition(a, "visible")}
                          >
                            <RotateCcw className="me-1 h-3 w-3" /> Republish
                          </Button>
                        ) : null}

                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-xs"
                          disabled={isReadOnly}
                          onClick={() => openEdit(a)}
                        >
                          <FileEdit className="me-1 h-3 w-3" /> Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-xs text-rose-600 hover:text-rose-600 dark:text-rose-400"
                          disabled={isReadOnly}
                          onClick={() => setDeleteTarget(a)}
                        >
                          <Trash2 className="me-1 h-3 w-3" /> Delete
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </PageAsyncBoundary>
      </PageContent>

      <AlertDialog
        open={expireTarget !== null}
        onOpenChange={(o) => {
          if (!o) setExpireTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Expire announcement now?</AlertDialogTitle>
            <AlertDialogDescription>
              {expireTarget
                ? `Removing "${expireTarget.title}" hides it immediately across ${expireTarget.scope.toLowerCase()}.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!expireTarget) return;
                expireAnnouncement(expireTarget.id, actor);
                toast({
                  title: "Announcement expired",
                  description: `"${expireTarget.title}" is no longer visible.`,
                });
                setExpireTarget(null);
              }}
            >
              Expire announcement
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(o) => {
          if (!o) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete announcement {deleteTarget?.id}?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget
                ? `Permanently deletes "${deleteTarget.title}" and removes it from tenant governance feeds.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (!deleteTarget) return;
                deleteAnnouncement(deleteTarget.id, actor);
                toast({
                  title: "Announcement deleted",
                  description: `Removed "${deleteTarget.title}" (${deleteTarget.id}).`,
                });
                setDeleteTarget(null);
              }}
            >
              Delete permanently
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
