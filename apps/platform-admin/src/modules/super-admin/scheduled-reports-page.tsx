"use client";

/**
 * Scheduled Reports Control Plane — Platform Super Admin.
 *
 * Manages automated recurring report delivery across all 7 PFaaS domains
 * (Treasury & Billing, Payouts & Liability, Risk & Integrity, Compliance & Audit,
 * Trading Infra & SLA, Tenants & Growth, API & Usage Metering), backed by 25
 * built-in report blueprints, multi-channel delivery (Email, S3/GCS, SFTP,
 * Webhook, Slack/Discord), PII masking & encryption governance, run history
 * with failure diagnostics, and audit trails.
 */

import { useMemo, useState } from "react";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { DrawerReadOnlyNotice } from "@/components/platform/drawer-parts";
import { exportToCsv } from "@/lib/platform/export-utils";
import { useConsoleStore } from "@/lib/platform/console-store";
import { useTenants } from "@/lib/platform/tenant-store";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import { triggerTextFileDownload } from "@pfaas/ui";
import { toast } from "@/hooks/use-toast";
import {
  ALL_DELIVERY_CHANNELS,
  ALL_SCHEDULE_CATEGORIES,
  buildScheduleDownloadPayload,
  deleteSchedule,
  DELIVERY_CHANNEL_LABELS,
  downloadLastRun,
  duplicateSchedule,
  listAllRunHistory,
  listSchedules,
  LOOKBACK_LABELS,
  pauseSchedule,
  REPORT_BLUEPRINTS,
  resumeSchedule,
  retryFailedSchedules,
  runSchedule,
  SCHEDULE_CATEGORY_META,
  useSchedulesVersion,
  type DeliveryChannel,
  type ReportSchedule,
  type ScheduleCategory,
} from "@/lib/platform/report-schedules-store";
import { cn } from "@/lib/utils";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Copy,
  DollarSign,
  Download,
  ExternalLink,
  Eye,
  FileJson,
  History,
  Lock,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingUp,
  Wallet,
} from "lucide-react";
import {
  ScheduleEditorDrawer,
  ScheduleInspectorDrawer,
} from "./scheduled-reports-drawers";

const CATEGORY_ICON: Record<ScheduleCategory, typeof BarChart3> = {
  treasury: DollarSign,
  payouts: Wallet,
  risk: ShieldAlert,
  compliance: ShieldCheck,
  trading_infra: Server,
  tenants_growth: TrendingUp,
  api_usage: Activity,
};

const statusTones: Record<ReportSchedule["status"], "success" | "warning"> = {
  active: "success",
  paused: "warning",
};

