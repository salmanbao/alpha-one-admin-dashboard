"use client";

/**
 * Scheduled Reports Page — Auto-delivered analytics/finance reports (M13 Automation).
 *
 * Stitch screen: (new)
 * Tier 3 — Report schedules (frequency, recipients, format), run history.
 */

import { useState, useMemo } from "react";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  triggerTextFileDownload,
} from "@pfaas/ui";
import { toast } from "@/hooks/use-toast";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  listSchedules,
  runSchedule,
  pauseSchedule,
  resumeSchedule,
  createSchedule,
  updateSchedule,
  downloadLastRun,
  useSchedulesVersion,
  type ReportSchedule,
  type ScheduleCategory,
} from "@/lib/platform/report-schedules-store";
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
} from "lucide-react";

const categoryMeta: Record<string, { icon: typeof FileText; color: string }> = {
  finance: { icon: BarChart3, color: "#705c30" },
  analytics: { icon: FileText, color: "#4a7c59" },
  growth: { icon: BarChart3, color: "#6b6358" },
};

const statusTones: Record<string, "success" | "warning" | "danger"> = {
  active: "success",
  paused: "warning",
  failed: "danger",
  delivered: "success",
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

export function ScheduledReportsPage() {
  const { user } = usePlatform();
  const actor = user?.name ?? "Console operator";

  const {
    data: hydrated,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => true, { delayMs: 450 }), []);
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

  const openCreateDialog = () => {
    setEditingId(null);
    setFormName("");
    setFormCategory("analytics");
    setFormFrequency(FREQUENCY_OPTIONS[2]);
    setFormFormat("CSV");
    setFormRecipients("platform@pfaas.com");
    setDialogOpen(true);
  };

  const openEditDialog = (sch: ReportSchedule) => {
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
      toast({ title: "Report name required", description: "Enter a descriptive report schedule name.", variant: "destructive" });
      return;
    }
    if (parsedRecipients.length === 0) {
      toast({ title: "Valid recipient required", description: "Provide at least one email address.", variant: "destructive" });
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
        toast({ title: "Schedule updated", description: `Saved "${updated.name}" (${updated.frequency}).` });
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
      toast({ title: "Schedule created", description: `"${created.name}" created and active for ${created.recipients.length} recipient(s).` });
    }
    setDialogOpen(false);
  };

  const handleRun = (id: string) => {
    const sch = runSchedule(id, actor);
    if (sch) toast({ title: "Report generated", description: `${sch.name} generated and queued for ${sch.recipients.length} recipient(s).` });
  };

  const handleToggle = (id: string) => {
    const current = schedules.find((s) => s.id === id);
    if (!current) return;
    const next = current.status === "active" ? pauseSchedule(id, actor) : resumeSchedule(id, actor);
    if (!next) return;
    toast({
      title: next.status === "active" ? "Schedule resumed" : "Schedule paused",
      description: `${next.name} ${next.status === "active" ? "resumed" : "paused"}.`,
    });
  };

  const handleDownload = (id: string) => {
    const sch = downloadLastRun(id, actor);
    if (!sch) return;
    const slug = sch.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const isJson = sch.format.toUpperCase().includes("JSON");
    const filename = `${slug}-${sch.lastRun.slice(0, 10)}.${isJson ? "json" : "csv"}`;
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
    triggerTextFileDownload(filename, body, isJson ? "application/json;charset=utf-8" : "text/csv;charset=utf-8");
    toast({ title: "Report downloaded", description: `Saved ${filename} (${sch.format}).` });
  };

  const filtered = useMemo(() => {
    return schedules.filter((s) => categoryFilter === "all" || s.category === categoryFilter);
  }, [schedules, categoryFilter]);

  const stats = useMemo(() => ({
    total: schedules.length,
    active: schedules.filter((s) => s.status === "active").length,
    failedDeliveries: schedules.filter((s) => s.lastDelivery === "failed").length,
    recipients: new Set(schedules.flatMap((s) => s.recipients)).size,
  }), [schedules]);

  return (
    <Page>
      <PageHeader
        title="Scheduled Reports"
        description="Auto-delivered analytics and finance reports."
        icon={CalendarClock}
        actions={
          <Button size="sm" onClick={openCreateDialog}>
            <Plus className="me-1 h-4 w-4" /> New Schedule
          </Button>
        }
      />
      <PageContent>
        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading schedules…"
        >
        {/* Stats */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard label="Schedules" value={stats.total} icon={CalendarClock} />
          <MetricCard label="Active" value={stats.active} icon={CheckCircle2} tone="positive" />
          <MetricCard label="Failed Deliveries" value={stats.failedDeliveries} icon={AlertTriangle} tone={stats.failedDeliveries > 0 ? "negative" : "positive"} />
          <MetricCard label="Recipients" value={stats.recipients} icon={Mail} />
        </div>

        {/* Category filter */}
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium">Category:</span>
          <Button size="sm" variant={categoryFilter === "all" ? "default" : "outline"} onClick={() => setCategoryFilter("all")}>All</Button>
          <Button size="sm" variant={categoryFilter === "finance" ? "default" : "outline"} onClick={() => setCategoryFilter("finance")} className="text-[10px] capitalize">Finance</Button>
          <Button size="sm" variant={categoryFilter === "analytics" ? "default" : "outline"} onClick={() => setCategoryFilter("analytics")} className="text-[10px] capitalize">Analytics</Button>
          <Button size="sm" variant={categoryFilter === "growth" ? "default" : "outline"} onClick={() => setCategoryFilter("growth")} className="text-[10px] capitalize">Growth</Button>
        </div>

        {/* Schedules table */}
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Report</th>
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Frequency</th>
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Recipients</th>
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Format</th>
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Last Run</th>
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Next Run</th>
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Status</th>
                    <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filtered.map((sch) => {
                    const meta = categoryMeta[sch.category];
                    const Icon = meta?.icon ?? FileText;
                    return (
                      <tr key={sch.id} className="hover:bg-muted/30 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className="h-7 w-7 shrink-0 rounded flex items-center justify-center" style={{ background: `${meta?.color ?? "#6b6358"}20`, color: meta?.color ?? "#6b6358" }}>
                              <Icon className="h-3.5 w-3.5" />
                            </div>
                            <div>
                              <p className="text-sm font-medium">{sch.name}</p>
                              <div className="flex items-center gap-1.5">
                                <Badge variant="outline" className="text-[9px] capitalize" style={{ borderColor: meta?.color, color: meta?.color }}>{sch.category}</Badge>
                                <StatusBadge tone={sch.lastDelivery === "failed" ? "danger" : "success"}>last: {sch.lastDelivery}</StatusBadge>
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-sm">{sch.frequency}</td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1 max-w-[200px]">
                            {sch.recipients.map((r) => (
                              <Badge key={r} variant="secondary" className="text-[9px]">{r}</Badge>
                            ))}
                          </div>
                        </td>
                        <td className="px-4 py-3"><Badge variant="outline" className="text-[10px]">{sch.format}</Badge></td>
                        <td className="px-4 py-3 text-xs text-muted-foreground">{new Date(sch.lastRun).toLocaleString()}</td>
                        <td className="px-4 py-3 text-xs text-muted-foreground">{new Date(sch.nextRun).toLocaleString()}</td>
                        <td className="px-4 py-3"><StatusBadge tone={statusTones[sch.status]}>{sch.status}</StatusBadge></td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1">
                            <Button size="sm" variant="ghost" className="h-7 px-2 text-[10px]" onClick={() => handleRun(sch.id)}>
                              <Play className="h-3 w-3 me-1" /> Run Now
                            </Button>
                            <Button size="sm" variant="ghost" className="h-7 px-2 text-[10px]" title="Edit schedule" onClick={() => openEditDialog(sch)}>
                              <Pencil className="h-3 w-3" />
                            </Button>
                            <Button size="sm" variant="ghost" className="h-7 px-2 text-[10px]" title={sch.status === "active" ? "Pause schedule" : "Resume schedule"} onClick={() => handleToggle(sch.id)}>
                              {sch.status === "active" ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                            </Button>
                            <Button size="sm" variant="ghost" className="h-7 px-2 text-[10px]" title="Download last generated report" onClick={() => handleDownload(sch.id)}>
                              <Download className="h-3 w-3" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {filtered.length === 0 && (
                <div className="flex flex-col items-center justify-center p-8 text-center">
                  <CalendarClock className="h-8 w-8 text-muted-foreground" />
                  <p className="mt-2 font-medium">No schedules in this category</p>
                  <p className="text-sm text-muted-foreground">Try a different filter or create a new schedule.</p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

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
                <Label htmlFor="sch-name" className="text-xs">Report name</Label>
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
                        <SelectItem key={fmt} value={fmt}>{fmt}</SelectItem>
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
                    {FREQUENCY_OPTIONS.map((freq) => (
                      <SelectItem key={freq} value={freq}>{freq}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sch-recipients" className="text-xs">Recipients (comma-separated emails)</Label>
                <Input
                  id="sch-recipients"
                  value={formRecipients}
                  onChange={(e) => setFormRecipients(e.target.value)}
                  placeholder="finance@pfaas.com, ops@pfaas.com"
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
              <Button onClick={handleSaveSchedule} disabled={!formName.trim()}>
                {editingId ? "Save Changes" : "Create Schedule"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        </PageAsyncBoundary>
      </PageContent>
    </Page>
  );
}
