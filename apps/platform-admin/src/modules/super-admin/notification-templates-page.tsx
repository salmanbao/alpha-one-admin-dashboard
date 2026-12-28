"use client";

/**
 * Notification Templates Studio — Platform Super Admin Console.
 *
 * Channel-typed template control plane where:
 *   - Email templates are full inline-CSS responsive HTML documents with
 *     preheader, sender metadata, snippet builders, auto-generated plain-text
 *     fallback, and sandboxed Desktop/Mobile iframe previews.
 *   - Push, SMS, In-App, Discord, Telegram, and WhatsApp templates each use
 *     their native format, fields, validation rules, payload compiler, and preview.
 */

import { useEffect, useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { useConsoleStore } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { Page, PageContent } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import {
  DrawerCopyButton,
  DrawerReadOnlyNotice,
} from "@/components/platform/drawer-parts";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
  ALL_TEMPLATE_CHANNELS,
  analyzeSmsMetrics,
  buildChannelPayloadPreview,
  buildStarterTemplate,
  CHANNEL_FORMAT_LABELS,
  CHANNEL_SHORT_BADGE,
  deleteTemplate,
  derivePlainTextFromHtml,
  duplicateTemplate,
  listTemplates,
  restoreTemplateRevision,
  SAMPLE_VARIABLES,
  saveTemplate,
  setTemplateStatus,
  SUPPORTED_LANGUAGES,
  TEMPLATE_CATEGORIES,
  useTemplatesVersion,
  validateTemplateContent,
  type NotificationTemplate,
  type TemplateCategory,
  type TemplateChannel,
  type TemplateChannelConfig,
  type TemplateStatus,
} from "@/lib/platform/notification-templates-store";
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileCode,
  FileEdit,
  FileJson,
  Globe,
  Grid3x3,
  History,
  Layers,
  Mail,
  MessageCircle,
  MessageSquare,
  Plus,
  PowerOff,
  RotateCcw,
  Save,
  Search,
  Send,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Trash2,
  Wand2,
  Webhook,
  XCircle,
} from "lucide-react";
import { NotificationTemplatePreview } from "./notification-template-previews";
import {
  CreateNotificationTemplateDrawer,
  TestSendTemplateDrawer,
} from "./notification-template-drawers";

const channelMeta: Record<
  TemplateChannel,
  { icon: typeof Mail; badgeClass: string; label: string }
> = {
  email: {
    icon: Mail,
    badgeClass: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    label: "Email (HTML)",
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
    icon: Send,
    badgeClass: "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300",
    label: "Telegram",
  },
  whatsapp: {
    icon: MessageCircle,
    badgeClass: "bg-green-500/15 text-green-700 dark:text-green-300",
    label: "WhatsApp",
  },
};

const statusTones: Record<TemplateStatus, "success" | "warning" | "muted"> = {
  active: "success",
  draft: "warning",
  disabled: "muted",
};

const DISCORD_COLOR_PRESETS = ["#1b6b4a", "#0ea5e9", "#f59e0b", "#ef4444", "#64748b"];

const HTML_SNIPPETS: ReadonlyArray<{ label: string; snippet: string }> = [
  {
    label: "+ CTA Button",
    snippet: `\n<p style="margin:20px 0;"><a href="{{login_url}}" style="display:inline-block;background-color:#1b6b4a;color:#ffffff;font-size:14px;font-weight:600;text-decoration:none;padding:12px 22px;border-radius:8px;">Open Portal</a></p>\n`,
  },
  {
    label: "+ Callout",
    snippet: `\n<div style="background-color:#fffbeb;border:1px solid #fcd34d;border-radius:8px;padding:12px 14px;font-size:13px;color:#78350f;margin:14px 0;"><strong>Heads up:</strong> Action required on account {{account_id}}.</div>\n`,
  },
  {
    label: "+ Metric Row",
    snippet: `\n<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f6f8f5;border:1px solid #e3e8df;border-radius:8px;margin:14px 0;"><tr><td style="padding:10px 14px;font-size:13px;color:#4a5850;">Amount</td><td align="right" style="padding:10px 14px;font-family:monospace;font-size:13px;font-weight:700;color:#15251d;">{{amount}} {{currency}}</td></tr></table>\n`,
  },
  {
    label: "+ Divider",
    snippet: `\n<hr style="border:0;border-top:1px solid #e2e6df;margin:20px 0;" />\n`,
  },
];

const availableVariables = Object.keys(SAMPLE_VARIABLES);

interface AuditDisplayRow {
  id: string;
  at: string;
  actor: string;
  action: string;
  target: string;
  severity: "info" | "warning" | "critical";
  detail: string;
}

const BASELINE_TEMPLATE_AUDIT: AuditDisplayRow[] = [
  {
    id: "taud-seed-1",
    at: "2026-12-01T08:00:00.000Z",
    actor: "Platform Ops",
    action: "template.save",
    target: "tpl-012",
    severity: "info",
    detail: 'Saved "2FA Verification Code" (sms/plain-sms/en) v1 — status active',
  },
  {
    id: "taud-seed-2",
    at: "2026-11-22T15:40:00.000Z",
    actor: "Platform Ops",
    action: "template.active",
    target: "tpl-011",
    severity: "info",
    detail: 'Activated "WhatsApp Payout Confirmation" (whatsapp/whatsapp-template/en)',
  },
  {
    id: "taud-seed-3",
    at: "2026-11-12T12:10:00.000Z",
    actor: "Platform Comms",
    action: "template.save",
    target: "tpl-009",
    severity: "info",
    detail: 'Upgraded "Challenge Passed Certificate" to responsive inline-CSS HTML email',
  },
  {
    id: "taud-seed-4",
    at: "2026-08-15T08:00:00.000Z",
    actor: "Platform Ops",
    action: "template.disabled",
    target: "tpl-008",
    severity: "warning",
    detail: 'Disabled "Discord Ops Alert" pending webhook endpoint rotation',
  },
];

