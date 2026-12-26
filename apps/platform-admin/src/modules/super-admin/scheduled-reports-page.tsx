"use client";

/**
 * Scheduled Reports Page — Terra Operations Control Plane.
 *
 * Auto-delivered analytics and finance report schedules backed by
 * `report-schedules-store`. Fixes UTC frequency pre-selection in the Edit
 * dialog, handles `lastRun: "Never"` and `lastDelivery: "pending"` cleanly,
 * and adds an AlertDialog-confirmed Delete action.
 */

import { useState, useMemo } from "react";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { exportToCsv } from "@/lib/platform/export-utils";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { triggerTextFileDownload } from "@pfaas/ui";
import { toast } from "@/hooks/use-toast";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import {
  listSchedules,
  runSchedule,
  pauseSchedule,
  resumeSchedule,
  createSchedule,
  updateSchedule,
  deleteSchedule,
  downloadLastRun,
  useSchedulesVersion,
  type ReportSchedule,
  type ScheduleCategory,
} from "@/lib/platform/report-schedules-store";
import { cn } from "@/lib/utils";
import {
  CalendarClock,
  Plus,
  Play,
  Pause,
  Mail,
  CheckCircle2,
  Download,
  FileText,
  BarChart3,
  AlertTriangle,
  Pencil,
  Trash2,
  Lock,
  Sparkles,
} from "lucide-react";

const categoryMeta: Record<
  ScheduleCategory,
  { icon: typeof FileText; iconBg: string; badgeClass: string }
