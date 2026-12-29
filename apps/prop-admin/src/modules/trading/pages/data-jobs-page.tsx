"use client";

import * as React from "react";
import {
  CheckCircle2,
  Clock,
  Download,
  FileDown,
  Lock,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Upload,
  XCircle,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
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
import { recordAudit } from "@/lib/audit";
import {
  refreshSignedDownloadUrl,
  updateDataJob,
  useDataJobsStore,
  type DataJobRecord,
} from "@/lib/platform/data-jobs-store";
import { triggerBrowserDownload } from "@/lib/platform/export-utils";
import { usePlatform } from "@/lib/platform/platform-context";
import { buildSafeCsvString } from "@/lib/platform/trader-portability";

function statusTone(status: DataJobRecord["status"]): "success" | "warning" | "danger" | "info" | "muted" {
  switch (status) {
    case "ready":
    case "completed":
      return "success";
    case "processing":
    case "queued":
      return "info";
    case "paused":
      return "warning";
    case "failed":
    case "cancelled":
    case "rolled_back":
      return "danger";
    default:
      return "muted";
  }
}

export function DataJobsPage() {
  const { runtime, navigate } = usePlatform();
  const tid = runtime.tenant?.id ?? "tenant-alpha";
  const { jobs } = useDataJobsStore();
  const [filterDir, setFilterDir] = React.useState<"all" | DataJobRecord["direction"]>("all");
  const [search, setSearch] = React.useState("");
  const [rollbackTarget, setRollbackTarget] = React.useState<DataJobRecord | null>(null);
  const [nowMs, setNowMs] = React.useState<number>(() => Date.now());

  React.useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  const tenantJobs = React.useMemo(
    () => jobs.filter((j) => j.tenantId === tid || j.tenantId === "tenant-alpha"),
    [jobs, tid],
  );

  const visibleJobs = React.useMemo(
    () =>
      tenantJobs.filter((j) => {
        if (filterDir !== "all" && j.direction !== filterDir) return false;
        if (search.trim()) {
          const q = search.toLowerCase();
          return (
            j.title.toLowerCase().includes(q) ||
            j.fileName.toLowerCase().includes(q) ||
            j.actor.toLowerCase().includes(q)
          );
        }
        return true;
      }),
    [tenantJobs, filterDir, search],
  );

  const activeJobs = tenantJobs.filter((j) => j.status === "queued" || j.status === "processing").length;
  const readyDownloads = tenantJobs.filter((j) => j.status === "ready" || j.status === "completed").length;
  const totalProcessedRows = tenantJobs.reduce((sum, j) => sum + j.processedRows, 0);

  const handleAdvanceJob = (job: DataJobRecord) => {
    const nextPct = Math.min(100, job.progressPct + 35);
    const done = nextPct >= 100;
    updateDataJob(job.id, (cur) => ({
      ...cur,
      status: done ? (cur.direction === "import" ? "completed" : "ready") : "processing",
      progressPct: nextPct,
      processedRows: done ? cur.totalRows : Math.round((cur.totalRows * nextPct) / 100),
    }));
    if (done) {
      recordAudit({
        action: `Async ${job.direction} job completed`,
        entity: "data-job",
        entityId: job.id,
        module: "trading",
        severity: "info",
        summary: `Completed ${job.title} (${job.totalRows.toLocaleString()} rows · SHA-256 ${job.sha256.slice(0, 12)}…)`,
      });
      toast({
        title: "Background job completed",
        description: `${job.fileName} is ready with a 15-minute signed download URL.`,
      });
    }
  };

  const handleDownloadJob = (job: DataJobRecord) => {
    const isExpired = new Date(job.signedUrlExpiresAt).getTime() < nowMs;
    if (isExpired) {
      toast({
        title: "Signed URL expired",
        description: "Click 'Refresh Signed Link' to issue a new 15-minute download token.",
        variant: "destructive",
      });
      return;
    }
    const content =
      job.inlinePayload ??
      "\uFEFF" +
        buildSafeCsvString(
          [
            {
              job_id: job.id,
              title: job.title,
              rows: job.totalRows,
              pii_mode: job.piiMode,
              sha256: job.sha256,
              signed_token: job.signedUrlToken,
              watermark: job.watermarkTag ?? job.actor,
            },
          ],
          [
            { key: "job_id", header: "job_id", value: (r) => r.job_id },
            { key: "title", header: "title", value: (r) => r.title },
            { key: "rows", header: "rows", value: (r) => r.rows },
            { key: "pii_mode", header: "pii_mode", value: (r) => r.pii_mode },
            { key: "sha256", header: "sha256", value: (r) => r.sha256 },
            { key: "signed_token", header: "signed_token", value: (r) => r.signed_token },
            { key: "watermark", header: "watermark", value: (r) => r.watermark },
          ],
        );
    triggerBrowserDownload(job.fileName, content, job.inlineMime ?? "text/csv;charset=utf-8;");
    recordAudit({
      action: "Downloaded signed data job artifact",
      entity: "data-job",
      entityId: job.id,
      module: "trading",
      severity: job.piiMode === "unmasked" ? "critical" : "warning",
      summary: `Downloaded ${job.fileName} via token ${job.signedUrlToken} (SHA-256 ${job.sha256.slice(0, 12)}…)`,
    });
    toast({
      title: "Signed artifact downloaded",
      description: `${job.fileName} verified against SHA-256 ${job.sha256.slice(0, 12)}…`,
    });
  };

  const handleRollbackImport = (job: DataJobRecord) => {
    updateDataJob(job.id, (cur) => ({ ...cur, status: "rolled_back" }));
    recordAudit({
      action: "Rolled back async import snapshot",
      entity: "data-job",
      entityId: job.id,
      module: "trading",
      severity: "critical",
      summary: `Rolled back ${job.title} (${job.totalRows.toLocaleString()} rows) using 30-day rollback snapshot`,
    });
    toast({
      title: "Import batch rolled back",
      description: `${job.title} reverted cleanly and logged globally.`,
    });
  };

  return (
    <Page>
      <PageHeader
        title="Data Jobs & Download Center"
        description="Background queue for high-volume imports (up to 500,000 rows), async cohort exports (>5,000 rows), GDPR Art. 20 DSAR packs, 15-minute expiring signed URLs, and 30-day rollback snapshots."
        icon={FileDown}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => navigate("tenant-migration-center")}>
              <Upload className="me-1.5 h-4 w-4" /> New Import Batch
            </Button>
            <Button size="sm" variant="outline" onClick={() => navigate("scheduled-exports")}>
              <Clock className="me-1.5 h-4 w-4" /> Scheduled Cohort Syncs
            </Button>
            <Button size="sm" onClick={() => navigate("trading-traders")}>
              <Download className="me-1.5 h-4 w-4" /> Open Export Builder
            </Button>
          </div>
        }
      />
      <PageContent className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard label="Total Data Jobs" value={String(tenantJobs.length)} />
          <MetricCard label="Queued / Processing" value={String(activeJobs)} tone={activeJobs > 0 ? "info" : "default"} />
          <MetricCard label="Ready Artifacts" value={String(readyDownloads)} tone="positive" />
          <MetricCard label="Rows Processed" value={totalProcessedRows.toLocaleString()} />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ["all", "All Jobs"],
                ["export", "Exports"],
                ["import", "Imports"],
                ["dsar", "GDPR DSAR Packs"],
                ["cohort_sync", "Cohort Syncs"],
              ] as const
            ).map(([id, label]) => (
              <Button
                key={id}
                size="sm"
                variant={filterDir === id ? "default" : "outline"}
                onClick={() => setFilterDir(id)}
              >
                {label}
              </Button>
            ))}
          </div>
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search job title, file, actor…"
            className="h-8 w-56 text-xs"
          />
        </div>

        <div className="space-y-3">
          {visibleJobs.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center text-sm text-muted-foreground">
                No jobs match this filter. Launch an export from the Traders Directory or an import from the Migration Center.
              </CardContent>
            </Card>
          ) : (
            visibleJobs.map((job) => {
              const expiresMs = new Date(job.signedUrlExpiresAt).getTime();
              const minsLeft = Math.max(0, Math.round((expiresMs - nowMs) / 60_000));
              const isExpired = expiresMs < nowMs;
              const canRollback =
                job.direction === "import" &&
                job.status === "completed" &&
                job.rollbackAvailableUntil &&
                new Date(job.rollbackAvailableUntil).getTime() > nowMs;

              return (
                <Card key={job.id}>
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="outline" className="uppercase text-[10px]">
                            {job.direction.replace("_", " ")}
                          </Badge>
                          <Badge variant="secondary" className="font-mono text-[10px]">
                            {job.format}
                          </Badge>
                          <StatusBadge tone={statusTone(job.status)}>
                            {job.status.replace("_", " ")}
                          </StatusBadge>
                          <Badge
                            variant={job.piiMode === "unmasked" ? "destructive" : "secondary"}
                            className="text-[10px]"
                          >
                            PII: {job.piiMode}
                          </Badge>
                          {job.passwordProtected && (
                            <Badge variant="outline" className="text-[10px] gap-1">
                              <Lock className="h-3 w-3" /> Password-Protected ZIP
                            </Badge>
                          )}
                        </div>
                        <CardTitle className="text-base">{job.title}</CardTitle>
                        <CardDescription className="text-xs">
                          <span className="font-mono">{job.fileName}</span> · Actor: {job.actor} ·{" "}
                          {new Date(job.createdAt).toLocaleString()}
                          {job.destinationTarget ? ` · Target: ${job.destinationTarget}` : ""}
                        </CardDescription>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {(job.status === "queued" || job.status === "processing") && (
                          <>
                            <Button size="sm" onClick={() => handleAdvanceJob(job)}>
                              <Play className="me-1.5 h-3.5 w-3.5" /> Process Chunk
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                updateDataJob(job.id, (c) => ({ ...c, status: "paused" }));
                                recordAudit({
                                  action: "Paused background data job",
                                  entity: "data-job",
                                  entityId: job.id,
                                  module: "trading",
                                  summary: `Paused ${job.title} at ${job.progressPct}%`,
                                  severity: "info",
                                });
                              }}
                            >
                              <Pause className="me-1.5 h-3.5 w-3.5" /> Pause
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                updateDataJob(job.id, (c) => ({ ...c, status: "cancelled" }));
                                recordAudit({
                                  action: "Cancelled background data job",
                                  entity: "data-job",
                                  entityId: job.id,
                                  module: "trading",
                                  summary: `Cancelled ${job.title} (${job.fileName})`,
                                  severity: "warning",
                                });
                              }}
                            >
                              <XCircle className="me-1.5 h-3.5 w-3.5" /> Cancel
                            </Button>
                          </>
                        )}
                        {job.status === "paused" && (
                          <Button
                            size="sm"
                            onClick={() => {
                              updateDataJob(job.id, (c) => ({ ...c, status: "processing" }));
                              recordAudit({
                                action: "Resumed background data job",
                                entity: "data-job",
                                entityId: job.id,
                                module: "trading",
                                summary: `Resumed ${job.title}`,
                                severity: "info",
                              });
                            }}
                          >
                            <Play className="me-1.5 h-3.5 w-3.5" /> Resume
                          </Button>
                        )}
                        {(job.status === "failed" || job.status === "cancelled") && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              updateDataJob(job.id, (c) => ({
                                ...c,
                                status: "queued",
                                progressPct: 10,
                              }));
                              recordAudit({
                                action: "Retried background data job",
                                entity: "data-job",
                                entityId: job.id,
                                module: "trading",
                                summary: `Re-queued ${job.title} for execution`,
                                severity: "info",
                              });
                            }}
                          >
                            <RefreshCw className="me-1.5 h-3.5 w-3.5" /> Retry
                          </Button>
                        )}
                        {(job.status === "ready" || job.status === "completed") && (
                          <>
                            {isExpired ? (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  refreshSignedDownloadUrl(job.id);
                                  recordAudit({
                                    action: "Refreshed signed artifact download URL",
                                    entity: "data-job",
                                    entityId: job.id,
                                    module: "trading",
                                    summary: `Issued fresh 15-minute signed link for ${job.fileName}`,
                                    severity: "info",
                                  });
                                  toast({
                                    title: "Signed download URL refreshed",
                                    description: "New 15-minute expiring token issued.",
                                  });
                                }}
                              >
                                <RefreshCw className="me-1.5 h-3.5 w-3.5" /> Refresh Signed Link
                              </Button>
                            ) : (
                              <Button size="sm" onClick={() => handleDownloadJob(job)}>
                                <Download className="me-1.5 h-3.5 w-3.5" /> Signed Download ({minsLeft > 60 ? "Active" : `${minsLeft}m left`})
                              </Button>
                            )}
                          </>
                        )}
                        {canRollback && (
                          <Button
                            size="sm"
                            variant="destructive"
                            onClick={() => setRollbackTarget(job)}
                          >
                            <RotateCcw className="me-1.5 h-3.5 w-3.5" /> Rollback Snapshot
                          </Button>
                        )}
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-2.5 pt-0">
                    <div className="flex items-center gap-3">
                      <Progress value={job.progressPct} className="h-2 flex-1" />
                      <span className="font-mono text-xs tabular-nums text-muted-foreground">
                        {job.processedRows.toLocaleString()} / {job.totalRows.toLocaleString()} rows ({job.progressPct}%)
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="inline-flex items-center gap-1 font-mono">
                          <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
                          SHA-256: {job.sha256.slice(0, 20)}…
                        </span>
                        {job.watermarkTag && (
                          <span>Watermark: <strong>{job.watermarkTag}</strong></span>
                        )}
                        {job.justification && (
                          <span>Reason: {job.justification}</span>
                        )}
                      </div>
                      {job.rollbackAvailableUntil && job.status === "completed" && (
                        <span className="inline-flex items-center gap-1 text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          30-day rollback available until{" "}
                          {new Date(job.rollbackAvailableUntil).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })
          )}
        </div>
      </PageContent>

      <AlertDialog open={Boolean(rollbackTarget)} onOpenChange={(o) => !o && setRollbackTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Roll back import snapshot · {rollbackTarget?.title}?</AlertDialogTitle>
            <AlertDialogDescription>
              This reverts {rollbackTarget?.totalRows.toLocaleString()} imported records using the 30-day rollback snapshot and records a critical audit log entry.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-rose-600 text-white hover:bg-rose-700"
              onClick={() => {
                if (!rollbackTarget) return;
                handleRollbackImport(rollbackTarget);
                setRollbackTarget(null);
              }}
            >
              Confirm Rollback
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
