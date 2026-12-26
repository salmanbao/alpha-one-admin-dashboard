"use client";

/**
 * Notification Templates Page — Terra Operations Control Plane.
 *
 * Multi-channel template list, full editor (editable name, subject, body with
 * auto-extracted variable chips), status lifecycle transitions, delete, test-send,
 * duplicate, and CSV export.
 */

import { useState, useMemo } from "react";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { usePlatform } from "@/lib/platform/platform-context";
import { exportToCsv } from "@/lib/platform/export-utils";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { Page, PageContent } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  listTemplates,
  saveTemplate,
  setTemplateStatus,
  deleteTemplate,
  sendTestTemplate,
  duplicateTemplate,
  createTemplate,
  useTemplatesVersion,
  type NotificationTemplate,
  type TemplateChannel,
  type TemplateStatus,
} from "@/lib/platform/notification-templates-store";
import {
  FileCode,
  Search,
  Plus,
  Save,
  Send,
  Globe,
  Mail,
  Smartphone,
  Bell,
  MessageSquare,
  CheckCircle2,
  Copy,
  Eye,
  Trash2,
  Download,
  Sparkles,
  Lock,
  PowerOff,
  FileEdit,
} from "lucide-react";

const channelMeta: Record<
  TemplateChannel,
  { icon: typeof Mail; badgeClass: string; label: string }
> = {
  email: {
    icon: Mail,
    badgeClass: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    label: "Email",
  },
  push: {
    icon: Bell,
    badgeClass: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
    label: "Push",
  },
  sms: {
    icon: Smartphone,
    badgeClass: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
    label: "SMS",
  },
  "in-app": {
    icon: Bell,
    badgeClass: "bg-primary/15 text-primary",
    label: "In-App",
  },
  discord: {
    icon: MessageSquare,
    badgeClass: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
    label: "Discord",
  },
  telegram: {
    icon: MessageSquare,
    badgeClass: "bg-muted text-muted-foreground",
    label: "Telegram",
  },
};

const statusTones: Record<TemplateStatus, "success" | "warning" | "muted"> = {
  active: "success",
  draft: "warning",
  disabled: "muted",
};

const availableVariables = [
  "tenant_name",
  "user_name",
  "login_url",
  "reset_url",
  "amount",
  "currency",
  "method",
  "account_id",
  "risk_level",
  "kyc_level",
  "error_reason",
  "retry_url",
  "severity",
  "service",
  "message",
];