function formatDateTime(iso: string): string {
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

export function NotificationTemplatesPage() {
  const { navigate, user, isImpersonating } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly =
    isImpersonating || roleProfile.accessLevel === "Read-only review";
  const actor = user?.name ?? "operator";
  const consoleState = useConsoleStore();

  useTemplatesVersion();
  const templates = listTemplates();

  const [activeTab, setActiveTab] = useState("studio");
  const [editorTab, setEditorTab] = useState("editor");
  const [search, setSearch] = useState("");
  const [channelFilter, setChannelFilter] = useState<"all" | TemplateChannel>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | TemplateStatus>("all");
  const [categoryFilter, setCategoryFilter] = useState<"all" | TemplateCategory>("all");

  const [selectedId, setSelectedId] = useState<string | null>(() => templates[0]?.id ?? null);
  const [editName, setEditName] = useState("");
  const [editEventKey, setEditEventKey] = useState("");
  const [editCategory, setEditCategory] = useState<TemplateCategory>("Operations");
  const [editLanguage, setEditLanguage] = useState("en");
  const [editSubject, setEditSubject] = useState("");
  const [editBody, setEditBody] = useState("");
  const [editConfig, setEditConfig] = useState<TemplateChannelConfig>({});
  const [sampleVars, setSampleVars] = useState<Record<string, string>>(() => ({
    ...SAMPLE_VARIABLES,
  }));

  const [createDrawerOpen, setCreateDrawerOpen] = useState(false);
  const [createDefaults, setCreateDefaults] = useState<{
    channel: TemplateChannel;
    eventKey: string;
  }>({ channel: "email", eventKey: "" });
  const [testSendTarget, setTestSendTarget] = useState<NotificationTemplate | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<NotificationTemplate | null>(null);

  const [auditSearch, setAuditSearch] = useState("");
  const [auditSeverityFilter, setAuditSeverityFilter] = useState<
    "all" | "info" | "warning" | "critical"
  >("all");

  const selected = useMemo(
    () => templates.find((t) => t.id === selectedId) ?? templates[0] ?? null,
    [templates, selectedId],
  );

  // Sync local editor draft when selection changes
  useEffect(() => {
    if (!selected) return;
    setEditName(selected.name);
    setEditEventKey(selected.eventKey);
    setEditCategory(selected.category);
    setEditLanguage(selected.language);
    setEditSubject(selected.subject);
    setEditBody(selected.body);
    setEditConfig({ ...selected.channelConfig });
  }, [selected?.id]);

  // Keep selectedId pointed at a real record if deleted
  useEffect(() => {
    if (selectedId && templates.some((t) => t.id === selectedId)) return;
    setSelectedId(templates[0]?.id ?? null);
  }, [templates, selectedId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return templates.filter((tpl) => {
      if (channelFilter !== "all" && tpl.channel !== channelFilter) return false;
      if (statusFilter !== "all" && tpl.status !== statusFilter) return false;
      if (categoryFilter !== "all" && tpl.category !== categoryFilter) return false;
      if (
        q &&
        !tpl.name.toLowerCase().includes(q) &&
        !tpl.eventKey.toLowerCase().includes(q) &&
        !tpl.subject.toLowerCase().includes(q) &&
        !tpl.body.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [templates, search, channelFilter, statusFilter, categoryFilter]);

  const stats = useMemo(() => {
    const htmlEmails = templates.filter((t) => t.channel === "email" && t.format === "html").length;
    const otherChannels = templates.filter((t) => t.channel !== "email").length;
    const active = templates.filter((t) => t.status === "active").length;
    const drafts = templates.filter((t) => t.status === "draft").length;
    const languages = new Set(templates.map((t) => t.language)).size;
    const eventKeys = new Set(templates.map((t) => t.eventKey)).size;
    const totalSent = templates.reduce((s, t) => s + t.sentCount, 0);
    return {
      total: templates.length,
      htmlEmails,
      otherChannels,
      active,
      drafts,
      languages,
      eventKeys,
      totalSent,
    };
  }, [templates]);

  const validationIssues = useMemo(() => {
    if (!selected) return [];
    return validateTemplateContent({
      channel: selected.channel,
      subject: editSubject,
      body: editBody,
      channelConfig: editConfig,
    });
  }, [selected, editSubject, editBody, editConfig]);

  const hasValidationErrors = validationIssues.some((i) => i.level === "error");

  const smsMetrics = useMemo(() => {
    if (!selected || selected.channel !== "sms") return null;
    const combined = editConfig.optOutText?.trim()
      ? `${editBody}\n${editConfig.optOutText.trim()}`
      : editBody;
    return analyzeSmsMetrics(combined);
  }, [selected, editBody, editConfig.optOutText]);

  const livePayloadJson = useMemo(() => {
    if (!selected) return "";
    return buildChannelPayloadPreview(
      {
        id: selected.id,
        name: editName,
        eventKey: editEventKey,
        channel: selected.channel,
        format: selected.format,
        language: editLanguage,
        subject: editSubject,
        body: editBody,
        channelConfig: editConfig,
      },
      sampleVars,
    );
  }, [selected, editName, editEventKey, editLanguage, editSubject, editBody, editConfig, sampleVars]);

  const isDirty =
    selected !== null &&
    (editName !== selected.name ||
      editEventKey !== selected.eventKey ||
      editCategory !== selected.category ||
      editLanguage !== selected.language ||
      editSubject !== selected.subject ||
      editBody !== selected.body ||
      JSON.stringify(editConfig) !== JSON.stringify(selected.channelConfig));

  // Event × 7-Channel Coverage Matrix
  const coverageRows = useMemo(() => {
    const map = new Map<
      string,
      { eventKey: string; category: TemplateCategory; byChannel: Partial<Record<TemplateChannel, NotificationTemplate[]>> }
    >();
    for (const tpl of templates) {
      let row = map.get(tpl.eventKey);
      if (!row) {
        row = { eventKey: tpl.eventKey, category: tpl.category, byChannel: {} };
        map.set(tpl.eventKey, row);
      }
      const list = row.byChannel[tpl.channel] ?? [];
      list.push(tpl);
      row.byChannel[tpl.channel] = list;
    }
    return Array.from(map.values()).sort((a, b) => a.eventKey.localeCompare(b.eventKey));
  }, [templates]);

  // Unified Audit Stream
  const auditRows = useMemo<AuditDisplayRow[]>(() => {
    const live: AuditDisplayRow[] = consoleState.audit
      .filter((entry) => entry.action.toLowerCase().startsWith("template."))
      .map((entry) => ({
        id: entry.id,
        at: typeof entry.at === "number" ? new Date(entry.at).toISOString() : String(entry.at),
        actor: entry.actor,
        action: entry.action,
        target: entry.target ?? "—",
        severity: entry.severity,
        detail: entry.detail ?? "",
      }));
    const merged = [...live, ...BASELINE_TEMPLATE_AUDIT];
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
  const updateConfigField = <K extends keyof TemplateChannelConfig>(
    key: K,
    value: TemplateChannelConfig[K],
  ) => {
    if (isReadOnly) return;
    setEditConfig((prev) => ({ ...prev, [key]: value }));
  };

  const insertBodyText = (snippet: string) => {
    if (isReadOnly) return;
    setEditBody((prev) => `${prev}${snippet}`);
  };

  const handleLoadEmailBoilerplate = () => {
    if (isReadOnly || !selected || selected.channel !== "email") return;
    const starter = buildStarterTemplate("email", editName || selected.name);
    setEditBody(starter.body);
    setEditConfig((prev) => ({
      ...prev,
      preheader: prev.preheader || starter.channelConfig.preheader,
      fromName: prev.fromName || starter.channelConfig.fromName,
      replyTo: prev.replyTo || starter.channelConfig.replyTo,
      plainTextFallback: derivePlainTextFromHtml(starter.body),
    }));
    toast({
      title: "Responsive HTML boilerplate loaded",
      description: "Inline-CSS email wrapper applied to the editor draft.",
    });
  };

  const handleGeneratePlainText = () => {
    if (isReadOnly || !selected || selected.channel !== "email") return;
    const derived = derivePlainTextFromHtml(editBody);
    updateConfigField("plainTextFallback", derived);
    toast({
      title: "Plain-text fallback generated",
      description: `Extracted ${derived.length} characters from HTML body.`,
    });
  };

  const handleSave = () => {
    if (!selected || isReadOnly || hasValidationErrors) return;
    const updated = saveTemplate(
      selected.id,
      {
        name: editName.trim() || selected.name,
        eventKey: editEventKey.trim() || selected.eventKey,
        category: editCategory,
        language: editLanguage,
        subject: editSubject,
        body: editBody,
        channelConfig: editConfig,
      },
      actor,
    );
    if (updated) {
      toast({
        title: "Template saved",
        description: `${updated.name} v${updated.version} saved (${CHANNEL_FORMAT_LABELS[updated.format]}, ${updated.variables.length} variables).`,
      });
    }
  };

  const handleRestoreRevision = (revVersion: number) => {
    if (!selected || isReadOnly) return;
    const restored = restoreTemplateRevision(selected.id, revVersion, actor);
    if (!restored) return;
    setEditSubject(restored.subject);
    setEditBody(restored.body);
    setEditConfig({ ...restored.channelConfig });
    toast({
      title: `Restored v${revVersion}`,
      description: `Saved as v${restored.version} on "${restored.name}".`,
    });
  };

  const handleStatusChange = (tpl: NotificationTemplate, nextStatus: TemplateStatus) => {
    if (isReadOnly || tpl.status === nextStatus) return;
    setTemplateStatus(tpl.id, nextStatus, actor);
    toast({
      title: `Template ${nextStatus}`,
      description: `"${tpl.name}" transitioned from ${tpl.status} to ${nextStatus}.`,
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
  };

  const handleDelete = (tpl: NotificationTemplate) => {
    if (isReadOnly) return;
    deleteTemplate(tpl.id, actor);
    toast({
      title: "Template deleted",
      description: `Removed "${tpl.name}" (${tpl.channel}/${tpl.language}).`,
    });
  };

  const handleExportCsv = () => {
    exportToCsv(
      filtered,
      [
        { key: "id", header: "ID", value: (t) => t.id },
        { key: "name", header: "Name", value: (t) => t.name },
        { key: "eventKey", header: "Event Key", value: (t) => t.eventKey },
        { key: "category", header: "Category", value: (t) => t.category },
        { key: "channel", header: "Channel", value: (t) => t.channel },
        { key: "format", header: "Format", value: (t) => t.format },
        { key: "language", header: "Language", value: (t) => t.language },
        { key: "status", header: "Status", value: (t) => t.status },
        { key: "version", header: "Version", value: (t) => t.version },
        { key: "subject", header: "Subject", value: (t) => t.subject },
        { key: "sentCount", header: "Sent Count", value: (t) => t.sentCount },
      ],
      "notification-templates.csv",
    );
  };

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      total: filtered.length,
      templates: filtered,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "notification-templates.json";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast({
      title: "JSON catalog exported",
      description: "notification-templates.json downloaded.",
    });
  };

  const openCreateWith = (channel: TemplateChannel = "email", eventKey = "") => {
    setCreateDefaults({ channel, eventKey });
    setCreateDrawerOpen(true);
  };

  return (
    <Page className="gap-5">
      <PageContent className="gap-5">
        {/* Editorial Command Header */}
        <header className="rounded-xl border border-border bg-card px-5 py-4 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-primary/25 bg-primary/10 text-primary">
                  <FileCode className="h-4 w-4" />
                </div>
                <h1 className="font-serif text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
                  Notification Templates
                </h1>
                <StatusBadge tone={stats.drafts > 0 ? "warning" : "success"}>
                  {stats.active} active · {stats.drafts} draft{stats.drafts === 1 ? "" : "s"}
                </StatusBadge>
                <Badge variant="outline" className="font-mono text-[10px] uppercase">
                  {stats.htmlEmails} HTML Emails · 7 Channels
                </Badge>
              </div>
              <p className="max-w-3xl text-xs text-muted-foreground">
                Channel-typed template studio: responsive inline-CSS HTML emails with sandboxed Desktop/Mobile preview and plain-text fallback, plus native editors, validation, payloads, and previews for Push, SMS, In-App, Discord, Telegram, and WhatsApp.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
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
                onClick={() => openCreateWith("email", "")}
                className="h-8 gap-1.5 text-xs"
              >
                <Plus className="h-3.5 w-3.5" /> New Template
              </Button>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-border/70 pt-3">
            <span className="mr-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Connected Controls:
            </span>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 gap-1 px-2 text-xs"
              onClick={() => navigate("notifications")}
            >
              <Bell className="h-3 w-3" /> Notification Center
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 gap-1 px-2 text-xs"
              onClick={() => navigate("template-library-admin")}
            >
              <Layers className="h-3 w-3" /> Template Library
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 gap-1 px-2 text-xs"
              onClick={() => navigate("tenant-channel-entitlements")}
            >
              <ShieldAlert className="h-3 w-3" /> Channel Entitlements
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 gap-1 px-2 text-xs"
              onClick={() => navigate("webhooks")}
            >
              <Webhook className="h-3 w-3" /> Webhooks
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 gap-1 px-2 text-xs"
              onClick={() => navigate("integrations")}
            >
              <ExternalLink className="h-3 w-3" /> Integrations
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 gap-1 px-2 text-xs"
              onClick={() => navigate("audit-log")}
            >
              <History className="h-3 w-3" /> Audit Log
            </Button>
          </div>
        </header>

        {isReadOnly && <DrawerReadOnlyNotice />}

        {/* 5-Card Interactive KPI Strip */}
        <section
          aria-label="Template catalog summary"
          className="grid grid-cols-2 gap-3 lg:grid-cols-5"
        >
          {[
            {
              label: "Total Templates",
              value: String(stats.total),
              hint: `${stats.active} active · ${stats.drafts} draft`,
              icon: FileCode,
              onClick: () => {
                setActiveTab("studio");
                setChannelFilter("all");
              },
            },
            {
              label: "HTML Email Templates",
              value: String(stats.htmlEmails),
              hint: "Responsive inline-CSS",
              icon: Mail,
              onClick: () => {
                setActiveTab("studio");
                setChannelFilter("email");
              },
            },
            {
              label: "Non-Email Templates",
              value: String(stats.otherChannels),
              hint: "Push, SMS, In-App, Bot, WA",
              icon: MessageSquare,
              onClick: () => setActiveTab("matrix"),
            },
            {
              label: "Locales & Events",
              value: `${stats.languages} / ${stats.eventKeys}`,
              hint: "Languages / unique triggers",
              icon: Globe,
              onClick: () => setActiveTab("matrix"),
            },
            {
              label: "Messages Sent",
              value: stats.totalSent.toLocaleString(),
              hint: "Cumulative deliveries",
              icon: Send,
              onClick: () => setActiveTab("audit"),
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
                  <span className="text-[11px] font-medium text-muted-foreground">
                    {kpi.label}
                  </span>
                  <Icon className="h-3.5 w-3.5 text-muted-foreground group-hover:text-primary" />
                </div>
                <div className="mt-1.5 font-mono text-xl font-bold tabular-nums text-foreground">
                  {kpi.value}
                </div>
                <div className="mt-0.5 text-[11px] text-muted-foreground">{kpi.hint}</div>
              </button>
            );
          })}
        </section>

        {/* Top-level Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
          <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 bg-muted/40 p-1">
            <TabsTrigger value="studio" className="gap-1.5 text-xs">
              <Code2 className="h-3.5 w-3.5" /> Template Studio
            </TabsTrigger>
            <TabsTrigger value="matrix" className="gap-1.5 text-xs">
              <Grid3x3 className="h-3.5 w-3.5" /> Coverage Matrix ({coverageRows.length} events)
            </TabsTrigger>
            <TabsTrigger value="audit" className="gap-1.5 text-xs">
              <History className="h-3.5 w-3.5" /> Audit History
            </TabsTrigger>
          </TabsList>

          {/* ================================================================ */}
          {/* TAB 1: TEMPLATE STUDIO                                           */}
          {/* ================================================================ */}
          <TabsContent value="studio" className="space-y-4">
            {/* Search & Filters */}
            <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[220px] flex-1">
                  <Search className="pointer-events-none absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    placeholder="Search templates by name, event key, subject, or body…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="h-8 ps-9 text-xs"
                  />
                </div>
                <Select
                  value={categoryFilter}
                  onValueChange={(v) => setCategoryFilter(v as "all" | TemplateCategory)}
                >
                  <SelectTrigger className="h-8 w-44 text-xs" aria-label="Filter by category">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All categories</SelectItem>
                    {TEMPLATE_CATEGORIES.map((cat) => (
                      <SelectItem key={cat} value={cat}>
                        {cat}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select
                  value={statusFilter}
                  onValueChange={(v) => setStatusFilter(v as "all" | TemplateStatus)}
                >
                  <SelectTrigger className="h-8 w-32 text-xs" aria-label="Filter by status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All status</SelectItem>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="draft">Draft</SelectItem>
                    <SelectItem value="disabled">Disabled</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  size="sm"
                  variant={channelFilter === "all" ? "default" : "outline"}
                  onClick={() => setChannelFilter("all")}
                  className="h-7 text-[11px]"
                >
                  All ({templates.length})
                </Button>
                {ALL_TEMPLATE_CHANNELS.map((ch) => {
                  const count = templates.filter((t) => t.channel === ch).length;
                  return (
                    <Button
                      key={ch}
                      size="sm"
                      variant={channelFilter === ch ? "default" : "outline"}
                      onClick={() => setChannelFilter(ch)}
                      className="h-7 text-[11px]"
                    >
                      {channelMeta[ch].label} ({count})
                    </Button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-12">
              {/* Template Master List */}
              <Card className="lg:col-span-4">
                <CardHeader className="border-b border-border pb-2.5">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-foreground">
                      Templates ({filtered.length})
                    </h2>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 gap-1 px-2 text-xs"
                      disabled={isReadOnly}
                      onClick={() => openCreateWith(channelFilter === "all" ? "email" : channelFilter, "")}
                    >
                      <Plus className="h-3 w-3" /> Add
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="max-h-[760px] divide-y overflow-y-auto">
                    {filtered.map((tpl) => {
                      const ch = channelMeta[tpl.channel];
                      const Icon = ch.icon;
                      const isSel = selected?.id === tpl.id;
                      return (
                        <button
                          type="button"
                          key={tpl.id}
                          onClick={() => setSelectedId(tpl.id)}
                          className={cn(
                            "w-full px-3.5 py-3 text-start transition-colors hover:bg-muted/30",
                            isSel && "bg-primary/5 ring-1 ring-inset ring-primary/20",
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex min-w-0 items-start gap-2.5">
                              <div
                                className={cn(
                                  "flex h-8 w-8 shrink-0 items-center justify-center rounded-md",
                                  ch.badgeClass,
                                )}
                              >
                                <Icon className="h-4 w-4" />
                              </div>
                              <div className="min-w-0">
                                <p className="truncate text-xs font-semibold text-foreground">
                                  {tpl.name}
                                </p>
                                <p className="truncate font-mono text-[10px] text-muted-foreground">
                                  {tpl.eventKey}
                                </p>
                                <div className="mt-1 flex flex-wrap items-center gap-1">
                                  <Badge variant="secondary" className="h-4 px-1.5 font-mono text-[9px]">
                                    {CHANNEL_SHORT_BADGE[tpl.format]}
                                  </Badge>
                                  <Badge variant="outline" className="h-4 px-1.5 font-mono text-[9px] uppercase">
                                    {tpl.language}
                                  </Badge>
                                  <span className="font-mono text-[9px] text-muted-foreground">
                                    v{tpl.version}
                                  </span>
                                </div>
                              </div>
                            </div>
                            <StatusBadge tone={statusTones[tpl.status]}>
                              {tpl.status}
                            </StatusBadge>
                          </div>
                        </button>
                      );
                    })}
                    {filtered.length === 0 && (
                      <div className="flex flex-col items-center justify-center p-8 text-center">
                        <FileCode className="h-7 w-7 text-muted-foreground" />
                        <p className="mt-2 text-sm font-medium">No templates found</p>
                        <p className="text-xs text-muted-foreground">
                          Adjust search, channel, category, or status filters.
                        </p>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>

              {/* Channel-Aware Editor & Preview Panel */}
              <div className="lg:col-span-8">
                {selected ? (
                  <Card>
                    <CardHeader className="space-y-3 border-b border-border pb-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge className="font-mono text-[10px] uppercase">
                              {CHANNEL_FORMAT_LABELS[selected.format]}
                            </Badge>
                            <Badge variant="outline" className="font-mono text-[10px]">
                              {selected.eventKey}
                            </Badge>
                            <Badge variant="outline" className="font-mono text-[10px] uppercase">
                              {selected.language} · v{selected.version}
                            </Badge>
                            <StatusBadge tone={statusTones[selected.status]}>
                              {selected.status}
                            </StatusBadge>
                          </div>
                          <h2 className="truncate font-serif text-lg font-semibold text-foreground">
                            {selected.name}
                          </h2>
                        </div>

                        {/* Action Bar */}
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 gap-1 text-xs"
                            onClick={() => setTestSendTarget(selected)}
                          >
                            <Send className="h-3 w-3" /> Test Send
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 gap-1 text-xs"
                            disabled={isReadOnly}
                            onClick={handleDuplicate}
                          >
                            <Copy className="h-3 w-3" /> Duplicate
                          </Button>
                          <Button
                            size="sm"
                            className="h-8 gap-1 text-xs"
                            disabled={isReadOnly || !isDirty || hasValidationErrors}
                            onClick={handleSave}
                          >
                            <Save className="h-3 w-3" /> Save
                          </Button>
                        </div>
                      </div>

                      {/* Lifecycle Transition Strip */}
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/25 px-3 py-1.5">
                        <span className="text-[11px] font-medium text-muted-foreground">
                          Lifecycle · Sent {selected.sentCount.toLocaleString()} times · Updated{" "}
                          {formatDateTime(selected.updatedAt)}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {selected.status !== "active" && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-6 px-2 text-[11px]"
                              disabled={isReadOnly}
                              onClick={() => handleStatusChange(selected, "active")}
                            >
                              <CheckCircle2 className="me-1 h-3 w-3 text-emerald-600" /> Activate
                            </Button>
                          )}
                          {selected.status !== "draft" && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-6 px-2 text-[11px]"
                              disabled={isReadOnly}
                              onClick={() => handleStatusChange(selected, "draft")}
                            >
                              <FileEdit className="me-1 h-3 w-3" /> Move to Draft
                            </Button>
                          )}
                          {selected.status !== "disabled" && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-6 px-2 text-[11px] text-amber-700 dark:text-amber-400"
                              disabled={isReadOnly}
                              onClick={() => handleStatusChange(selected, "disabled")}
                            >
                              <PowerOff className="me-1 h-3 w-3" /> Disable
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-6 px-2 text-[11px] text-destructive hover:text-destructive"
                            disabled={isReadOnly}
                            onClick={() => setDeleteTarget(selected)}
                          >
                            <Trash2 className="me-1 h-3 w-3" /> Delete
                          </Button>
                        </div>
                      </div>

                      {/* Real-time Validation Banner */}
                      {validationIssues.length > 0 && (
                        <div className="space-y-1">
                          {validationIssues.map((issue, idx) => (
                            <div
                              key={idx}
                              className={cn(
                                "flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs",
                                issue.level === "error"
                                  ? "border-destructive/40 bg-destructive/5 text-destructive"
                                  : "border-amber-500/35 bg-amber-500/5 text-amber-800 dark:text-amber-300",
                              )}
                            >
                              {issue.level === "error" ? (
                                <XCircle className="h-3.5 w-3.5 shrink-0" />
                              ) : (
                                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                              )}
                              <span>{issue.message}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </CardHeader>

                    <CardContent className="pt-4">
                      <Tabs value={editorTab} onValueChange={setEditorTab} className="space-y-4">
                        <TabsList className="grid w-full grid-cols-4 bg-muted/40">
                          <TabsTrigger value="editor" className="gap-1.5 text-xs">
                            <Code2 className="h-3.5 w-3.5" /> Editor
                          </TabsTrigger>
                          <TabsTrigger value="preview" className="gap-1.5 text-xs">
                            <Eye className="h-3.5 w-3.5" /> Live Preview
                          </TabsTrigger>
                          <TabsTrigger value="payload" className="gap-1.5 text-xs">
                            <FileJson className="h-3.5 w-3.5" /> Payload / JSON
                          </TabsTrigger>
                          <TabsTrigger value="revisions" className="gap-1.5 text-xs">
                            <History className="h-3.5 w-3.5" /> Revisions ({selected.revisions.length})
                          </TabsTrigger>
                        </TabsList>

                        {/* Sub-tab 1: Channel-Native Editor */}
                        <TabsContent value="editor" className="space-y-4">
                          {/* Common Metadata Row */}
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                            <div className="space-y-1 sm:col-span-2">
                              <Label htmlFor="tpl-name" className="text-[11px]">
                                Template Name
                              </Label>
                              <Input
                                id="tpl-name"
                                value={editName}
                                disabled={isReadOnly}
                                onChange={(e) => setEditName(e.target.value)}
                                className="h-8 text-xs"
                              />
                            </div>
                            <div className="space-y-1">
                              <Label htmlFor="tpl-event-key" className="text-[11px]">
                                Event Key
                              </Label>
                              <Input
                                id="tpl-event-key"
                                value={editEventKey}
                                disabled={isReadOnly}
                                onChange={(e) => setEditEventKey(e.target.value)}
                                className="h-8 font-mono text-xs"
                              />
                            </div>
                            <div className="space-y-1">
                              <Label htmlFor="tpl-lang" className="text-[11px]">
                                Language
                              </Label>
                              <Select
                                value={editLanguage}
                                onValueChange={setEditLanguage}
                                disabled={isReadOnly}
                              >
                                <SelectTrigger id="tpl-lang" className="h-8 text-xs">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {SUPPORTED_LANGUAGES.map((l) => (
                                    <SelectItem key={l.code} value={l.code}>
                                      {l.label}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          </div>

                          <Separator />

                          {/* EMAIL (HTML) EDITOR */}
                          {selected.channel === "email" && (
                            <div className="space-y-3.5">
                              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <div className="space-y-1">
                                  <Label htmlFor="tpl-subject" className="text-[11px]">
                                    Email Subject
                                  </Label>
                                  <Input
                                    id="tpl-subject"
                                    value={editSubject}
                                    disabled={isReadOnly}
                                    onChange={(e) => setEditSubject(e.target.value)}
                                    placeholder="e.g. Welcome to {{tenant_name}}, {{user_name}}!"
                                    className="h-8 text-xs"
                                  />
                                </div>
                                <div className="space-y-1">
                                  <Label htmlFor="email-preheader" className="text-[11px]">
                                    Preheader Text
                                  </Label>
                                  <Input
                                    id="email-preheader"
                                    value={editConfig.preheader ?? ""}
                                    disabled={isReadOnly}
                                    onChange={(e) => updateConfigField("preheader", e.target.value)}
                                    placeholder="Inbox preview snippet..."
                                    className="h-8 text-xs"
                                  />
                                </div>
                                <div className="space-y-1">
                                  <Label htmlFor="email-from-name" className="text-[11px]">
                                    From Name
                                  </Label>
                                  <Input
                                    id="email-from-name"
                                    value={editConfig.fromName ?? ""}
                                    disabled={isReadOnly}
                                    onChange={(e) => updateConfigField("fromName", e.target.value)}
                                    placeholder="{{tenant_name}}"
                                    className="h-8 text-xs"
                                  />
                                </div>
                                <div className="space-y-1">
                                  <Label htmlFor="email-reply-to" className="text-[11px]">
                                    Reply-To Address
                                  </Label>
                                  <Input
                                    id="email-reply-to"
                                    value={editConfig.replyTo ?? ""}
                                    disabled={isReadOnly}
                                    onChange={(e) => updateConfigField("replyTo", e.target.value)}
                                    placeholder="{{support_email}}"
                                    className="h-8 font-mono text-xs"
                                  />
                                </div>
                              </div>

                              <div className="space-y-1.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <Label htmlFor="tpl-body" className="text-[11px] font-semibold">
                                    HTML Email Source (Inline-CSS Responsive)
                                  </Label>
                                  <div className="flex flex-wrap items-center gap-1">
                                    {HTML_SNIPPETS.map((s) => (
                                      <Button
                                        key={s.label}
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        disabled={isReadOnly}
                                        className="h-6 px-2 text-[10px]"
                                        onClick={() => insertBodyText(s.snippet)}
                                      >
                                        {s.label}
                                      </Button>
                                    ))}
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="secondary"
                                      disabled={isReadOnly}
                                      className="h-6 gap-1 px-2 text-[10px]"
                                      onClick={handleLoadEmailBoilerplate}
                                    >
                                      <Wand2 className="h-3 w-3" /> Load HTML Boilerplate
                                    </Button>
                                  </div>
                                </div>
                                <Textarea
                                  id="tpl-body"
                                  value={editBody}
                                  disabled={isReadOnly}
                                  onChange={(e) => setEditBody(e.target.value)}
                                  rows={12}
                                  className="font-mono text-xs leading-relaxed"
                                />
                              </div>

                              <div className="space-y-1.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <Label htmlFor="email-plaintext" className="text-[11px]">
                                    Plain-Text Fallback (MIME text/plain)
                                  </Label>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={isReadOnly}
                                    className="h-6 gap-1 px-2 text-[10px]"
                                    onClick={handleGeneratePlainText}
                                  >
                                    <Wand2 className="h-3 w-3" /> Auto-generate from HTML
                                  </Button>
                                </div>
                                <Textarea
                                  id="email-plaintext"
                                  value={editConfig.plainTextFallback ?? ""}
                                  disabled={isReadOnly}
                                  onChange={(e) =>
                                    updateConfigField("plainTextFallback", e.target.value)
                                  }
                                  rows={4}
                                  className="font-mono text-xs"
                                />
                              </div>
                            </div>
                          )}

                          {/* PUSH EDITOR */}
                          {selected.channel === "push" && (
                            <div className="space-y-3.5">
                              <div className="space-y-1">
                                <div className="flex items-center justify-between">
                                  <Label htmlFor="tpl-subject" className="text-[11px]">
                                    Push Title
                                  </Label>
                                  <span className="font-mono text-[10px] text-muted-foreground">
                                    {editSubject.length}/65
                                  </span>
                                </div>
                                <Input
                                  id="tpl-subject"
                                  value={editSubject}
                                  disabled={isReadOnly}
                                  onChange={(e) => setEditSubject(e.target.value)}
                                  className="h-8 text-xs"
                                />
                              </div>
                              <div className="space-y-1">
                                <div className="flex items-center justify-between">
                                  <Label htmlFor="tpl-body" className="text-[11px]">
                                    Push Body
                                  </Label>
                                  <span className="font-mono text-[10px] text-muted-foreground">
                                    {editBody.length}/240
                                  </span>
                                </div>
                                <Textarea
                                  id="tpl-body"
                                  value={editBody}
                                  disabled={isReadOnly}
                                  onChange={(e) => setEditBody(e.target.value)}
                                  rows={4}
                                  className="text-xs"
                                />
                              </div>
                              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                <div className="space-y-1">
                                  <Label htmlFor="push-deeplink" className="text-[11px]">
                                    Deep Link Route
                                  </Label>
                                  <Input
                                    id="push-deeplink"
                                    value={editConfig.deepLink ?? ""}
                                    disabled={isReadOnly}
                                    onChange={(e) => updateConfigField("deepLink", e.target.value)}
                                    placeholder="/payouts/{{payout_id}}"
                                    className="h-8 font-mono text-xs"
                                  />
                                </div>
                                <div className="space-y-1">
                                  <Label htmlFor="push-priority" className="text-[11px]">
                                    Delivery Priority
                                  </Label>
                                  <Select
                                    value={editConfig.priority ?? "default"}
                                    onValueChange={(v) =>
                                      updateConfigField("priority", v as "default" | "high")
                                    }
                                    disabled={isReadOnly}
                                  >
                                    <SelectTrigger id="push-priority" className="h-8 text-xs">
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value="default">Default</SelectItem>
                                      <SelectItem value="high">High (wake device)</SelectItem>
                                    </SelectContent>
                                  </Select>
                                </div>
                                <div className="space-y-1">
                                  <Label htmlFor="push-sound" className="text-[11px]">
                                    Sound
                                  </Label>
                                  <Input
                                    id="push-sound"
                                    value={editConfig.sound ?? ""}
                                    disabled={isReadOnly}
                                    onChange={(e) => updateConfigField("sound", e.target.value)}
                                    placeholder="default"
                                    className="h-8 font-mono text-xs"
                                  />
                                </div>
                              </div>
                            </div>
                          )}

                          {/* SMS EDITOR (Plain Text Only — No Subject) */}
                          {selected.channel === "sms" && (
                            <div className="space-y-3.5">
                              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <div className="space-y-1">
                                  <Label htmlFor="sms-sender-id" className="text-[11px]">
                                    SMS Sender ID
                                  </Label>
                                  <Input
                                    id="sms-sender-id"
                                    value={editConfig.senderId ?? ""}
                                    disabled={isReadOnly}
                                    onChange={(e) => updateConfigField("senderId", e.target.value)}
                                    placeholder="PFAAS"
                                    className="h-8 font-mono text-xs"
                                  />
                                </div>
                                <div className="space-y-1">
                                  <Label htmlFor="sms-opt-out" className="text-[11px]">
                                    Opt-Out Footer
                                  </Label>
                                  <Input
                                    id="sms-opt-out"
                                    value={editConfig.optOutText ?? ""}
                                    disabled={isReadOnly}
                                    onChange={(e) => updateConfigField("optOutText", e.target.value)}
                                    placeholder="Reply STOP to opt out"
                                    className="h-8 text-xs"
                                  />
                                </div>
                              </div>

                              <div className="space-y-1.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <Label htmlFor="tpl-body" className="text-[11px]">
                                    Plain-Text SMS Message Body
                                  </Label>
                                  {smsMetrics && (
                                    <div className="flex items-center gap-2 font-mono text-[10px]">
                                      <span>
                                        {smsMetrics.length} chars · {smsMetrics.segments} segment
                                        {smsMetrics.segments === 1 ? "" : "s"}
                                      </span>
                                      <Badge
                                        variant={
                                          smsMetrics.encoding === "UCS-2"
                                            ? "destructive"
                                            : "secondary"
                                        }
                                        className="h-4 px-1.5 text-[9px]"
                                      >
                                        {smsMetrics.encoding}
                                      </Badge>
                                    </div>
                                  )}
                                </div>
                                <Textarea
                                  id="tpl-body"
                                  value={editBody}
                                  disabled={isReadOnly}
                                  onChange={(e) => setEditBody(e.target.value)}
                                  rows={5}
                                  className="font-mono text-xs"
                                />
                              </div>
                            </div>
                          )}

                          {/* IN-APP CARD EDITOR */}
                          {selected.channel === "in-app" && (
                            <div className="space-y-3.5">
                              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                <div className="space-y-1 sm:col-span-2">
                                  <Label htmlFor="tpl-subject" className="text-[11px]">
                                    Card Title
                                  </Label>
                                  <Input
                                    id="tpl-subject"
                                    value={editSubject}
                                    disabled={isReadOnly}
                                    onChange={(e) => setEditSubject(e.target.value)}
                                    className="h-8 text-xs"
                                  />
                                </div>
                                <div className="space-y-1">
                                  <Label htmlFor="inapp-severity" className="text-[11px]">
                                    Severity
                                  </Label>
                                  <Select
                                    value={editConfig.severity ?? "info"}
                                    onValueChange={(v) =>
                                      updateConfigField(
                                        "severity",
                                        v as "info" | "success" | "warning" | "critical",
                                      )
                                    }
                                    disabled={isReadOnly}
                                  >
                                    <SelectTrigger id="inapp-severity" className="h-8 text-xs">
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value="info">Info</SelectItem>
                                      <SelectItem value="success">Success</SelectItem>
                                      <SelectItem value="warning">Warning</SelectItem>
                                      <SelectItem value="critical">Critical</SelectItem>
                                    </SelectContent>
                                  </Select>
                                </div>
                              </div>
                              <div className="space-y-1">
                                <Label htmlFor="tpl-body" className="text-[11px]">
                                  Card Message
                                </Label>
                                <Textarea
                                  id="tpl-body"
                                  value={editBody}
                                  disabled={isReadOnly}
                                  onChange={(e) => setEditBody(e.target.value)}
                                  rows={4}
                                  className="text-xs"
                                />
                              </div>
                              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                <div className="space-y-1">
                                  <Label htmlFor="inapp-cta-label" className="text-[11px]">
                                    CTA Label
                                  </Label>
                                  <Input
                                    id="inapp-cta-label"
                                    value={editConfig.ctaLabel ?? ""}
                                    disabled={isReadOnly}
                                    onChange={(e) => updateConfigField("ctaLabel", e.target.value)}
                                    className="h-8 text-xs"
                                  />
                                </div>
                                <div className="space-y-1">
                                  <Label htmlFor="inapp-cta-url" className="text-[11px]">
                                    CTA Route / URL
                                  </Label>
                                  <Input
                                    id="inapp-cta-url"
                                    value={editConfig.ctaUrl ?? ""}
                                    disabled={isReadOnly}
                                    onChange={(e) => updateConfigField("ctaUrl", e.target.value)}
                                    className="h-8 font-mono text-xs"
                                  />
                                </div>
                                <div className="flex items-end justify-between rounded-lg border border-border bg-muted/20 px-3 py-1.5">
                                  <Label htmlFor="inapp-dismissible" className="text-[11px]">
                                    Dismissible
                                  </Label>
                                  <Switch
                                    id="inapp-dismissible"
                                    checked={editConfig.dismissible ?? true}
                                    onCheckedChange={(v) => updateConfigField("dismissible", v)}
                                    disabled={isReadOnly}
                                  />
                                </div>
                              </div>
                            </div>
                          )}

                          {/* DISCORD EMBED EDITOR */}
                          {selected.channel === "discord" && (
                            <div className="space-y-3.5">
                              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <div className="space-y-1">
                                  <Label htmlFor="tpl-subject" className="text-[11px]">
                                    Embed Title
                                  </Label>
                                  <Input
                                    id="tpl-subject"
                                    value={editSubject}
                                    disabled={isReadOnly}
                                    onChange={(e) => setEditSubject(e.target.value)}
                                    className="h-8 text-xs"
                                  />
                                </div>
                                <div className="space-y-1">
                                  <Label htmlFor="discord-username" className="text-[11px]">
                                    Webhook Username
                                  </Label>
                                  <Input
                                    id="discord-username"
                                    value={editConfig.webhookUsername ?? ""}
                                    disabled={isReadOnly}
                                    onChange={(e) =>
                                      updateConfigField("webhookUsername", e.target.value)
                                    }
                                    className="h-8 text-xs"
                                  />
                                </div>
                              </div>
                              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <div className="space-y-1">
                                  <Label htmlFor="discord-color" className="text-[11px]">
                                    Embed Accent Color (Hex)
                                  </Label>
                                  <div className="flex items-center gap-2">
                                    <Input
                                      id="discord-color"
                                      value={editConfig.embedColor ?? ""}
                                      disabled={isReadOnly}
                                      onChange={(e) =>
                                        updateConfigField("embedColor", e.target.value)
                                      }
                                      placeholder="#ef4444"
                                      className="h-8 font-mono text-xs"
                                    />
                                    <div className="flex items-center gap-1">
                                      {DISCORD_COLOR_PRESETS.map((hex) => (
                                        <button
                                          key={hex}
                                          type="button"
                                          disabled={isReadOnly}
                                          aria-label={`Set Discord color ${hex}`}
                                          onClick={() => updateConfigField("embedColor", hex)}
                                          className="h-5 w-5 rounded border border-border"
                                          style={{ backgroundColor: hex }}
                                        />
                                      ))}
                                    </div>
                                  </div>
                                </div>
                                <div className="space-y-1">
                                  <Label htmlFor="discord-footer" className="text-[11px]">
                                    Embed Footer Text
                                  </Label>
                                  <Input
                                    id="discord-footer"
                                    value={editConfig.footerText ?? ""}
                                    disabled={isReadOnly}
                                    onChange={(e) => updateConfigField("footerText", e.target.value)}
                                    className="h-8 text-xs"
                                  />
                                </div>
                              </div>
                              <div className="space-y-1">
                                <Label htmlFor="tpl-body" className="text-[11px]">
                                  Embed Description (Markdown)
                                </Label>
                                <Textarea
                                  id="tpl-body"
                                  value={editBody}
                                  disabled={isReadOnly}
                                  onChange={(e) => setEditBody(e.target.value)}
                                  rows={6}
                                  className="font-mono text-xs"
                                />
                              </div>
                            </div>
                          )}

                          {/* TELEGRAM BOT EDITOR */}
                          {selected.channel === "telegram" && (
                            <div className="space-y-3.5">
                              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                <div className="space-y-1">
                                  <Label htmlFor="tg-parsemode" className="text-[11px]">
                                    Parse Mode
                                  </Label>
                                  <Select
                                    value={editConfig.parseMode ?? "HTML"}
                                    onValueChange={(v) =>
                                      updateConfigField("parseMode", v as "HTML" | "MarkdownV2")
                                    }
                                    disabled={isReadOnly}
                                  >
                                    <SelectTrigger id="tg-parsemode" className="h-8 text-xs">
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value="HTML">HTML (inline tags)</SelectItem>
                                      <SelectItem value="MarkdownV2">MarkdownV2</SelectItem>
                                    </SelectContent>
                                  </Select>
                                </div>
                                <div className="space-y-1">
                                  <Label htmlFor="tg-cta-label" className="text-[11px]">
                                    Inline Button Label
                                  </Label>
                                  <Input
                                    id="tg-cta-label"
                                    value={editConfig.ctaLabel ?? ""}
                                    disabled={isReadOnly}
                                    onChange={(e) => updateConfigField("ctaLabel", e.target.value)}
                                    className="h-8 text-xs"
                                  />
                                </div>
                                <div className="space-y-1">
                                  <Label htmlFor="tg-cta-url" className="text-[11px]">
                                    Inline Button URL
                                  </Label>
                                  <Input
                                    id="tg-cta-url"
                                    value={editConfig.ctaUrl ?? ""}
                                    disabled={isReadOnly}
                                    onChange={(e) => updateConfigField("ctaUrl", e.target.value)}
                                    className="h-8 font-mono text-xs"
                                  />
                                </div>
                              </div>
                              <div className="space-y-1.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <Label htmlFor="tpl-body" className="text-[11px]">
                                    Bot Message Text
                                  </Label>
                                  <div className="flex items-center gap-1">
                                    {["<b>bold</b>", "<i>italic</i>", "<code>value</code>"].map((tag) => (
                                      <Button
                                        key={tag}
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        disabled={isReadOnly}
                                        className="h-6 px-2 font-mono text-[10px]"
                                        onClick={() => insertBodyText(` ${tag}`)}
                                      >
                                        {tag.split(">")[0] + ">"}
                                      </Button>
                                    ))}
                                  </div>
                                </div>
                                <Textarea
                                  id="tpl-body"
                                  value={editBody}
                                  disabled={isReadOnly}
                                  onChange={(e) => setEditBody(e.target.value)}
                                  rows={6}
                                  className="font-mono text-xs"
                                />
                              </div>
                            </div>
                          )}

                          {/* WHATSAPP TEMPLATE EDITOR */}
                          {selected.channel === "whatsapp" && (
                            <div className="space-y-3.5">
                              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <div className="space-y-1">
                                  <Label htmlFor="wa-category" className="text-[11px]">
                                    Meta Template Category
                                  </Label>
                                  <Select
                                    value={editConfig.whatsappCategory ?? "UTILITY"}
                                    onValueChange={(v) =>
                                      updateConfigField(
                                        "whatsappCategory",
                                        v as "UTILITY" | "AUTHENTICATION" | "MARKETING",
                                      )
                                    }
                                    disabled={isReadOnly}
                                  >
                                    <SelectTrigger id="wa-category" className="h-8 text-xs">
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value="UTILITY">UTILITY</SelectItem>
                                      <SelectItem value="AUTHENTICATION">AUTHENTICATION</SelectItem>
                                      <SelectItem value="MARKETING">MARKETING</SelectItem>
                                    </SelectContent>
                                  </Select>
                                </div>
                                <div className="space-y-1">
                                  <div className="flex items-center justify-between">
                                    <Label htmlFor="wa-header" className="text-[11px]">
                                      Header Text
                                    </Label>
                                    <span className="font-mono text-[10px] text-muted-foreground">
                                      {(editConfig.whatsappHeader ?? "").length}/60
                                    </span>
                                  </div>
                                  <Input
                                    id="wa-header"
                                    value={editConfig.whatsappHeader ?? ""}
                                    disabled={isReadOnly}
                                    onChange={(e) =>
                                      updateConfigField("whatsappHeader", e.target.value)
                                    }
                                    className="h-8 text-xs"
                                  />
                                </div>
                              </div>
                              <div className="space-y-1">
                                <div className="flex items-center justify-between">
                                  <Label htmlFor="tpl-body" className="text-[11px]">
                                    WhatsApp Body
                                  </Label>
                                  <span className="font-mono text-[10px] text-muted-foreground">
                                    {editBody.length}/1024
                                  </span>
                                </div>
                                <Textarea
                                  id="tpl-body"
                                  value={editBody}
                                  disabled={isReadOnly}
                                  onChange={(e) => setEditBody(e.target.value)}
                                  rows={5}
                                  className="text-xs"
                                />
                              </div>
                              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                <div className="space-y-1">
                                  <Label htmlFor="wa-footer" className="text-[11px]">
                                    Footer Text
                                  </Label>
                                  <Input
                                    id="wa-footer"
                                    value={editConfig.footerText ?? ""}
                                    disabled={isReadOnly}
                                    onChange={(e) => updateConfigField("footerText", e.target.value)}
                                    className="h-8 text-xs"
                                  />
                                </div>
                                <div className="space-y-1">
                                  <Label htmlFor="wa-cta-label" className="text-[11px]">
                                    CTA Button Label
                                  </Label>
                                  <Input
                                    id="wa-cta-label"
                                    value={editConfig.ctaLabel ?? ""}
                                    disabled={isReadOnly}
                                    onChange={(e) => updateConfigField("ctaLabel", e.target.value)}
                                    className="h-8 text-xs"
                                  />
                                </div>
                                <div className="space-y-1">
                                  <Label htmlFor="wa-cta-url" className="text-[11px]">
                                    CTA Button URL
                                  </Label>
                                  <Input
                                    id="wa-cta-url"
                                    value={editConfig.ctaUrl ?? ""}
                                    disabled={isReadOnly}
                                    onChange={(e) => updateConfigField("ctaUrl", e.target.value)}
                                    className="h-8 font-mono text-xs"
                                  />
                                </div>
                              </div>
                            </div>
                          )}

                          {/* Variable Chips */}
                          <div className="space-y-2 rounded-lg border border-border bg-muted/15 p-3">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                                Insert Variable (auto-extracted on save)
                              </span>
                              <span className="font-mono text-[10px] text-muted-foreground">
                                {selected.variables.length} detected
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {availableVariables.map((v) => {
                                const used = selected.variables.includes(v);
                                return (
                                  <button
                                    type="button"
                                    key={v}
                                    disabled={isReadOnly}
                                    onClick={() => insertBodyText(`{{${v}}}`)}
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
                        </TabsContent>

                        {/* Sub-tab 2: Live Channel-Native Preview */}
                        <TabsContent value="preview" className="space-y-4">
                          <NotificationTemplatePreview
                            channel={selected.channel}
                            subject={editSubject}
                            body={editBody}
                            channelConfig={editConfig}
                            sampleVars={sampleVars}
                          />

                          {selected.variables.length > 0 && (
                            <div className="space-y-2 rounded-lg border border-border bg-muted/15 p-3.5">
                              <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                                Override Preview Variables
                              </div>
                              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                                {selected.variables.map((v) => (
                                  <div key={v} className="space-y-1">
                                    <Label htmlFor={`preview-var-${v}`} className="font-mono text-[10px] text-muted-foreground">
                                      {`{{${v}}}`}
                                    </Label>
                                    <Input
                                      id={`preview-var-${v}`}
                                      value={sampleVars[v] ?? ""}
                                      onChange={(e) =>
                                        setSampleVars((prev) => ({
                                          ...prev,
                                          [v]: e.target.value,
                                        }))
                                      }
                                      className="h-7 text-xs"
                                    />
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </TabsContent>

                        {/* Sub-tab 3: Compiled Payload JSON */}
                        <TabsContent value="payload" className="space-y-3">
                          <div className="flex items-center justify-between">
                            <div className="text-xs text-muted-foreground">
                              Compiled <span className="font-mono font-semibold text-foreground">{selected.format}</span> provider payload with current sample variables.
                            </div>
                            <DrawerCopyButton value={livePayloadJson} label="Copy JSON" />
                          </div>
                          <pre className="max-h-[460px] overflow-auto rounded-lg border border-border bg-muted/30 p-4 font-mono text-xs leading-relaxed text-foreground">
                            {livePayloadJson}
                          </pre>
                        </TabsContent>

                        {/* Sub-tab 4: Revision History */}
                        <TabsContent value="revisions" className="space-y-2.5">
                          {selected.revisions.length === 0 ? (
                            <div className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                              No revisions recorded yet.
                            </div>
                          ) : (
                            <div className="divide-y divide-border rounded-lg border border-border">
                              {selected.revisions.map((rev) => (
                                <div
                                  key={rev.version}
                                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                                >
                                  <div className="space-y-0.5">
                                    <div className="flex items-center gap-2">
                                      <Badge variant="outline" className="font-mono text-[10px]">
                                        v{rev.version}
                                      </Badge>
                                      <span className="font-semibold text-foreground">{rev.note}</span>
                                      {rev.version === selected.version && (
                                        <StatusBadge tone="success">Current</StatusBadge>
                                      )}
                                    </div>
                                    <div className="text-[11px] text-muted-foreground">
                                      Saved by {rev.savedBy} · {formatDateTime(rev.savedAt)}
                                    </div>
                                  </div>
                                  {rev.version !== selected.version && (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="h-7 gap-1 text-[11px]"
                                      disabled={isReadOnly}
                                      onClick={() => handleRestoreRevision(rev.version)}
                                    >
                                      <RotateCcw className="h-3 w-3" /> Restore
                                    </Button>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </TabsContent>
                      </Tabs>
                    </CardContent>
                  </Card>
                ) : (
                  <Card>
                    <CardContent className="flex flex-col items-center justify-center py-20 text-center">
                      <Eye className="h-8 w-8 text-muted-foreground" />
                      <p className="mt-3 font-medium">Select a template</p>
                      <p className="text-sm text-muted-foreground">
                        Choose a template from the list or create a new channel-typed template.
                      </p>
                    </CardContent>
                  </Card>
                )}
              </div>
            </div>
          </TabsContent>

          {/* ================================================================ */}
          {/* TAB 2: EVENT × 7-CHANNEL COVERAGE MATRIX                         */}
          {/* ================================================================ */}
          <TabsContent value="matrix">
            <Card>
              <CardHeader className="border-b border-border pb-3">
                <h2 className="text-sm font-semibold text-foreground">
                  Event Trigger × 7-Channel Coverage Matrix
                </h2>
                <p className="text-xs text-muted-foreground">
                  Click any existing template badge to open it in Studio, or click <strong>+</strong> to create a template in that channel&apos;s native format.
                </p>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-[11px]">Event Trigger Key</TableHead>
                        <TableHead className="text-[11px]">Category</TableHead>
                        {ALL_TEMPLATE_CHANNELS.map((ch) => (
                          <TableHead key={ch} className="text-center text-[10px]">
                            {channelMeta[ch].label}
                          </TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {coverageRows.map((row) => (
                        <TableRow key={row.eventKey}>
                          <TableCell className="font-mono text-xs font-medium text-foreground">
                            {row.eventKey}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {row.category}
                          </TableCell>
                          {ALL_TEMPLATE_CHANNELS.map((ch) => {
                            const items = row.byChannel[ch] ?? [];
                            if (items.length === 0) {
                              return (
                                <TableCell key={ch} className="text-center">
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    disabled={isReadOnly}
                                    aria-label={`Create ${ch} template for ${row.eventKey}`}
                                    className="h-6 w-6 p-0 text-muted-foreground hover:text-primary"
                                    onClick={() => openCreateWith(ch, row.eventKey)}
                                  >
                                    <Plus className="h-3.5 w-3.5" />
                                  </Button>
                                </TableCell>
                              );
                            }
                            const first = items[0];
                            return (
                              <TableCell key={ch} className="text-center">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedId(first.id);
                                    setActiveTab("studio");
                                  }}
                                  className="inline-flex items-center gap-1"
                                >
                                  <StatusBadge tone={statusTones[first.status]}>
                                    {items.length > 1
                                      ? `${items.length} var`
                                      : CHANNEL_SHORT_BADGE[first.format]}
                                  </StatusBadge>
                                </button>
                              </TableCell>
                            );
                          })}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* ================================================================ */}
          {/* TAB 3: AUDIT HISTORY                                             */}
          {/* ================================================================ */}
          <TabsContent value="audit">
            <Card>
              <CardHeader className="border-b border-border pb-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-foreground">
                      Notification Template Audit History ({auditRows.length})
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Live `template.*` audit entries persisted from saves, restores, test sends, and lifecycle transitions.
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
                            {formatDateTime(row.at)}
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

      {/* Standardized Create Drawer */}
      <CreateNotificationTemplateDrawer
        open={createDrawerOpen}
        onOpenChange={setCreateDrawerOpen}
        defaultChannel={createDefaults.channel}
        defaultEventKey={createDefaults.eventKey}
        actor={actor}
        isReadOnly={isReadOnly}
        onCreated={(tpl) => {
          setSelectedId(tpl.id);
          setActiveTab("studio");
          setEditorTab("editor");
        }}
      />

      {/* Standardized Test Send Drawer */}
      <TestSendTemplateDrawer
        template={testSendTarget}
        onClose={() => setTestSendTarget(null)}
        sampleVars={sampleVars}
        onChangeSampleVar={(key, val) =>
          setSampleVars((prev) => ({ ...prev, [key]: val }))
        }
        actor={actor}
        isReadOnly={isReadOnly}
      />

      {/* Delete Confirmation Dialog */}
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
    </Page>
  );
}