const deliveryTones: Record<ReportSchedule["lastDelivery"], "success" | "danger" | "warning"> = {
  delivered: "success",
  failed: "danger",
  pending: "warning",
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

const BASELINE_REPORT_AUDIT: AuditDisplayRow[] = [
  {
    id: "raud-seed-1",
    at: "2026-12-28T07:00:00.000Z",
    actor: "Scheduler",
    action: "report.run",
    target: "sch-001",
    severity: "info",
    detail: 'Delivered "Weekly Revenue Digest" (PDF + CSV) via email, s3',
  },
  {
    id: "raud-seed-2",
    at: "2026-12-27T23:00:00.000Z",
    actor: "Scheduler",
    action: "report.failed",
    target: "sch-004",
    severity: "critical",
    detail: 'SFTP handshake timed out on sftp.settlement.example:22 for "Payout Reconciliation"',
  },
  {
    id: "raud-seed-3",
    at: "2026-12-26T23:59:00.000Z",
    actor: "Scheduler",
    action: "report.failed",
    target: "sch-014",
    severity: "critical",
    detail: 'S3 PutObject denied (KMS key expired) for "Multi-Currency Tax & FX Settlement"',
  },
  {
    id: "raud-seed-4",
    at: "2026-12-01T08:00:00.000Z",
    actor: "Platform Compliance",
    action: "report.update",
    target: "sch-009",
    severity: "info",
    detail: 'Set 7-year retention and PII masking on "SOC 2 Privileged Access Digest"',
  },
];

function formatScheduleDate(value: string): string {
  if (!value || value === "Never") return "Never";
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return value;
  return new Date(ms).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function ScheduledReportsPage() {
  const { user, navigate, isImpersonating } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly =
    isImpersonating || roleProfile.accessLevel === "Read-only review";
  const actor = user?.name ?? "Console operator";
  const consoleState = useConsoleStore();
  const tenants = useTenants();

  useSchedulesVersion();
  const schedules = listSchedules();
  const allRuns = listAllRunHistory();

  const propFirms = useMemo(
    () =>
      tenants
        .filter((t) => t.id !== "platform")
        .map((t) => ({ id: t.id, name: t.name })),
    [tenants],
  );
  const tenantNameById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const f of propFirms) map[f.id] = f.name;
    return map;
  }, [propFirms]);

  const [activeTab, setActiveTab] = useState("schedules");

  // Schedule filters
  const [categoryFilter, setCategoryFilter] = useState<"all" | ScheduleCategory>("all");
  const [deliveryFilter, setDeliveryFilter] = useState<"all" | "delivered" | "failed" | "pending">("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "paused">("all");
  const [channelFilter, setChannelFilter] = useState<"all" | DeliveryChannel>("all");

  // Catalog filters
  const [catalogSearch, setCatalogSearch] = useState("");
  const [catalogCategory, setCatalogCategory] = useState<"all" | ScheduleCategory>("all");

  // Run history filters
  const [runSearch, setRunSearch] = useState("");
  const [runStatusFilter, setRunStatusFilter] = useState<"all" | "delivered" | "failed" | "partial">("all");
  const [runTriggerFilter, setRunTriggerFilter] = useState<"all" | "scheduled" | "manual" | "retry">("all");

  // Audit filters
  const [auditSearch, setAuditSearch] = useState("");
  const [auditSeverityFilter, setAuditSeverityFilter] = useState<"all" | "info" | "warning" | "critical">("all");

  // Drawers & Delete Dialog
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState<ReportSchedule | null>(null);
  const [defaultBlueprintId, setDefaultBlueprintId] = useState<string | undefined>(undefined);
  const [inspectingId, setInspectingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ReportSchedule | null>(null);

  const inspectingSchedule = useMemo(
    () => (inspectingId ? schedules.find((s) => s.id === inspectingId) ?? null : null),
    [schedules, inspectingId],
  );

  // Metrics
  const stats = useMemo(() => {
    const active = schedules.filter((s) => s.status === "active").length;
    const failed = schedules.filter((s) => s.lastDelivery === "failed").length;
    const delivered = schedules.filter((s) => s.lastDelivery === "delivered").length;
    const evaluated = delivered + failed;
    const successRate = evaluated > 0 ? Math.round((delivered / evaluated) * 100) : 100;
    const domainsCovered = new Set(schedules.map((s) => s.category)).size;
    const channelCount = schedules.reduce((sum, s) => sum + s.delivery.channels.length, 0);
    const protectedCount = schedules.filter((s) => s.encrypted || s.maskPii).length;
    return {
      total: schedules.length,
      active,
      failed,
      successRate,
      domainsCovered,
      channelCount,
      protectedCount,
    };
  }, [schedules]);

  const filteredSchedules = useMemo(() => {
    return schedules.filter((s) => {
      if (categoryFilter !== "all" && s.category !== categoryFilter) return false;
      if (deliveryFilter !== "all" && s.lastDelivery !== deliveryFilter) return false;
      if (statusFilter !== "all" && s.status !== statusFilter) return false;
      if (channelFilter !== "all" && !s.delivery.channels.includes(channelFilter)) return false;
      return true;
    });
  }, [schedules, categoryFilter, deliveryFilter, statusFilter, channelFilter]);

  const filteredBlueprints = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return REPORT_BLUEPRINTS.filter((bp) => {
      if (catalogCategory !== "all" && bp.category !== catalogCategory) return false;
      if (
        q &&
        !bp.name.toLowerCase().includes(q) &&
        !bp.description.toLowerCase().includes(q) &&
        !bp.id.toLowerCase().includes(q) &&
        !bp.columns.some((c) => c.toLowerCase().includes(q))
      ) {
        return false;
      }
      return true;
    });
  }, [catalogSearch, catalogCategory]);

  const filteredRuns = useMemo(() => {
    const q = runSearch.trim().toLowerCase();
    return allRuns.filter((r) => {
      if (runStatusFilter !== "all" && r.status !== runStatusFilter) return false;
      if (runTriggerFilter !== "all" && r.trigger !== runTriggerFilter) return false;
      if (
        q &&
        !r.scheduleName.toLowerCase().includes(q) &&
        !r.checksum.toLowerCase().includes(q) &&
        !(r.errorMessage ?? "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [allRuns, runSearch, runStatusFilter, runTriggerFilter]);

  const auditRows = useMemo<AuditDisplayRow[]>(() => {
    const live: AuditDisplayRow[] = consoleState.audit
      .filter((entry) => entry.action.toLowerCase().startsWith("report."))
      .map((entry) => ({
        id: entry.id,
        at: typeof entry.at === "number" ? new Date(entry.at).toISOString() : String(entry.at),
        actor: entry.actor,
        action: entry.action,
        target: entry.target ?? "—",
        severity: entry.severity,
        detail: entry.detail ?? "",
      }));
    const merged = [...live, ...BASELINE_REPORT_AUDIT];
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
  const openCreateDrawer = (blueprintId?: string) => {
    if (isReadOnly) return;
    setEditingSchedule(null);
    setDefaultBlueprintId(blueprintId);
    setEditorOpen(true);
  };

  const openEditDrawer = (sch: ReportSchedule) => {
    if (isReadOnly) return;
    setEditingSchedule(sch);
    setDefaultBlueprintId(undefined);
    setEditorOpen(true);
  };

  const handleRun = (sch: ReportSchedule, trigger: "manual" | "retry" = "manual") => {
    if (isReadOnly) return;
    const updated = runSchedule(sch.id, actor, trigger);
    if (updated) {
      toast({
        title: trigger === "retry" ? "Delivery retried" : "Report generated",
        description: `"${updated.name}" delivered via ${updated.delivery.channels.join(", ")}.`,
      });
    }
  };

  const handleRetryAllFailed = () => {
    if (isReadOnly) return;
    const count = retryFailedSchedules(actor);
    toast({
      title: count > 0 ? `Retried ${count} failed schedule${count === 1 ? "" : "s"}` : "No failed deliveries",
      description: count > 0 ? "All failed report schedules have been re-dispatched." : undefined,
    });
  };

  const handleToggleStatus = (sch: ReportSchedule) => {
    if (isReadOnly) return;
    const next = sch.status === "active" ? pauseSchedule(sch.id, actor) : resumeSchedule(sch.id, actor);
    if (next) {
      toast({
        title: next.status === "active" ? "Schedule resumed" : "Schedule paused",
        description: `${next.name} is now ${next.status}.`,
      });
    }
  };

  const handleDuplicate = (sch: ReportSchedule) => {
    if (isReadOnly) return;
    const copy = duplicateSchedule(sch.id, actor);
    if (copy) {
      toast({
        title: "Schedule duplicated",
        description: `Created "${copy.name}" as paused.`,
      });
    }
  };

  const handleDownload = (sch: ReportSchedule) => {
    downloadLastRun(sch.id, actor);
    const { filename, content, mimeType } = buildScheduleDownloadPayload(sch);
    triggerTextFileDownload(filename, content, mimeType);
    toast({
      title: "Report downloaded",
      description: `Saved ${filename} (${sch.format}).`,
    });
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    if (deleteSchedule(deleteTarget.id, actor)) {
      if (inspectingId === deleteTarget.id) setInspectingId(null);
      toast({
        title: "Schedule deleted",
        description: `Removed "${deleteTarget.name}" from automated delivery.`,
      });
    }
    setDeleteTarget(null);
  };

  const handleExportCsv = () => {
    exportToCsv(
      filteredSchedules,
      [
        { key: "id", header: "ID", value: (s) => s.id },
        { key: "blueprintId", header: "Blueprint", value: (s) => s.blueprintId },
        { key: "name", header: "Name", value: (s) => s.name },
        { key: "category", header: "Domain", value: (s) => SCHEDULE_CATEGORY_META[s.category].label },
        { key: "frequency", header: "Frequency", value: (s) => s.frequency },
        { key: "timezone", header: "Timezone", value: (s) => s.timezone },
        { key: "lookback", header: "Lookback", value: (s) => LOOKBACK_LABELS[s.lookback] },
        { key: "format", header: "Format", value: (s) => s.format },
        { key: "channels", header: "Channels", value: (s) => s.delivery.channels.join("; ") },
        { key: "maskPii", header: "PII Masked", value: (s) => (s.maskPii ? "Yes" : "No") },
        { key: "encrypted", header: "Encrypted", value: (s) => (s.encrypted ? "Yes" : "No") },
        { key: "retentionDays", header: "Retention (d)", value: (s) => s.retentionDays },
        { key: "lastDelivery", header: "Last Delivery", value: (s) => s.lastDelivery },
        { key: "status", header: "Status", value: (s) => s.status },
      ],
      `scheduled-reports-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      totalSchedules: filteredSchedules.length,
      blueprintsCount: REPORT_BLUEPRINTS.length,
      schedules: filteredSchedules,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `scheduled-reports-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast({ title: "JSON snapshot exported", description: "Scheduled reports configuration saved." });
  };

  const columns: Column<ReportSchedule>[] = [
    {
      key: "name",
      header: "Report & Domain",
      sortValue: (s) => s.name,
      cell: (sch) => {
        const Icon = CATEGORY_ICON[sch.category];
        return (
          <div className="flex items-start gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-muted/40 text-primary">
              <Icon className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-foreground">{sch.name}</p>
              <div className="mt-0.5 flex flex-wrap items-center gap-1">
                <Badge variant="outline" className="h-4 px-1.5 text-[9px]">
                  {SCHEDULE_CATEGORY_META[sch.category].shortLabel}
                </Badge>
                <StatusBadge tone={deliveryTones[sch.lastDelivery]}>
                  {sch.lastDelivery}
                </StatusBadge>
                {sch.maskPii && (
                  <Badge variant="secondary" className="h-4 px-1 text-[9px]">
                    PII
                  </Badge>
                )}
                {sch.encrypted && (
                  <Lock className="h-3 w-3 text-muted-foreground" aria-label="Encrypted" />
                )}
              </div>
            </div>
          </div>
        );
      },
    },
    {
      key: "cadence",
      header: "Cadence & Scope",
      sortValue: (s) => s.frequency,
      cell: (s) => (
        <div className="space-y-0.5 text-[11px]">
          <div className="font-medium text-foreground whitespace-nowrap">
            {s.cronExpression ? `Cron: ${s.cronExpression}` : s.frequency}
          </div>
          <div className="text-muted-foreground whitespace-nowrap">
            {LOOKBACK_LABELS[s.lookback]} · {s.timezone} ·{" "}
            {s.scope.mode === "all" ? "All Firms" : s.scope.mode === "tier" ? s.scope.tier : `${s.scope.tenantIds?.length ?? 0} firm(s)`}
          </div>
        </div>
      ),
    },
    {
      key: "channels",
      header: "Delivery Channels",
      sortValue: (s) => s.delivery.channels.length,
      cell: (s) => (
        <div className="flex max-w-[180px] flex-wrap gap-1">
          {s.delivery.channels.map((ch) => (
            <Badge key={ch} variant="secondary" className="h-4 px-1.5 text-[9px]">
              {DELIVERY_CHANNEL_LABELS[ch]}
            </Badge>
          ))}
        </div>
      ),
    },
    {
      key: "format",
      header: "Format",
      sortValue: (s) => s.format,
      cell: (s) => (
        <Badge variant="outline" className="font-mono text-[10px] whitespace-nowrap">
          {s.format}
        </Badge>
      ),
    },
    {
      key: "lastRun",
      header: "Last / Next Run",
      sortValue: (s) => (s.lastRun === "Never" ? "" : s.lastRun),
      cell: (s) => (
        <div className="space-y-0.5 font-mono text-[10px] tabular-nums text-muted-foreground whitespace-nowrap">
          <div>Last: {formatScheduleDate(s.lastRun)}</div>
          <div>Next: {formatScheduleDate(s.nextRun)}</div>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortValue: (s) => s.status,
      cell: (s) => <StatusBadge tone={statusTones[s.status]}>{s.status}</StatusBadge>,
    },
    {
      key: "actions",
      header: "Actions",
      cell: (sch) => (
        <div className="flex items-center justify-end gap-0.5" onClick={(e) => e.stopPropagation()}>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-[11px]"
            disabled={isReadOnly}
            onClick={() => handleRun(sch, sch.lastDelivery === "failed" ? "retry" : "manual")}
          >
            {sch.lastDelivery === "failed" ? (
              <>
                <RotateCcw className="me-1 h-3 w-3 text-destructive" /> Retry
              </>
            ) : (
              <>
                <Play className="me-1 h-3 w-3" /> Run
              </>
            )}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 w-7 p-0"
            aria-label={`Inspect ${sch.name}`}
            title="Inspect schedule & run history"
            onClick={() => setInspectingId(sch.id)}
          >
            <Eye className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 w-7 p-0"
            aria-label={`Edit ${sch.name}`}
            disabled={isReadOnly}
            onClick={() => openEditDrawer(sch)}
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 w-7 p-0"
            aria-label={`Duplicate ${sch.name}`}
            disabled={isReadOnly}
            onClick={() => handleDuplicate(sch)}
          >
            <Copy className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 w-7 p-0"
            aria-label={sch.status === "active" ? `Pause ${sch.name}` : `Resume ${sch.name}`}
            disabled={isReadOnly}
            onClick={() => handleToggleStatus(sch)}
          >
            {sch.status === "active" ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 w-7 p-0"
            aria-label={`Download ${sch.name}`}
            onClick={() => handleDownload(sch)}
          >
            <Download className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 w-7 p-0 text-destructive hover:text-destructive"
            aria-label={`Delete ${sch.name}`}
            disabled={isReadOnly}
            onClick={() => setDeleteTarget(sch)}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  const isHealthy = stats.failed === 0;

  return (
    <Page className="gap-5">
      <PageContent className="gap-5">
        {/* Editorial Command Header */}
        <header className="rounded-xl border border-border bg-card px-5 py-4 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-primary/25 bg-primary/10 text-primary">
                  <CalendarClock className="h-4 w-4" />
                </div>
                <h1 className="font-serif text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
                  Scheduled Reports
                </h1>
                <StatusBadge tone={isHealthy ? "success" : "danger"}>
                  {isHealthy
                    ? `${stats.active} active · all healthy`
                    : `${stats.failed} failed deliver${stats.failed === 1 ? "y" : "ies"}`}
                </StatusBadge>
                <Badge variant="outline" className="font-mono text-[10px] uppercase">
                  {REPORT_BLUEPRINTS.length} Blueprints · 7 Domains
                </Badge>
              </div>
              <p className="max-w-3xl text-xs text-muted-foreground">
                Institutional multi-domain report orchestration across Treasury &amp; Billing, Payouts &amp; Liability, Risk &amp; Integrity, Compliance &amp; Audit, Trading Infra &amp; SLA, Tenants &amp; Growth, and API &amp; Usage Metering with Email, S3/GCS, SFTP, Webhook, and Slack/Discord delivery.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {stats.failed > 0 && (
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={isReadOnly}
                  onClick={handleRetryAllFailed}
                  className="h-8 gap-1.5 text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Retry Failed ({stats.failed})
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                onClick={handleExportJson}
                className="h-8 gap-1.5 text-xs"
              >
                <FileJson className="h-3.5 w-3.5" /> Export JSON
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={handleExportCsv}
                disabled={filteredSchedules.length === 0}
                className="h-8 gap-1.5 text-xs"
              >
                <Download className="h-3.5 w-3.5" /> Export CSV
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => navigate("ai-copilot")}
                className="h-8 gap-1.5 text-xs"
              >
                <Sparkles className="h-3.5 w-3.5 text-primary" /> Ask Copilot
              </Button>
              <Button
                size="sm"
                disabled={isReadOnly}
                onClick={() => openCreateDrawer(undefined)}
                className="h-8 gap-1.5 text-xs"
              >
                <Plus className="h-3.5 w-3.5" /> New Schedule
              </Button>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-border/70 pt-3">
            <span className="mr-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Connected Controls:
            </span>
            {[
              { viewId: "platform-analytics", label: "Platform Analytics" },
              { viewId: "compliance-reports", label: "Compliance Reports" },
              { viewId: "platform-financials", label: "Financial Overview" },
              { viewId: "payout-ledger", label: "Payout Ledger" },
              { viewId: "risk-engine", label: "Risk Engine" },
              { viewId: "sla-monitoring", label: "SLA Monitoring" },
              { viewId: "usage-metering", label: "Usage Metering" },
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
          aria-label="Scheduled reports metrics"
          className="grid grid-cols-2 gap-3 lg:grid-cols-5"
        >
          {[
            {
              label: "Active Schedules",
              value: `${stats.active} / ${stats.total}`,
              hint: `${stats.total - stats.active} paused`,
              icon: CheckCircle2,
              onClick: () => setActiveTab("schedules"),
            },
            {
              label: "Delivery Health",
              value: `${stats.successRate}%`,
              hint: stats.failed > 0 ? `${stats.failed} failed needing retry` : "Zero failed runs",
              icon: AlertTriangle,
              accent: stats.failed > 0 ? "text-destructive" : "text-emerald-600 dark:text-emerald-400",
              onClick: () => {
                setActiveTab("schedules");
                setDeliveryFilter(stats.failed > 0 ? "failed" : "all");
              },
            },
            {
              label: "Domains Covered",
              value: `${stats.domainsCovered} / 7`,
              hint: `${REPORT_BLUEPRINTS.length} catalog blueprints`,
              icon: BookOpen,
              onClick: () => setActiveTab("catalog"),
            },
            {
              label: "Active Endpoints",
              value: String(stats.channelCount),
              hint: "Email, S3, SFTP, Hook, Slack",
              icon: Server,
              onClick: () => setActiveTab("runs"),
            },
            {
              label: "Encrypted / Masked",
              value: String(stats.protectedCount),
              hint: "PGP/KMS or PII redacted",
              icon: Lock,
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
            <TabsTrigger value="schedules" className="gap-1.5 text-xs">
              <CalendarClock className="h-3.5 w-3.5" /> Active Schedules ({schedules.length})
            </TabsTrigger>
            <TabsTrigger value="catalog" className="gap-1.5 text-xs">
              <BookOpen className="h-3.5 w-3.5" /> Report Catalog ({REPORT_BLUEPRINTS.length})
            </TabsTrigger>
            <TabsTrigger value="runs" className="gap-1.5 text-xs">
              <Activity className="h-3.5 w-3.5" /> Delivery History ({allRuns.length})
            </TabsTrigger>
            <TabsTrigger value="audit" className="gap-1.5 text-xs">
              <History className="h-3.5 w-3.5" /> Audit History
            </TabsTrigger>
          </TabsList>

          {/* ================================================================ */}
          {/* TAB 1: ACTIVE SCHEDULES                                          */}
          {/* ================================================================ */}
          <TabsContent value="schedules" className="space-y-4">
            <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  size="sm"
                  className="h-7 px-2.5 text-[11px]"
                  variant={categoryFilter === "all" ? "default" : "outline"}
                  onClick={() => setCategoryFilter("all")}
                >
                  All ({schedules.length})
                </Button>
                {ALL_SCHEDULE_CATEGORIES.map((cat) => {
                  const count = schedules.filter((s) => s.category === cat).length;
                  return (
                    <Button
                      key={cat}
                      size="sm"
                      className="h-7 px-2.5 text-[11px]"
                      variant={categoryFilter === cat ? "default" : "outline"}
                      onClick={() => setCategoryFilter(cat)}
                    >
                      {SCHEDULE_CATEGORY_META[cat].shortLabel} ({count})
                    </Button>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  value={deliveryFilter}
                  onValueChange={(v) =>
                    setDeliveryFilter(v as "all" | "delivered" | "failed" | "pending")
                  }
                >
                  <SelectTrigger className="h-8 w-40 text-xs" aria-label="Filter by delivery status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All delivery states</SelectItem>
                    <SelectItem value="delivered">Delivered</SelectItem>
                    <SelectItem value="failed">Failed</SelectItem>
                    <SelectItem value="pending">Pending</SelectItem>
                  </SelectContent>
                </Select>
                <Select
                  value={statusFilter}
                  onValueChange={(v) => setStatusFilter(v as "all" | "active" | "paused")}
                >
                  <SelectTrigger className="h-8 w-36 text-xs" aria-label="Filter by schedule status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All statuses</SelectItem>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="paused">Paused</SelectItem>
                  </SelectContent>
                </Select>
                <Select
                  value={channelFilter}
                  onValueChange={(v) => setChannelFilter(v as "all" | DeliveryChannel)}
                >
                  <SelectTrigger className="h-8 w-40 text-xs" aria-label="Filter by delivery channel">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All channels</SelectItem>
                    {ALL_DELIVERY_CHANNELS.map((ch) => (
                      <SelectItem key={ch} value={ch}>
                        {DELIVERY_CHANNEL_LABELS[ch]}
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
                  data={filteredSchedules}
                  rowKey={(s) => s.id}
                  pageSize={10}
                  onRowClick={(sch) => setInspectingId(sch.id)}
                  searchableText={(s) =>
                    `${s.name} ${s.category} ${s.blueprintId} ${s.frequency} ${s.recipients.join(" ")} ${s.delivery.channels.join(" ")}`
                  }
                  searchPlaceholder="Search schedules by name, blueprint, channel, or recipient…"
                  emptyTitle="No schedules match these filters"
                  emptyDescription="Adjust filters or pick a report blueprint from the Report Catalog."
                />
              </CardContent>
            </Card>
          </TabsContent>

          {/* ================================================================ */}
          {/* TAB 2: REPORT BLUEPRINT CATALOG (25 BLUEPRINTS)                  */}
          {/* ================================================================ */}
          <TabsContent value="catalog" className="space-y-4">
            <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[220px] flex-1">
                  <Search className="pointer-events-none absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    placeholder="Search 25 blueprints by name, column, or metric…"
                    value={catalogSearch}
                    onChange={(e) => setCatalogSearch(e.target.value)}
                    className="h-8 ps-9 text-xs"
                  />
                </div>
                <span className="text-xs text-muted-foreground">
                  Showing {filteredBlueprints.length} of {REPORT_BLUEPRINTS.length} blueprints
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  size="sm"
                  className="h-7 px-2.5 text-[11px]"
                  variant={catalogCategory === "all" ? "default" : "outline"}
                  onClick={() => setCatalogCategory("all")}
                >
                  All Domains ({REPORT_BLUEPRINTS.length})
                </Button>
                {ALL_SCHEDULE_CATEGORIES.map((cat) => {
                  const count = REPORT_BLUEPRINTS.filter((b) => b.category === cat).length;
                  return (
                    <Button
                      key={cat}
                      size="sm"
                      className="h-7 px-2.5 text-[11px]"
                      variant={catalogCategory === cat ? "default" : "outline"}
                      onClick={() => setCatalogCategory(cat)}
                    >
                      {SCHEDULE_CATEGORY_META[cat].shortLabel} ({count})
                    </Button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
              {filteredBlueprints.map((bp) => {
                const Icon = CATEGORY_ICON[bp.category];
                const activeCount = schedules.filter((s) => s.blueprintId === bp.id).length;
                return (
                  <Card key={bp.id} className="flex flex-col justify-between border-border/80">
                    <CardHeader className="space-y-2 pb-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-muted/40 text-primary">
                            <Icon className="h-3.5 w-3.5" />
                          </div>
                          <Badge variant="outline" className="text-[10px]">
                            {SCHEDULE_CATEGORY_META[bp.category].shortLabel}
                          </Badge>
                        </div>
                        <div className="flex items-center gap-1">
                          {bp.piiSensitive && (
                            <Badge variant="secondary" className="text-[9px]">
                              PII
                            </Badge>
                          )}
                          <Badge variant="outline" className="font-mono text-[9px]">
                            {bp.defaultFormat}
                          </Badge>
                        </div>
                      </div>
                      <div>
                        <h3 className="text-sm font-semibold leading-snug text-foreground">
                          {bp.name}
                        </h3>
                        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                          {bp.description}
                        </p>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-3 pt-1">
                      <div className="flex flex-wrap gap-1">
                        {bp.columns.map((col) => (
                          <Badge key={col} variant="secondary" className="font-mono text-[9px]">
                            {col}
                          </Badge>
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5 text-[10px] text-muted-foreground">
                        <span>
                          {bp.defaultFrequency} · {bp.regulatoryRetentionDays}d retention
                        </span>
                        <span className="font-mono">
                          {activeCount} scheduled
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 gap-1 px-2 text-xs"
                          onClick={() => navigate(bp.sourceViewId)}
                        >
                          <ExternalLink className="h-3 w-3" /> Source View
                        </Button>
                        <Button
                          size="sm"
                          className="h-7 gap-1 text-xs"
                          disabled={isReadOnly}
                          onClick={() => openCreateDrawer(bp.id)}
                        >
                          <Plus className="h-3 w-3" /> Schedule Report
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </TabsContent>

          {/* ================================================================ */}
          {/* TAB 3: FLEET DELIVERY & RUN HISTORY                              */}
          {/* ================================================================ */}
          <TabsContent value="runs">
            <Card>
              <CardHeader className="border-b border-border pb-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-foreground">
                      Fleet Delivery &amp; Run History ({filteredRuns.length})
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Chronological execution log with row counts, durations, SHA-256 checksums, and transport error diagnostics.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative w-48">
                      <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                      <Input
                        value={runSearch}
                        onChange={(e) => setRunSearch(e.target.value)}
                        placeholder="Search runs, checksums..."
                        className="h-8 pl-8 text-xs"
                      />
                    </div>
                    <Select
                      value={runStatusFilter}
                      onValueChange={(v) =>
                        setRunStatusFilter(v as "all" | "delivered" | "failed" | "partial")
                      }
                    >
                      <SelectTrigger className="h-8 w-32 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Status</SelectItem>
                        <SelectItem value="delivered">Delivered</SelectItem>
                        <SelectItem value="failed">Failed</SelectItem>
                        <SelectItem value="partial">Partial</SelectItem>
                      </SelectContent>
                    </Select>
                    <Select
                      value={runTriggerFilter}
                      onValueChange={(v) =>
                        setRunTriggerFilter(v as "all" | "scheduled" | "manual" | "retry")
                      }
                    >
                      <SelectTrigger className="h-8 w-32 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Triggers</SelectItem>
                        <SelectItem value="scheduled">Scheduled</SelectItem>
                        <SelectItem value="manual">Manual</SelectItem>
                        <SelectItem value="retry">Retry</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-[11px]">Timestamp</TableHead>
                        <TableHead className="text-[11px]">Schedule</TableHead>
                        <TableHead className="text-[11px]">Trigger</TableHead>
                        <TableHead className="text-[11px]">Status</TableHead>
                        <TableHead className="text-[11px]">Channels</TableHead>
                        <TableHead className="text-right text-[11px]">Rows / Size</TableHead>
                        <TableHead className="text-right text-[11px]">Duration</TableHead>
                        <TableHead className="text-[11px]">Checksum / Error</TableHead>
                        <TableHead className="text-right text-[11px]">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredRuns.map((run) => {
                        const parent = schedules.find((s) => s.id === run.scheduleId);
                        return (
                          <TableRow key={run.id}>
                            <TableCell className="whitespace-nowrap font-mono text-[11px] text-muted-foreground">
                              {formatScheduleDate(run.triggeredAt)}
                            </TableCell>
                            <TableCell className="text-xs font-medium text-foreground">
                              {run.scheduleName}
                            </TableCell>
                            <TableCell className="text-xs capitalize">{run.trigger}</TableCell>
                            <TableCell>
                              <StatusBadge
                                tone={
                                  run.status === "delivered"
                                    ? "success"
                                    : run.status === "failed"
                                      ? "danger"
                                      : "warning"
                                }
                              >
                                {run.status}
                              </StatusBadge>
                            </TableCell>
                            <TableCell>
                              <div className="flex flex-wrap gap-1">
                                {run.channels.map((ch) => (
                                  <Badge key={ch} variant="secondary" className="h-4 px-1 text-[9px]">
                                    {DELIVERY_CHANNEL_LABELS[ch]}
                                  </Badge>
                                ))}
                              </div>
                            </TableCell>
                            <TableCell className="text-right font-mono text-[11px] tabular-nums">
                              {run.rowCount} / {run.fileSizeKb} KB
                            </TableCell>
                            <TableCell className="text-right font-mono text-[11px] tabular-nums">
                              {(run.durationMs / 1000).toFixed(2)}s
                            </TableCell>
                            <TableCell className="max-w-xs truncate font-mono text-[10px] text-muted-foreground">
                              {run.errorMessage ? (
                                <span className="text-destructive">{run.errorMessage}</span>
                              ) : (
                                run.checksum
                              )}
                            </TableCell>
                            <TableCell className="text-right">
                              {parent && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 px-2 text-[11px]"
                                  onClick={() => setInspectingId(parent.id)}
                                >
                                  Inspect
                                </Button>
                              )}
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

          {/* ================================================================ */}
          {/* TAB 4: AUDIT HISTORY                                             */}
          {/* ================================================================ */}
          <TabsContent value="audit">
            <Card>
              <CardHeader className="border-b border-border pb-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-foreground">
                      Scheduled Reports Audit History ({auditRows.length})
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Live `report.*` audit entries merged with baseline delivery checkpoints.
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
                            {formatScheduleDate(row.at)}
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

      {/* Create / Edit Drawer */}
      <ScheduleEditorDrawer
        open={editorOpen}
        onOpenChange={setEditorOpen}
        editingSchedule={editingSchedule}
        defaultBlueprintId={defaultBlueprintId}
        propFirms={propFirms}
        actor={actor}
        isReadOnly={isReadOnly}
        onSaved={(sch) => {
          setActiveTab("schedules");
          setInspectingId(sch.id);
        }}
      />

      {/* Inspector Drawer */}
      <ScheduleInspectorDrawer
        schedule={inspectingSchedule}
        onClose={() => setInspectingId(null)}
        tenantNameById={tenantNameById}
        isReadOnly={isReadOnly}
        onRunNow={handleRun}
        onEdit={(sch) => {
          setInspectingId(null);
          openEditDrawer(sch);
        }}
        onToggleStatus={handleToggleStatus}
        onDownload={handleDownload}
        onNavigateSource={(viewId) => navigate(viewId)}
      />

      {/* Delete Confirmation Dialog */}
      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete schedule &ldquo;{deleteTarget?.name}&rdquo;?</AlertDialogTitle>
            <AlertDialogDescription>
              Stops automated delivery across {deleteTarget?.delivery.channels.join(", ")} and records a warning entry in the audit log.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleConfirmDelete}
            >
              Delete schedule
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