> = {
  finance: {
    icon: BarChart3,
    iconBg: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
    badgeClass: "border-amber-500/30 text-amber-700 dark:text-amber-300",
  },
  analytics: {
    icon: FileText,
    iconBg: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    badgeClass: "border-emerald-500/30 text-emerald-700 dark:text-emerald-300",
  },
  growth: {
    icon: BarChart3,
    iconBg: "bg-primary/15 text-primary",
    badgeClass: "border-primary/30 text-primary",
  },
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

const FREQUENCY_OPTIONS = [
  "Daily 06:00 UTC",
  "Daily 23:00 UTC",
  "Weekly (Mon 07:00 UTC)",
  "Weekly (Fri 18:00 UTC)",
  "Monthly (1st 08:00 UTC)",
  "Quarterly (1st 09:00 UTC)",
];

const FORMAT_OPTIONS = ["CSV", "PDF", "PDF + CSV", "JSON"];

function formatScheduleDate(value: string): string {
  if (!value || value === "Never") return "Never";
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return value;
  return new Date(ms).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function ScheduledReportsPage() {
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

  useSchedulesVersion();
  const schedules = listSchedules();
  const [categoryFilter, setCategoryFilter] = useState<string>("all");

  // Create / Edit schedule dialog state
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formName, setFormName] = useState("");
  const [formCategory, setFormCategory] = useState<ScheduleCategory>("analytics");
  const [formFrequency, setFormFrequency] = useState(FREQUENCY_OPTIONS[2]);
  const [formFormat, setFormFormat] = useState("CSV");
  const [formRecipients, setFormRecipients] = useState("platform@pfaas.com");

  // Delete AlertDialog state
  const [deleteTarget, setDeleteTarget] = useState<ReportSchedule | null>(null);

  const frequencySelectOptions = useMemo(() => {
    if (!formFrequency || FREQUENCY_OPTIONS.includes(formFrequency)) return FREQUENCY_OPTIONS;
    return [formFrequency, ...FREQUENCY_OPTIONS];
  }, [formFrequency]);

  const openCreateDialog = () => {
    if (isReadOnly) return;
    setEditingId(null);
    setFormName("");
    setFormCategory("analytics");
    setFormFrequency(FREQUENCY_OPTIONS[2]);
    setFormFormat("CSV");
    setFormRecipients("platform@pfaas.com");
    setDialogOpen(true);
  };

  const openEditDialog = (sch: ReportSchedule) => {
    if (isReadOnly) return;
    setEditingId(sch.id);
    setFormName(sch.name);
    setFormCategory(sch.category);
    setFormFrequency(sch.frequency);
    setFormFormat(sch.format);
    setFormRecipients(sch.recipients.join(", "));
    setDialogOpen(true);
  };

  const handleSaveSchedule = () => {
    const trimmedName = formName.trim();
    const parsedRecipients = formRecipients
      .split(/[,;\s]+/)
      .map((r) => r.trim())
      .filter((r) => r.includes("@"));

    if (!trimmedName) {
      toast({
        title: "Report name required",
        description: "Enter a descriptive report schedule name.",
        variant: "destructive",
      });
      return;
    }
    if (parsedRecipients.length === 0) {
      toast({
        title: "Valid recipient required",
        description: "Provide at least one email address.",
        variant: "destructive",
      });
      return;
    }

    if (editingId) {
      const updated = updateSchedule(
        editingId,
        {
          name: trimmedName,
          category: formCategory,
          frequency: formFrequency,
          format: formFormat,
          recipients: parsedRecipients,
        },
        actor,
      );
      if (updated) {
        toast({
          title: "Schedule updated",
          description: `Saved "${updated.name}" (${updated.frequency}).`,
        });
      }
    } else {
      const created = createSchedule(
        {
          name: trimmedName,
          category: formCategory,
          frequency: formFrequency,
          format: formFormat,
          recipients: parsedRecipients,
        },
        actor,
      );
      toast({
        title: "Schedule created",
        description: `"${created.name}" created and active for ${created.recipients.length} recipient(s).`,
      });
    }
    setDialogOpen(false);
  };

  const handleRun = (id: string) => {
    if (isReadOnly) return;
    const sch = runSchedule(id, actor);
    if (sch) {
      toast({
        title: "Report generated",
        description: `${sch.name} generated and queued for ${sch.recipients.length} recipient(s).`,
      });
    }
  };

  const handleToggle = (id: string) => {
    if (isReadOnly) return;
    const current = schedules.find((s) => s.id === id);
    if (!current) return;
    const next = current.status === "active" ? pauseSchedule(id, actor) : resumeSchedule(id, actor);
    if (!next) return;
    toast({
      title: next.status === "active" ? "Schedule resumed" : "Schedule paused",
      description: `${next.name} ${next.status === "active" ? "resumed" : "paused"}.`,
    });
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    const ok = deleteSchedule(deleteTarget.id, actor);
    if (ok) {
      toast({
        title: "Schedule deleted",
        description: `Removed "${deleteTarget.name}" from automated report delivery.`,
      });
    }
    setDeleteTarget(null);
  };

  const handleDownload = (id: string) => {
    const sch = downloadLastRun(id, actor);
    if (!sch) return;
    const slug = sch.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const datePart =
      sch.lastRun !== "Never" && Number.isFinite(Date.parse(sch.lastRun))
        ? sch.lastRun.slice(0, 10)
        : "pending";
    const isJson = sch.format.toUpperCase().includes("JSON");
    const filename = `${slug}-${datePart}.${isJson ? "json" : "csv"}`;
    const body = isJson
      ? JSON.stringify(
          {
            reportId: sch.id,
            name: sch.name,
            category: sch.category,
            frequency: sch.frequency,
            generatedAt: sch.lastRun,
            recipients: sch.recipients,
            deliveryStatus: sch.lastDelivery,
          },
          null,
          2,
        )
      : [
          "report_id,name,category,frequency,format,last_run,delivery_status,recipients",
          `${sch.id},"${sch.name.replace(/"/g, '""')}",${sch.category},"${sch.frequency}","${sch.format}",${sch.lastRun},${sch.lastDelivery},"${sch.recipients.join("; ")}"`,
        ].join("\n");
    triggerTextFileDownload(
      filename,
      body,
      isJson ? "application/json;charset=utf-8" : "text/csv;charset=utf-8",
    );
    toast({
      title: "Report downloaded",
      description: `Saved ${filename} (${sch.format}).`,
    });
  };

  const filtered = useMemo(
    () => schedules.filter((s) => categoryFilter === "all" || s.category === categoryFilter),
    [schedules, categoryFilter],
  );

  const stats = useMemo(
    () => ({
      total: schedules.length,
      active: schedules.filter((s) => s.status === "active").length,
      failedDeliveries: schedules.filter((s) => s.lastDelivery === "failed").length,
      pendingDeliveries: schedules.filter((s) => s.lastDelivery === "pending").length,
      recipients: new Set(schedules.flatMap((s) => s.recipients)).size,
    }),
    [schedules],
  );

  const handleExportList = () => {
    exportToCsv(
      filtered,
      [
        { key: "id", header: "ID", value: (s) => s.id },
        { key: "name", header: "Name", value: (s) => s.name },
        { key: "category", header: "Category", value: (s) => s.category },
        { key: "frequency", header: "Frequency", value: (s) => s.frequency },
        { key: "format", header: "Format", value: (s) => s.format },
        { key: "lastRun", header: "Last Run", value: (s) => s.lastRun },
        { key: "nextRun", header: "Next Run", value: (s) => s.nextRun },
        { key: "lastDelivery", header: "Last Delivery", value: (s) => s.lastDelivery },
        { key: "status", header: "Status", value: (s) => s.status },
        { key: "recipients", header: "Recipients", value: (s) => s.recipients.join("; ") },
      ],
      `scheduled-reports-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const columns: Column<ReportSchedule>[] = [
    {
      key: "name",
      header: "Report",
      sortValue: (s) => s.name,
      cell: (sch) => {
        const meta = categoryMeta[sch.category];
        const Icon = meta?.icon ?? FileText;
        return (
          <div className="flex items-center gap-2.5">
            <div className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded", meta?.iconBg)}>
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-foreground">{sch.name}</p>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                <Badge variant="outline" className={cn("text-[9px] capitalize", meta?.badgeClass)}>
                  {sch.category}
                </Badge>
                <StatusBadge tone={deliveryTones[sch.lastDelivery]}>
                  last: {sch.lastDelivery}
                </StatusBadge>
              </div>
            </div>
          </div>
        );
      },
    },
    {
      key: "frequency",
      header: "Frequency",
      sortValue: (s) => s.frequency,
      cell: (s) => <span className="text-xs whitespace-nowrap">{s.frequency}</span>,
    },
    {
      key: "recipients",
      header: "Recipients",
      sortValue: (s) => s.recipients.length,
      cell: (s) => (
        <div className="flex max-w-[200px] flex-wrap gap-1">
          {s.recipients.map((r) => (
            <Badge key={r} variant="secondary" className="text-[9px]">
              {r}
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
        <Badge variant="outline" className="text-[10px] whitespace-nowrap">
          {s.format}
        </Badge>
      ),
    },
    {
      key: "lastRun",
      header: "Last Run",
      sortValue: (s) => (s.lastRun === "Never" ? "" : s.lastRun),
      cell: (s) => (
        <span
          className={cn(
            "text-xs tabular-nums whitespace-nowrap",
            s.lastRun === "Never" ? "italic text-muted-foreground" : "text-muted-foreground",
          )}
        >
          {formatScheduleDate(s.lastRun)}
        </span>
      ),
    },
    {
      key: "nextRun",
      header: "Next Run",
      sortValue: (s) => s.nextRun,
      cell: (s) => (
        <span className="text-xs tabular-nums text-muted-foreground whitespace-nowrap">
          {formatScheduleDate(s.nextRun)}
        </span>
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
        <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-[11px]"
            disabled={isReadOnly}
            onClick={() => handleRun(sch.id)}
          >
            <Play className="me-1 h-3 w-3" aria-hidden="true" /> Run
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 w-7 p-0"
            aria-label={`Edit ${sch.name}`}
            title="Edit schedule"
            disabled={isReadOnly}
            onClick={() => openEditDialog(sch)}
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 w-7 p-0"
            aria-label={sch.status === "active" ? `Pause ${sch.name}` : `Resume ${sch.name}`}
            title={sch.status === "active" ? "Pause schedule" : "Resume schedule"}
            disabled={isReadOnly}
            onClick={() => handleToggle(sch.id)}
          >
            {sch.status === "active" ? (
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 w-7 p-0"
            aria-label={`Download ${sch.name}`}
            title={sch.lastRun === "Never" ? "No run yet — export metadata" : "Download last generated report"}
            onClick={() => handleDownload(sch.id)}
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 w-7 p-0 text-destructive hover:text-destructive"
            aria-label={`Delete ${sch.name}`}
            title="Delete schedule"
            disabled={isReadOnly}
            onClick={() => setDeleteTarget(sch)}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
      ),
    },
  ];

  const isHealthy = stats.failedDeliveries === 0;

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
                  isHealthy
                    ? "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
                    : "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    isHealthy ? "bg-emerald-600 dark:bg-emerald-400" : "bg-rose-600 dark:bg-rose-400",
                  )}
                />
                {isHealthy
                  ? `${stats.active} active · all deliveries healthy`
                  : `${stats.failedDeliveries} failed deliver${stats.failedDeliveries === 1 ? "y" : "ies"} require attention`}
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" aria-hidden="true" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Scheduled Reports
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Auto-delivered analytics, finance, and growth reports with UTC cadence management and delivery tracking.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={handleExportList}
              disabled={filtered.length === 0}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" /> Export CSV
            </Button>
            <Button
              size="sm"
              variant="outline"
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
                <Plus className="h-3.5 w-3.5" aria-hidden="true" /> New Schedule
              </Button>
            ) : null}
          </div>
        </header>

        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading schedules…"
        >
          {/* 4-Column Executive KPI Strip */}
          <section
            aria-label="Scheduled reports metrics"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Schedules</span>
                <CalendarClock className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.total}
              </p>
              <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
                {stats.pendingDeliveries} awaiting first run
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Active</span>
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.active}
              </p>
              <p className="mt-1 text-[11px] tabular-nums text-emerald-700 dark:text-emerald-400">
                {stats.total > 0 ? Math.round((stats.active / stats.total) * 100) : 0}% of total schedules
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Failed Deliveries</span>
                <AlertTriangle
                  className={cn(
                    "h-4 w-4",
                    stats.failedDeliveries > 0
                      ? "text-rose-600 dark:text-rose-400"
                      : "text-emerald-600 dark:text-emerald-400",
                  )}
                  aria-hidden="true"
                />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.failedDeliveries}
              </p>
              <p
                className={cn(
                  "mt-1 text-[11px]",
                  stats.failedDeliveries > 0
                    ? "text-rose-700 dark:text-rose-400"
                    : "text-emerald-700 dark:text-emerald-400",
                )}
              >
                {stats.failedDeliveries > 0 ? "Re-run or inspect recipients" : "Zero delivery errors"}
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Recipients</span>
                <Mail className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stats.recipients}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Unique distribution emails
              </p>
            </div>
          </section>

          {/* Category filter */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">Category:</span>
            {(["all", "finance", "analytics", "growth"] as const).map((cat) => (
              <Button
                key={cat}
                size="sm"
                className="h-7 px-3 text-xs capitalize"
                variant={categoryFilter === cat ? "default" : "outline"}
                onClick={() => setCategoryFilter(cat)}
              >
                {cat}
              </Button>
            ))}
          </div>

          {/* Schedules DataTable */}
          <Card className="border-border/80">
            <CardContent className="p-4">
              <DataTable
                columns={columns}
                data={filtered}
                rowKey={(s) => s.id}
                pageSize={10}
                searchableText={(s) => `${s.name} ${s.category} ${s.frequency} ${s.recipients.join(" ")}`}
                searchPlaceholder="Search schedules…"
                emptyTitle="No schedules in this category"
                emptyDescription="Try a different filter or create a new schedule."
              />
            </CardContent>
          </Card>
        </PageAsyncBoundary>
      </PageContent>

      {/* Create / Edit Report Schedule Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingId ? "Edit Report Schedule" : "Create Scheduled Report"}</DialogTitle>
            <DialogDescription>
              Configure automated report delivery cadence, output format, and distribution list.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="sch-name" className="text-xs">
                Report name
              </Label>
              <Input
                id="sch-name"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="e.g. Weekly Tenant MRR & Liability Digest"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs">Category</Label>
                <Select value={formCategory} onValueChange={(v) => setFormCategory(v as ScheduleCategory)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="finance">Finance</SelectItem>
                    <SelectItem value="analytics">Analytics</SelectItem>
                    <SelectItem value="growth">Growth</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Output format</Label>
                <Select value={formFormat} onValueChange={setFormFormat}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {FORMAT_OPTIONS.map((fmt) => (
                      <SelectItem key={fmt} value={fmt}>
                        {fmt}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Delivery cadence</Label>
              <Select value={formFrequency} onValueChange={setFormFrequency}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {frequencySelectOptions.map((freq) => (
                    <SelectItem key={freq} value={freq}>
                      {freq}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sch-recipients" className="text-xs">
                Recipients (comma-separated emails)
              </Label>
              <Input
                id="sch-recipients"
                value={formRecipients}
                onChange={(e) => setFormRecipients(e.target.value)}
                placeholder="finance@pfaas.com, ops@pfaas.com"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleSaveSchedule} disabled={!formName.trim()}>
              {editingId ? "Save Changes" : "Create Schedule"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Schedule AlertDialog */}
      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete scheduled report?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget
                ? `This permanently deletes "${deleteTarget.name}" (${deleteTarget.frequency}) and stops automated deliveries to ${deleteTarget.recipients.length} recipient(s).`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleConfirmDelete}>
              <Trash2 className="me-1 h-3.5 w-3.5" aria-hidden="true" /> Delete Schedule
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