export function NotificationTemplatesPage() {
  const { navigate, user } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const actor = user?.name ?? "operator";

  const {
    data: hydrated,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => true, { delayMs: 350 }), []);

  useTemplatesVersion();
  const templates = listTemplates();

  const [search, setSearch] = useState("");
  const [channelFilter, setChannelFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | TemplateStatus>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editSubject, setEditSubject] = useState("");
  const [editBody, setEditBody] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [newName, setNewName] = useState("");
  const [newChannel, setNewChannel] = useState<TemplateChannel>("email");
  const [newStatus, setNewStatus] = useState<TemplateStatus>("draft");
  const [deleteTarget, setDeleteTarget] = useState<NotificationTemplate | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return templates.filter((tpl) => {
      const matchesSearch =
        q === "" ||
        tpl.name.toLowerCase().includes(q) ||
        tpl.subject.toLowerCase().includes(q) ||
        tpl.body.toLowerCase().includes(q);
      const matchesChannel = channelFilter === "all" || tpl.channel === channelFilter;
      const matchesStatus = statusFilter === "all" || tpl.status === statusFilter;
      return matchesSearch && matchesChannel && matchesStatus;
    });
  }, [templates, search, channelFilter, statusFilter]);

  const stats = useMemo(
    () => ({
      total: templates.length,
      active: templates.filter((t) => t.status === "active").length,
      drafts: templates.filter((t) => t.status === "draft").length,
      languages: new Set(templates.map((t) => t.language)).size,
      totalSent: templates.reduce((s, t) => s + t.sentCount, 0),
    }),
    [templates],
  );

  const selected = templates.find((t) => t.id === selectedId);

  const openEditor = (id: string) => {
    const tpl = templates.find((t) => t.id === id);
    setSelectedId(id);
    setEditName(tpl?.name ?? "");
    setEditSubject(tpl?.subject ?? "");
    setEditBody(tpl?.body ?? "");
  };

  const insertVariable = (variable: string) => {
    if (isReadOnly) return;
    setEditBody((prev) => `${prev}{{${variable}}}`);
  };

  const handleSave = () => {
    if (!selected || isReadOnly) return;
    const updated = saveTemplate(
      selected.id,
      {
        name: editName.trim() || selected.name,
        subject: editSubject,
        body: editBody,
      },
      actor,
    );
    if (updated) {
      toast({
        title: "Template saved",
        description: `${updated.name} updated (${updated.variables.length} variable${updated.variables.length === 1 ? "" : "s"} detected).`,
      });
    }
  };

  const handleStatusChange = (tpl: NotificationTemplate, nextStatus: TemplateStatus) => {
    if (isReadOnly || tpl.status === nextStatus) return;
    setTemplateStatus(tpl.id, nextStatus, actor);
    toast({
      title: `Template ${nextStatus}`,
      description: `"${tpl.name}" transitioned from ${tpl.status} to ${nextStatus}.`,
    });
  };

  const handleDelete = (tpl: NotificationTemplate) => {
    if (isReadOnly) return;
    deleteTemplate(tpl.id, actor);
    if (selectedId === tpl.id) setSelectedId(null);
    toast({
      title: "Template deleted",
      description: `Removed "${tpl.name}" (${tpl.channel}/${tpl.language}).`,
    });
  };

  const handleTest = () => {
    if (!selected) return;
    sendTestTemplate(selected.id, actor);
    toast({
      title: "Test sent",
      description: `Test ${selected.channel} message dispatched for "${selected.name}".`,
    });
  };

  const handleDuplicate = () => {
    if (!selected || isReadOnly) return;
    const copy = duplicateTemplate(selected.id, actor);
    if (!copy) return;
    toast({
      title: "Template duplicated",
      description: `${selected.name} copied as "${copy.name}" (draft).`,
    });
    setSelectedId(copy.id);
    setEditName(copy.name);
    setEditSubject(copy.subject);
    setEditBody(copy.body);
  };

  const handleCreate = () => {
    if (isReadOnly || !newName.trim()) return;
    const tpl = createTemplate(
      { name: newName.trim(), channel: newChannel, status: newStatus },
      actor,
    );
    setNewName("");
    setNewStatus("draft");
    setShowNew(false);
    toast({
      title: "Template created",
      description: `"${tpl.name}" created as ${tpl.status}.`,
    });
    setSelectedId(tpl.id);
    setEditName(tpl.name);
    setEditSubject(tpl.subject);
    setEditBody(tpl.body);
  };

  const handleExportCsv = () => {
    exportToCsv(
      filtered,
      [
        { key: "id", header: "ID", value: (t) => t.id },
        { key: "name", header: "Name", value: (t) => t.name },
        { key: "channel", header: "Channel", value: (t) => t.channel },
        { key: "language", header: "Language", value: (t) => t.language },
        { key: "status", header: "Status", value: (t) => t.status },
        { key: "subject", header: "Subject", value: (t) => t.subject },
        { key: "sentCount", header: "Sent Count", value: (t) => t.sentCount },
      ],
      "notification-templates.csv",
    );
  };

  const isDirty =
    selected !== undefined &&
    (editName !== selected.name || editSubject !== selected.subject || editBody !== selected.body);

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
                  stats.drafts > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    stats.drafts > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {stats.active} active · {stats.drafts} draft{stats.drafts === 1 ? "" : "s"}
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Notification Templates
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Multi-channel message templates with editable subject lines, auto-extracted variables, and full lifecycle transitions.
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
              onClick={() => navigate("notifications")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Bell className="h-3.5 w-3.5" />
              Notification Center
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
              onClick={() => setShowNew(true)}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              New Template
            </Button>
          </div>
        </header>

        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading templates…"
        >
          {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
          <section
            aria-label="Template catalog summary"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Total Templates</span>
                <FileCode className="h-4 w-4 shrink-0 text-primary" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.total}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                {stats.drafts} draft awaiting publish
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Active</span>
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.active}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">Eligible for dispatch</p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Languages</span>
                <Globe className="h-4 w-4 shrink-0 text-sky-700 dark:text-sky-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.languages}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">Localized template variants</p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Messages Sent</span>
                <Send className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.totalSent.toLocaleString()}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">Cumulative deliveries</p>
            </div>
          </section>

          {/* Search + channel & status filters */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search templates by name, subject, or body…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="ps-9"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                size="sm"
                variant={channelFilter === "all" ? "default" : "outline"}
                onClick={() => setChannelFilter("all")}
                className="h-7 text-[11px]"
              >
                All
              </Button>
              {(Object.entries(channelMeta) as [TemplateChannel, (typeof channelMeta)[TemplateChannel]][]).map(
                ([ch, meta]) => (
                  <Button
                    key={ch}
                    size="sm"
                    variant={channelFilter === ch ? "default" : "outline"}
                    onClick={() => setChannelFilter(ch)}
                    className="h-7 text-[11px]"
                  >
                    {meta.label}
                  </Button>
                ),
              )}
              <Select
                value={statusFilter}
                onValueChange={(v) => setStatusFilter(v as "all" | TemplateStatus)}
              >
                <SelectTrigger className="h-7 w-[112px] text-[11px]" aria-label="Filter by status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" className="text-xs">All status</SelectItem>
                  <SelectItem value="active" className="text-xs">Active</SelectItem>
                  <SelectItem value="draft" className="text-xs">Draft</SelectItem>
                  <SelectItem value="disabled" className="text-xs">Disabled</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {/* Template list */}
            <Card>
              <CardHeader className="pb-2">
                <h2 className="font-serif text-base font-semibold">
                  Templates ({filtered.length})
                </h2>
              </CardHeader>
              <CardContent className="p-0">
                <div className="max-h-[580px] divide-y overflow-y-auto">
                  {filtered.map((tpl) => {
                    const ch = channelMeta[tpl.channel];
                    const Icon = ch?.icon ?? FileCode;
                    return (
                      <button
                        type="button"
                        key={tpl.id}
                        onClick={() => openEditor(tpl.id)}
                        className={cn(
                          "w-full px-4 py-3 text-start transition-colors hover:bg-muted/30",
                          selectedId === tpl.id && "bg-muted/50",
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-start gap-3">
                            <div
                              className={cn(
                                "flex h-8 w-8 shrink-0 items-center justify-center rounded-md",
                                ch?.badgeClass ?? "bg-muted text-muted-foreground",
                              )}
                            >
                              <Icon className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium">{tpl.name}</p>
                              <p className="truncate text-xs text-muted-foreground">
                                {tpl.subject || (tpl.body ? `${tpl.body.slice(0, 60)}…` : "Empty template")}
                              </p>
                            </div>
                          </div>
                          <div className="flex shrink-0 flex-col items-end gap-1">
                            <StatusBadge tone={statusTones[tpl.status]}>{tpl.status}</StatusBadge>
                            <div className="flex gap-1">
                              <Badge variant="secondary" className="text-[9px] uppercase">
                                {tpl.channel}
                              </Badge>
                              <Badge variant="outline" className="text-[9px] uppercase">
                                {tpl.language}
                              </Badge>
                            </div>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                  {filtered.length === 0 && (
                    <div className="flex flex-col items-center justify-center p-8 text-center">
                      <FileCode className="h-8 w-8 text-muted-foreground" />
                      <p className="mt-2 font-medium">No templates found</p>
                      <p className="text-sm text-muted-foreground">
                        Try adjusting your search or filter.
                      </p>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Editor */}
            {selected ? (
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="secondary" className="text-[9px] uppercase">
                          {selected.channel}
                        </Badge>
                        <Badge variant="outline" className="text-[9px] uppercase">
                          {selected.language}
                        </Badge>
                        <StatusBadge tone={statusTones[selected.status]}>
                          {selected.status}
                        </StatusBadge>
                      </div>
                      <h2 className="truncate font-serif text-lg font-semibold">
                        {selected.name}
                      </h2>
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => setSelectedId(null)}>
                      Close
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* Status transition bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/25 px-3 py-2">
                    <span className="text-xs font-medium text-muted-foreground">Lifecycle status</span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {selected.status !== "active" ? (
                        <Button
                          size="sm"
                          className="h-7 text-xs"
                          disabled={isReadOnly}
                          onClick={() => handleStatusChange(selected, "active")}
                        >
                          <CheckCircle2 className="me-1 h-3 w-3" /> Activate
                        </Button>
                      ) : null}
                      {selected.status !== "draft" ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs"
                          disabled={isReadOnly}
                          onClick={() => handleStatusChange(selected, "draft")}
                        >
                          <FileEdit className="me-1 h-3 w-3" /> Move to draft
                        </Button>
                      ) : null}
                      {selected.status !== "disabled" ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs text-amber-700 dark:text-amber-400"
                          disabled={isReadOnly}
                          onClick={() => handleStatusChange(selected, "disabled")}
                        >
                          <PowerOff className="me-1 h-3 w-3" /> Disable
                        </Button>
                      ) : null}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label
                      htmlFor="tpl-name"
                      className="text-xs font-medium uppercase tracking-wide text-muted-foreground"
                    >
                      Template Name
                    </Label>
                    <Input
                      id="tpl-name"
                      value={editName}
                      disabled={isReadOnly}
                      onChange={(e) => setEditName(e.target.value)}
                      className="h-9"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label
                      htmlFor="tpl-subject"
                      className="text-xs font-medium uppercase tracking-wide text-muted-foreground"
                    >
                      Subject {selected.channel === "email" ? "(Email header)" : "(Optional headline)"}
                    </Label>
                    <Input
                      id="tpl-subject"
                      value={editSubject}
                      disabled={isReadOnly}
                      onChange={(e) => setEditSubject(e.target.value)}
                      placeholder="e.g. Welcome to {{tenant_name}}, {{user_name}}!"
                      className="h-9"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label
                      htmlFor="tpl-body"
                      className="text-xs font-medium uppercase tracking-wide text-muted-foreground"
                    >
                      Body
                    </Label>
                    <Textarea
                      id="tpl-body"
                      value={editBody}
                      disabled={isReadOnly}
                      onChange={(e) => setEditBody(e.target.value)}
                      rows={7}
                      className="font-mono text-sm"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Insert Variable (auto-extracted on save)
                    </Label>
                    <div className="flex flex-wrap gap-1.5">
                      {availableVariables.map((v) => {
                        const used = selected.variables.includes(v);
                        return (
                          <button
                            type="button"
                            key={v}
                            disabled={isReadOnly}
                            onClick={() => insertVariable(v)}
                            className={cn(
                              "rounded px-2 py-0.5 font-mono text-[10px] transition-colors disabled:opacity-50",
                              used
                                ? "bg-primary/15 text-primary hover:bg-primary/25"
                                : "bg-muted text-muted-foreground hover:bg-muted/70",
                            )}
                          >
                            {`{{${v}}}`}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <Separator />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs text-muted-foreground tabular-nums">
                      Sent {selected.sentCount.toLocaleString()} times · Updated{" "}
                      {new Date(selected.updatedAt).toLocaleDateString()}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-rose-600 hover:text-rose-600 dark:text-rose-400"
                        disabled={isReadOnly}
                        onClick={() => setDeleteTarget(selected)}
                      >
                        <Trash2 className="me-1 h-3 w-3" /> Delete
                      </Button>
                      <Button size="sm" variant="outline" onClick={handleTest}>
                        <Send className="me-1 h-3 w-3" /> Test Send
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={isReadOnly}
                        onClick={handleDuplicate}
                      >
                        <Copy className="me-1 h-3 w-3" /> Duplicate
                      </Button>
                      <Button
                        size="sm"
                        disabled={isReadOnly || !isDirty}
                        onClick={handleSave}
                      >
                        <Save className="me-1 h-3 w-3" /> Save
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ) : (
              <Card>
                <CardContent className="flex flex-col items-center justify-center py-16 text-center">
                  <Eye className="h-8 w-8 text-muted-foreground" />
                  <p className="mt-3 font-medium">Select a template</p>
                  <p className="text-sm text-muted-foreground">
                    Choose a template from the list to edit its name, subject, body, variables, and lifecycle status.
                  </p>
                </CardContent>
              </Card>
            )}
          </div>
        </PageAsyncBoundary>

        {/* New template dialog */}
        <Dialog open={showNew} onOpenChange={setShowNew}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="font-serif">New notification template</DialogTitle>
              <DialogDescription>
                Create a multi-channel template. Variables written as {"{{name}}"} are extracted automatically when saved.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div>
                <Label htmlFor="new-tpl-name" className="text-xs">Name</Label>
                <Input
                  id="new-tpl-name"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Welcome Email"
                  className="mt-1"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label className="text-xs">Channel</Label>
                  <Select
                    value={newChannel}
                    onValueChange={(v) => setNewChannel(v as TemplateChannel)}
                  >
                    <SelectTrigger className="mt-1 w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(Object.entries(channelMeta) as [TemplateChannel, (typeof channelMeta)[TemplateChannel]][]).map(
                        ([ch, meta]) => (
                          <SelectItem key={ch} value={ch}>
                            {meta.label}
                          </SelectItem>
                        ),
                      )}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs">Initial status</Label>
                  <Select
                    value={newStatus}
                    onValueChange={(v) => setNewStatus(v as TemplateStatus)}
                  >
                    <SelectTrigger className="mt-1 w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="draft">Draft</SelectItem>
                      <SelectItem value="active">Active</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setShowNew(false)}>
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={handleCreate}
                disabled={isReadOnly || !newName.trim()}
              >
                Create template
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <AlertDialog
          open={deleteTarget !== null}
          onOpenChange={(o) => {
            if (!o) setDeleteTarget(null);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete template &ldquo;{deleteTarget?.name}&rdquo;?</AlertDialogTitle>
              <AlertDialogDescription>
                Removes this {deleteTarget?.channel} ({deleteTarget?.language}) template permanently and records a warning entry in the audit log.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={() => {
                  if (!deleteTarget) return;
                  handleDelete(deleteTarget);
                  setDeleteTarget(null);
                }}
              >
                Delete template
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </PageContent>
    </Page>
  );
}
