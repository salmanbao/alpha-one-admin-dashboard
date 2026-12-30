"use client";

import * as React from "react";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  Copy,
  Database,
  Download,
  Eye,
  FastForward,
  FileDown,
  FileJson,
  Lock,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  XCircle,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import {
  deleteMappingPreset,
  enqueueDataJob,
  purgeExpiredJobs,
  refreshSignedDownloadUrl,
  updateDataJob,
  upsertCohortSync,
  useDataJobsStore,
  type CohortSyncSchedule,
  type DataJobRecord,
} from "@/lib/platform/data-jobs-store";
import { exportToCsv, triggerBrowserDownload } from "@/lib/platform/export-utils";
import { usePlatform } from "@/lib/platform/platform-context";
import { getTradingRoleCapabilities } from "@/lib/platform/prop-role-workspace";
import { buildSafeCsvString, computeSha256Hex } from "@/lib/platform/trader-portability";
import {
  buildArtifactManifestJson,
  buildDataJobsLedgerCsvRows,
  buildEnrichedDataJobs,
  computeDataJobsMetrics,
  filterAndSortDataJobs,
  validateDataJobsPolicy,
  validateNewJobInput,
  validateRollbackConfirmation,
  validateUnmaskedDownloadRequest,
  type DataJobPiiFilter,
  type DataJobsPolicyConfig,
  type DataJobSortKey,
  type DataJobStatusFilter,
  type EnrichedDataJob,
  type NewJobFormInput,
  type NewJobTemplateKey,
} from "@/modules/trading/data-jobs-logic";
import {
  getDataJobsOpsState,
  recordArtifactDownload,
  recordJobRetry,
  revokeSignedToken,
  updateDataJobsPolicy,
  useDataJobsOpsVersion,
} from "@/modules/trading/data-jobs-ops-store";

const JOB_TEMPLATES: Record<
  NewJobTemplateKey,
  {
    label: string;
    direction: DataJobRecord["direction"];
    defaultTitle: string;
    defaultFormat: DataJobRecord["format"];
    defaultRows: number;
    defaultPii: "masked" | "unmasked";
    defaultJustification: string;
    defaultFileName: string;
  }
> = {
  funded_risk: {
    label: "Funded Traders Risk Snapshot",
    direction: "export",
    defaultTitle: "Funded Core Traders — Risk & Drawdown Snapshot",
    defaultFormat: "XLSX",
    defaultRows: 4200,
    defaultPii: "masked",
    defaultJustification: "Daily funded book risk & liquidity reconciliation",
    defaultFileName: "funded-risk-snapshot.xlsx",
  },
  payout_tax: {
    label: "Monthly Payout & Tax Ledger",
    direction: "export",
    defaultTitle: "Monthly Payout & W-8/W-9 Compliance Ledger",
    defaultFormat: "CSV",
    defaultRows: 1850,
    defaultPii: "unmasked",
    defaultJustification: "Monthly external tax partner W-8BEN/W-9 filing",
    defaultFileName: "monthly-payout-tax-ledger.csv",
  },
  gdpr_dsar: {
    label: "GDPR Art. 20 DSAR Pack",
    direction: "dsar",
    defaultTitle: "GDPR Art. 20 DSAR Pack — Trader Subject Export",
    defaultFormat: "DSAR_ZIP",
    defaultRows: 350,
    defaultPii: "unmasked",
    defaultJustification: "Verified GDPR subject access request ticket",
    defaultFileName: "gdpr-dsar-subject-pack.zip",
  },
  ib_commissions: {
    label: "Affiliate / IB Commission Export",
    direction: "export",
    defaultTitle: "Affiliate & IB Attribution Commission Breakdown",
    defaultFormat: "CSV",
    defaultRows: 6400,
    defaultPii: "masked",
    defaultJustification: "Monthly affiliate payout calculation & audit",
    defaultFileName: "ib-commission-export.csv",
  },
  warehouse_sync: {
    label: "Ad-Hoc Warehouse Cohort Sync",
    direction: "cohort_sync",
    defaultTitle: "Ad-Hoc Warehouse Canonical-28 Cohort Sync",
    defaultFormat: "JSONL",
    defaultRows: 12000,
    defaultPii: "masked",
    defaultJustification: "Manual BI warehouse snapshot push",
    defaultFileName: "warehouse-cohort-sync.jsonl",
  },
};

function statusTone(
  status: DataJobRecord["status"],
): "success" | "warning" | "danger" | "info" | "muted" {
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
  const { runtime, tenant, user, navigate } = usePlatform();
  const caps = React.useMemo(
    () => getTradingRoleCapabilities(runtime.user),
    [runtime.user],
  );
  const canExport = caps.canExportTraders || caps.canExportAccounts;
  const canWrite = caps.canWriteAccounts;
  const tid = runtime.tenant?.id ?? tenant?.id ?? "tenant-alpha";
  const tenantName = runtime.tenant?.name ?? tenant?.name ?? "Current Prop Firm";
  const actor = user?.name ?? "Prop firm admin";

  const { jobs, mappingPresets, cohortSyncs } = useDataJobsStore();
  const opsVersion = useDataJobsOpsVersion();
  const opsState = React.useMemo(() => getDataJobsOpsState(), [opsVersion]);
  const policy = opsState.policy;

  const [filterDir, setFilterDir] = React.useState<"all" | DataJobRecord["direction"]>("all");
  const [filterStatus, setFilterStatus] = React.useState<DataJobStatusFilter>("all");
  const [filterPii, setFilterPii] = React.useState<DataJobPiiFilter>("all");
  const [sortKey, setSortKey] = React.useState<DataJobSortKey>("newest");
  const [search, setSearch] = React.useState("");
  const [nowMs, setNowMs] = React.useState<number>(() => Date.now());

  // Modals / Drawers
  const [inspectJobId, setInspectJobId] = React.useState<string | null>(null);
  const [downloadTarget, setDownloadTarget] = React.useState<EnrichedDataJob | null>(null);
  const [dlJustification, setDlJustification] = React.useState("");
  const [dlAttested, setDlAttested] = React.useState(false);

  const [rollbackTarget, setRollbackTarget] = React.useState<EnrichedDataJob | null>(null);
  const [rollbackReason, setRollbackReason] = React.useState("");
  const [rollbackPhrase, setRollbackPhrase] = React.useState("");

  const [newJobOpen, setNewJobOpen] = React.useState(false);
  const [newJobForm, setNewJobForm] = React.useState<NewJobFormInput>({
    templateKey: "funded_risk",
    title: JOB_TEMPLATES.funded_risk.defaultTitle,
    format: JOB_TEMPLATES.funded_risk.defaultFormat,
    estimatedRows: JOB_TEMPLATES.funded_risk.defaultRows,
    piiMode: JOB_TEMPLATES.funded_risk.defaultPii,
    justification: JOB_TEMPLATES.funded_risk.defaultJustification,
    passwordProtected: true,
    destinationTarget: "",
  });

  // Policy draft
  const [policyDraft, setPolicyDraft] = React.useState<DataJobsPolicyConfig>(policy);
  React.useEffect(() => {
    setPolicyDraft(policy);
  }, [policy]);

  React.useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  const tenantJobs = React.useMemo(
    () => jobs.filter((j) => j.tenantId === tid || j.tenantId === "tenant-alpha"),
    [jobs, tid],
  );
  const tenantSyncs = React.useMemo(
    () => cohortSyncs.filter((s) => s.tenantId === tid || s.tenantId === "tenant-alpha"),
    [cohortSyncs, tid],
  );

  const enrichedJobs = React.useMemo(
    () => buildEnrichedDataJobs(tenantJobs, opsState.metaById, policy, nowMs),
    [tenantJobs, opsState.metaById, policy, nowMs],
  );
  const metrics = React.useMemo(
    () => computeDataJobsMetrics(enrichedJobs, tenantSyncs),
    [enrichedJobs, tenantSyncs],
  );
  const visibleJobs = React.useMemo(
    () =>
      filterAndSortDataJobs(enrichedJobs, {
        direction: filterDir,
        status: filterStatus,
        pii: filterPii,
        query: search,
        sort: sortKey,
      }),
    [enrichedJobs, filterDir, filterStatus, filterPii, search, sortKey],
  );

  const inspectJob = React.useMemo(
    () => enrichedJobs.find((j) => j.id === inspectJobId) ?? null,
    [enrichedJobs, inspectJobId],
  );

  const copyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast({ title: `${label} copied` });
    } catch {
      toast({ title: label, description: value });
    }
  };

  const executeDownload = (job: EnrichedDataJob, justificationText: string) => {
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
              watermark: job.watermarkTag ?? actor,
              justification: justificationText,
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
            { key: "justification", header: "justification", value: (r) => r.justification },
          ],
        );
    triggerBrowserDownload(job.fileName, content, job.inlineMime ?? "text/csv;charset=utf-8;");
    recordArtifactDownload(job.id, {
      actor,
      token: job.signedUrlToken,
      justification: justificationText || job.justification || "Standard masked export download",
      piiMode: job.piiMode,
    });
    recordAudit({
      action: "Downloaded signed data job artifact",
      entity: "data-job",
      entityId: job.id,
      module: "trading",
      severity: job.piiMode === "unmasked" ? "critical" : "warning",
      summary: `Downloaded ${job.fileName} via token ${job.signedUrlToken} by ${actor} (SHA-256 ${job.sha256.slice(0, 12)}…)`,
    });
    toast({
      title: "Signed artifact downloaded",
      description: `${job.fileName} logged to chain of custody (SHA-256 ${job.sha256.slice(0, 12)}…).`,
    });
  };

  const handleRequestDownload = (job: EnrichedDataJob) => {
    if (!canExport) return;
    if (!job.canDownload) {
      toast({
        title: job.downloadBlockReason ?? "Download blocked",
        description: "Refresh the signed link to issue a new time-limited token.",
        variant: "destructive",
      });
      return;
    }
    if (job.piiMode === "unmasked" && policy.requireUnmaskedJustification) {
      setDlJustification("");
      setDlAttested(false);
      setDownloadTarget(job);
      return;
    }
    executeDownload(job, job.justification ?? "Standard masked download");
  };

  const handleAdvanceJob = (job: EnrichedDataJob, completeImmediately = false) => {
    if (!canWrite) return;
    const nextPct = completeImmediately ? 100 : Math.min(100, job.progressPct + 35);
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
        description: `${job.fileName} is ready with a ${policy.signedUrlTtlMinutes}-minute signed URL.`,
      });
    }
  };

  const handleRefreshToken = (job: EnrichedDataJob) => {
    if (!canWrite) return;
    refreshSignedDownloadUrl(job.id, policy.signedUrlTtlMinutes);
    recordAudit({
      action: "Refreshed signed artifact download URL",
      entity: "data-job",
      entityId: job.id,
      module: "trading",
      severity: "info",
      summary: `Issued fresh ${policy.signedUrlTtlMinutes}-minute signed link for ${job.fileName}`,
    });
    toast({
      title: "Signed download URL refreshed",
      description: `New ${policy.signedUrlTtlMinutes}-minute token issued (max ${policy.maxDownloadsPerToken} downloads).`,
    });
  };

  const handleRevokeLink = (job: EnrichedDataJob) => {
    if (!canWrite) return;
    revokeSignedToken(job.id, job.signedUrlToken, actor, "Operator kill-switch revocation");
    toast({
      title: "Signed link revoked",
      description: `Token ${job.signedUrlToken} can no longer be downloaded.`,
    });
  };

  const handleBulkPauseActive = () => {
    if (!canWrite) return;
    const targets = enrichedJobs.filter(
      (j) => j.status === "queued" || j.status === "processing",
    );
    for (const j of targets) {
      updateDataJob(j.id, (cur) => ({ ...cur, status: "paused" }));
    }
    recordAudit({
      action: "Bulk paused active data jobs",
      entity: "data-job",
      entityId: "bulk",
      module: "trading",
      severity: "warning",
      summary: `Paused ${targets.length} active background job(s) by ${actor}`,
    });
    toast({ title: `Paused ${targets.length} active job(s)` });
  };

  const handleBulkCompleteActive = () => {
    if (!canWrite) return;
    const targets = enrichedJobs.filter(
      (j) => j.status === "queued" || j.status === "processing",
    );
    for (const j of targets) {
      handleAdvanceJob(j, true);
    }
    toast({ title: `Completed ${targets.length} queued job(s)` });
  };

  const handleBulkRevokeActiveLinks = () => {
    if (!canWrite) return;
    const targets = enrichedJobs.filter(
      (j) => (j.status === "ready" || j.status === "completed") && !j.isRevoked && !j.isExpired,
    );
    for (const j of targets) {
      revokeSignedToken(j.id, j.signedUrlToken, actor, "Bulk emergency link revocation");
    }
    toast({
      title: `Revoked ${targets.length} active download link(s)`,
      description: "Issue fresh tokens individually once review completes.",
    });
  };

  const handlePurgeTerminalExpired = () => {
    if (!canWrite) return;
    const removed = purgeExpiredJobs(nowMs);
    if (removed > 0) {
      recordAudit({
        action: "Purged expired terminal data jobs",
        entity: "data-job",
        entityId: "purge",
        module: "trading",
        severity: "info",
        summary: `Purged ${removed} expired failed/cancelled/rolled-back artifact(s) by ${actor}`,
      });
    }
    toast({
      title: removed > 0 ? `Purged ${removed} expired job(s)` : "No expired terminal jobs to purge",
    });
  };

  const handleExportLedgerCsv = () => {
    if (!canExport) return;
    exportToCsv("data-jobs-audit-ledger", buildDataJobsLedgerCsvRows(visibleJobs));
    recordAudit({
      action: "Exported data jobs audit ledger CSV",
      entity: "data-job",
      entityId: "ledger",
      module: "trading",
      severity: "info",
      summary: `Exported ${visibleJobs.length} job metadata row(s) for SOC-2/GDPR compliance`,
    });
    toast({ title: "Audit ledger CSV downloaded" });
  };

  const handleRunSyncNow = async (schedule: CohortSyncSchedule) => {
    if (!canWrite) return;
    const sha256 = await computeSha256Hex(`${schedule.id}:${Date.now()}`);
    const enqueued = enqueueDataJob({
      tenantId: tid,
      direction: "cohort_sync",
      title: `${schedule.name} (Manual Trigger)`,
      format: schedule.format,
      totalRows: schedule.lastRowCount,
      actor,
      piiMode: schedule.piiPolicy === "unmasked_encrypted" ? "unmasked" : "masked",
      justification: `Manual run of scheduled cohort sync ${schedule.id}`,
      passwordProtected: schedule.piiPolicy === "unmasked_encrypted",
      watermarkTag: `${schedule.segmentKey} · ${actor}`,
      sha256,
      destinationTarget: schedule.destinationUri,
      fileName: `${schedule.segmentKey}-${new Date().toISOString().slice(0, 10)}.${schedule.format.toLowerCase()}`,
      immediateReady: false,
    });
    upsertCohortSync({
      ...schedule,
      lastRunAt: "Just now",
      lastRunStatus: "Delivered 200 OK",
      lastSha256: sha256,
      retryCount: 0,
    });
    recordAudit({
      action: "Triggered cohort warehouse sync",
      entity: "cohort-sync",
      entityId: schedule.id,
      module: "trading",
      severity: "info",
      summary: `Queued job ${enqueued.id} → ${schedule.destinationUri} (${schedule.lastRowCount.toLocaleString()} rows)`,
    });
    toast({
      title: "Cohort sync queued",
      description: `${schedule.name} added to the background queue.`,
    });
  };

  const handleTemplateChange = (key: NewJobTemplateKey) => {
    const meta = JOB_TEMPLATES[key];
    setNewJobForm({
      templateKey: key,
      title: meta.defaultTitle,
      format: meta.defaultFormat,
      estimatedRows: meta.defaultRows,
      piiMode: meta.defaultPii,
      justification: meta.defaultJustification,
      passwordProtected: meta.defaultPii === "unmasked" ? policy.autoEncryptUnmaskedExports : false,
      destinationTarget:
        key === "warehouse_sync" ? "s3://alpha-capital-bi-vault/adhoc/" : "",
    });
  };

  const handleCreateNewJob = async () => {
    if (!canExport) return;
    const error = validateNewJobInput(newJobForm, policy);
    if (error) {
      toast({ title: "Invalid job configuration", description: error, variant: "destructive" });
      return;
    }
    const meta = JOB_TEMPLATES[newJobForm.templateKey];
    const sha256 = await computeSha256Hex(`${newJobForm.title}:${Date.now()}:${newJobForm.estimatedRows}`);
    const ext =
      newJobForm.format === "DSAR_ZIP" || newJobForm.format === "ZIP"
        ? "zip"
        : newJobForm.format === "PARQUET_SYNC"
        ? "parquet"
        : newJobForm.format.toLowerCase();
    const fileName = `${newJobForm.templateKey}-${Date.now().toString(36)}.${ext}`;
    const created = enqueueDataJob({
      tenantId: tid,
      direction: meta.direction,
      title: newJobForm.title.trim(),
      format: newJobForm.format,
      totalRows: Math.round(newJobForm.estimatedRows),
      actor,
      piiMode: newJobForm.piiMode,
      justification: newJobForm.justification.trim(),
      passwordProtected:
        newJobForm.passwordProtected ||
        (newJobForm.piiMode === "unmasked" && policy.autoEncryptUnmaskedExports),
      watermarkTag: `${actor} · ${new Date().toISOString().slice(0, 16)}Z`,
      sha256,
      destinationTarget: newJobForm.destinationTarget.trim() || undefined,
      fileName,
      immediateReady: false,
    });
    recordAudit({
      action: "Created background data job",
      entity: "data-job",
      entityId: created.id,
      module: "trading",
      severity: newJobForm.piiMode === "unmasked" ? "warning" : "info",
      summary: `Enqueued ${created.title} (${created.totalRows.toLocaleString()} rows, PII=${created.piiMode})`,
    });
    setNewJobOpen(false);
    toast({
      title: "Data job enqueued",
      description: `${created.title} is now queued in the background worker.`,
    });
  };

  const handleSavePolicy = () => {
    if (!canWrite) return;
    const err = validateDataJobsPolicy(policyDraft);
    if (err) {
      toast({ title: "Invalid DLP policy", description: err, variant: "destructive" });
      return;
    }
    updateDataJobsPolicy(policyDraft, actor);
    toast({
      title: "DLP & retention policy saved",
      description: `Signed URL TTL ${policyDraft.signedUrlTtlMinutes}m · Max ${policyDraft.maxDownloadsPerToken} downloads/token.`,
    });
  };

  const rollbackCheck = React.useMemo(
    () =>
      rollbackTarget
        ? validateRollbackConfirmation({
            jobId: rollbackTarget.id,
            typedPhrase: rollbackPhrase,
            reason: rollbackReason,
          })
        : { expectedPhrase: "", valid: false, error: null },
    [rollbackTarget, rollbackPhrase, rollbackReason],
  );

  return (
    <Page>
      <PageHeader
        title="Data Jobs & Download Center"
        description="Background queue for high-volume imports (up to 500,000 rows), async cohort exports, GDPR Art. 20 DSAR packs, expiring signed URLs with DLP custody logging, warehouse syncs, and 30-day rollback snapshots."
        icon={FileDown}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canExport && (
              <Button size="sm" onClick={() => setNewJobOpen(true)}>
                <Plus className="me-1.5 h-4 w-4" /> New Data Job
              </Button>
            )}
            {canExport && (
              <Button size="sm" variant="outline" onClick={handleExportLedgerCsv}>
                <Download className="me-1.5 h-4 w-4" /> Export Audit CSV
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => navigate("tenant-migration-center")}>
              <Upload className="me-1.5 h-4 w-4" /> New Import Batch
            </Button>
            <Button size="sm" variant="outline" onClick={() => navigate("scheduled-exports")}>
              <Clock className="me-1.5 h-4 w-4" /> Scheduled Syncs
            </Button>
            <Button size="sm" variant="outline" onClick={() => navigate("trading-traders")}>
              <Download className="me-1.5 h-4 w-4" /> Export Builder
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-5">
        {!canWrite && (
          <div className="flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-50/70 p-3.5 text-sm dark:bg-amber-950/20">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            <div className="space-y-0.5">
              <p className="font-semibold text-amber-900 dark:text-amber-200">
                Restricted queue mutation access
              </p>
              <p className="text-xs text-muted-foreground">
                Your role lacks <code className="font-mono">account.write</code> permission. Queue mutations, token revocations, rollbacks, and DLP policy edits are disabled.
              </p>
            </div>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <MetricCard
            label="Total Data Jobs"
            value={String(metrics.totalJobs)}
            deltaLabel={`${metrics.totalProcessedRows.toLocaleString()} rows processed`}
          />
          <MetricCard
            label="Queued / Processing"
            value={String(metrics.activeJobs)}
            tone={metrics.activeJobs > 0 ? "info" : "default"}
            deltaLabel="Active async workers"
          />
          <MetricCard
            label="Ready Artifacts"
            value={String(metrics.readyJobs)}
            tone="positive"
            deltaLabel={`${metrics.totalDownloadsLogged} downloads logged`}
          />
          <MetricCard
            label="Unmasked PII Jobs"
            value={String(metrics.unmaskedJobs)}
            tone={metrics.unmaskedJobs > 0 ? "warning" : "default"}
            deltaLabel={`${metrics.expiredOrRevokedReadyJobs} expired/revoked`}
          />
          <MetricCard
            label="Failed / Degraded"
            value={String(metrics.failedOrPausedJobs + metrics.unhealthySyncs)}
            tone={
              metrics.failedOrPausedJobs + metrics.unhealthySyncs > 0
                ? "negative"
                : "default"
            }
            deltaLabel={`${metrics.unhealthySyncs} unhealthy sync(s)`}
          />
        </div>

        <Tabs defaultValue="queue" className="space-y-4">
          <TabsList>
            <TabsTrigger value="queue">Job Queue &amp; Artifacts ({enrichedJobs.length})</TabsTrigger>
            <TabsTrigger value="syncs">
              Warehouse Syncs &amp; Presets ({tenantSyncs.length} / {mappingPresets.length})
            </TabsTrigger>
            <TabsTrigger value="policy">DLP &amp; Retention Policy</TabsTrigger>
          </TabsList>

          {/* TAB 1: JOB QUEUE & ARTIFACTS */}
          <TabsContent value="queue" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ["all", "All Jobs"],
                    ["export", "Exports"],
                    ["import", "Imports"],
                    ["dsar", "GDPR DSAR"],
                    ["cohort_sync", "Cohort Syncs"],
                  ] as const
                ).map(([id, label]) => (
                  <Button
                    key={id}
                    size="sm"
                    variant={filterDir === id ? "default" : "outline"}
                    className="h-8 text-xs"
                    onClick={() => setFilterDir(id)}
                  >
                    {label}
                  </Button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  value={filterStatus}
                  onValueChange={(v) => setFilterStatus(v as DataJobStatusFilter)}
                >
                  <SelectTrigger className="h-8 w-[160px] text-xs">
                    <SelectValue placeholder="Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Statuses</SelectItem>
                    <SelectItem value="active">Queued / Processing</SelectItem>
                    <SelectItem value="ready">Ready / Completed</SelectItem>
                    <SelectItem value="paused">Paused</SelectItem>
                    <SelectItem value="failed">Failed / Cancelled</SelectItem>
                    <SelectItem value="rolled_back">Rolled Back</SelectItem>
                    <SelectItem value="expired_or_revoked">Expired / Revoked</SelectItem>
                  </SelectContent>
                </Select>
                <Select
                  value={filterPii}
                  onValueChange={(v) => setFilterPii(v as DataJobPiiFilter)}
                >
                  <SelectTrigger className="h-8 w-[130px] text-xs">
                    <SelectValue placeholder="PII" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All PII</SelectItem>
                    <SelectItem value="unmasked">Unmasked Only</SelectItem>
                    <SelectItem value="masked">Masked Only</SelectItem>
                  </SelectContent>
                </Select>
                <Select
                  value={sortKey}
                  onValueChange={(v) => setSortKey(v as DataJobSortKey)}
                >
                  <SelectTrigger className="h-8 w-[140px] text-xs">
                    <SelectValue placeholder="Sort" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="newest">Newest First</SelectItem>
                    <SelectItem value="largest">Largest Rows</SelectItem>
                    <SelectItem value="expiring_soon">Expiring Soonest</SelectItem>
                  </SelectContent>
                </Select>
                <div className="relative w-52">
                  <Search className="pointer-events-none absolute start-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search title, file, actor…"
                    className="h-8 ps-8 text-xs"
                  />
                </div>
              </div>
            </div>

            {canWrite && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/20 px-3 py-2">
                <span className="text-xs text-muted-foreground">
                  Operator queue &amp; security controls:
                </span>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    disabled={metrics.activeJobs === 0}
                    onClick={handleBulkPauseActive}
                  >
                    <Pause className="me-1 h-3 w-3" /> Pause All Active
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    disabled={metrics.activeJobs === 0}
                    onClick={handleBulkCompleteActive}
                  >
                    <FastForward className="me-1 h-3 w-3" /> Complete All Queued
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    onClick={handleBulkRevokeActiveLinks}
                  >
                    <Ban className="me-1 h-3 w-3" /> Revoke Active Links
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 text-xs"
                    onClick={handlePurgeTerminalExpired}
                  >
                    <Trash2 className="me-1 h-3 w-3" /> Purge Expired
                  </Button>
                </div>
              </div>
            )}

            <div className="space-y-3">
              {visibleJobs.length === 0 ? (
                <Card>
                  <CardContent className="py-10 text-center text-sm text-muted-foreground">
                    No jobs match the current filters. Launch a new job or adjust your filters.
                  </CardContent>
                </Card>
              ) : (
                visibleJobs.map((job) => (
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
                              <Badge variant="outline" className="gap-1 text-[10px]">
                                <Lock className="h-3 w-3" /> Encrypted ZIP
                              </Badge>
                            )}
                            {(job.status === "ready" || job.status === "completed") && (
                              <Badge
                                variant={
                                  job.isRevoked || job.isExpired || job.remainingDownloads === 0
                                    ? "destructive"
                                    : "outline"
                                }
                                className="font-mono text-[10px]"
                              >
                                {job.isRevoked
                                  ? "Revoked"
                                  : job.isExpired
                                  ? "Expired"
                                  : `${job.downloadCount}/${policy.maxDownloadsPerToken} DL`}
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

                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setInspectJobId(job.id)}
                          >
                            <Eye className="me-1.5 h-3.5 w-3.5" /> Inspect
                          </Button>

                          {(job.status === "queued" || job.status === "processing") && (
                            <>
                              <Button
                                size="sm"
                                disabled={!canWrite}
                                onClick={() => handleAdvanceJob(job)}
                              >
                                <Play className="me-1.5 h-3.5 w-3.5" /> Chunk
                              </Button>
                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={!canWrite}
                                onClick={() => handleAdvanceJob(job, true)}
                              >
                                <FastForward className="me-1.5 h-3.5 w-3.5" /> Complete
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={!canWrite}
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
                                disabled={!canWrite}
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
                              disabled={!canWrite}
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
                              disabled={!canWrite}
                              onClick={() => {
                                recordJobRetry(job.id, actor);
                                updateDataJob(job.id, (c) => ({
                                  ...c,
                                  status: "queued",
                                  progressPct: 10,
                                }));
                                toast({
                                  title: "Job re-queued",
                                  description: `Retry #${job.retryAttempts + 1} started for ${job.title}.`,
                                });
                              }}
                            >
                              <RefreshCw className="me-1.5 h-3.5 w-3.5" /> Retry
                            </Button>
                          )}

                          {(job.status === "ready" || job.status === "completed") && (
                            <>
                              {job.canDownload ? (
                                <>
                                  <Button
                                    size="sm"
                                    disabled={!canExport}
                                    onClick={() => handleRequestDownload(job)}
                                  >
                                    <Download className="me-1.5 h-3.5 w-3.5" />{" "}
                                    Signed DL ({job.minsLeft > 60 ? "Active" : `${job.minsLeft}m`})
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    disabled={!canWrite}
                                    onClick={() => handleRevokeLink(job)}
                                  >
                                    <Ban className="me-1.5 h-3.5 w-3.5" /> Revoke
                                  </Button>
                                </>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={!canWrite}
                                  onClick={() => handleRefreshToken(job)}
                                >
                                  <RefreshCw className="me-1.5 h-3.5 w-3.5" /> Refresh Link
                                </Button>
                              )}
                            </>
                          )}

                          {job.canRollback && (
                            <Button
                              size="sm"
                              variant="destructive"
                              disabled={!canWrite}
                              onClick={() => {
                                setRollbackReason("");
                                setRollbackPhrase("");
                                setRollbackTarget(job);
                              }}
                            >
                              <RotateCcw className="me-1.5 h-3.5 w-3.5" /> Rollback
                            </Button>
                          )}
                        </div>
                      </div>
                    </CardHeader>

                    <CardContent className="space-y-2.5 pt-0">
                      {job.failureReason && (
                        <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>
                            <strong>Failure diagnostics:</strong> {job.failureReason} (
                            {job.failedRowsCount.toLocaleString()} rows pending · {job.retryAttempts} retry attempt(s))
                          </span>
                        </div>
                      )}

                      <div className="flex items-center gap-3">
                        <Progress value={job.progressPct} className="h-2 flex-1" />
                        <span className="font-mono text-xs tabular-nums text-muted-foreground">
                          {job.processedRows.toLocaleString()} / {job.totalRows.toLocaleString()} rows ({job.progressPct}%)
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                        <div className="flex flex-wrap items-center gap-3">
                          <button
                            type="button"
                            onClick={() => void copyText(job.sha256, "SHA-256 checksum")}
                            className="inline-flex cursor-pointer items-center gap-1 font-mono hover:text-foreground"
                          >
                            <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
                            SHA-256: {job.sha256.slice(0, 18)}…
                            <Copy className="h-3 w-3" />
                          </button>
                          {job.watermarkTag && (
                            <span>
                              Watermark: <strong>{job.watermarkTag}</strong>
                            </span>
                          )}
                          {job.lastDownloadedBy && job.lastDownloadedAt && (
                            <span>
                              Last DL: {job.lastDownloadedBy} ({new Date(job.lastDownloadedAt).toLocaleDateString()})
                            </span>
                          )}
                        </div>
                        {job.rollbackAvailableUntil && job.status === "completed" && (
                          <span className="inline-flex items-center gap-1 text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            30-day rollback until {new Date(job.rollbackAvailableUntil).toLocaleDateString()}
                          </span>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                ))
              )}
            </div>
          </TabsContent>

          {/* TAB 2: WAREHOUSE SYNCS & MAPPING PRESETS */}
          <TabsContent value="syncs" className="space-y-5">
            <Card>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">Scheduled Warehouse Cohort Syncs</CardTitle>
                  <CardDescription>
                    Monitor S3, Snowflake, BigQuery, and SFTP destinations and trigger immediate runs directly into the job queue.
                  </CardDescription>
                </div>
                <Button size="sm" variant="outline" onClick={() => navigate("scheduled-exports")}>
                  <Database className="me-1.5 h-3.5 w-3.5" /> Open Full Sync Studio
                </Button>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {tenantSyncs.map((sync) => (
                  <div
                    key={sync.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3.5 text-sm"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{sync.name}</span>
                        <Badge variant="outline" className="font-mono text-[10px] uppercase">
                          {sync.destinationType.replace("_", " ")}
                        </Badge>
                        <StatusBadge
                          tone={
                            sync.lastRunStatus === "Delivered 200 OK"
                              ? "success"
                              : sync.lastRunStatus === "Pending"
                              ? "info"
                              : "warning"
                          }
                        >
                          {sync.lastRunStatus}
                        </StatusBadge>
                      </div>
                      <p className="font-mono text-xs text-muted-foreground">{sync.destinationUri}</p>
                      <p className="text-xs text-muted-foreground">
                        {sync.cadence} · {sync.lastRowCount.toLocaleString()} rows · PII: {sync.piiPolicy} · Retries: {sync.retryCount}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!canWrite}
                      onClick={() => void handleRunSyncNow(sync)}
                    >
                      <Play className="me-1.5 h-3.5 w-3.5" /> Run Sync Now
                    </Button>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Saved Column-Mapping Presets</CardTitle>
                <CardDescription>
                  Reusable CSV/XLSX import schemas shared with the Tenant Migration Center.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                {mappingPresets.map((preset) => (
                  <div
                    key={preset.id}
                    className="flex flex-col justify-between gap-3 rounded-lg border p-3.5 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm">{preset.name}</span>
                        <Badge variant={preset.builtIn ? "secondary" : "outline"} className="text-[10px]">
                          {preset.builtIn ? "Built-in" : "Custom"}
                        </Badge>
                      </div>
                      <p className="text-muted-foreground">{preset.provider}</p>
                      <p className="text-muted-foreground">{preset.description}</p>
                    </div>
                    <div className="flex items-center justify-between border-t pt-2">
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {Object.keys(preset.mapping).length} fields mapped
                      </span>
                      {!preset.builtIn && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-6 px-2 text-xs text-destructive"
                          disabled={!canWrite}
                          onClick={() => {
                            deleteMappingPreset(preset.id);
                            recordAudit({
                              action: "Deleted custom mapping preset",
                              entity: "mapping-preset",
                              entityId: preset.id,
                              module: "trading",
                              severity: "info",
                              summary: `Deleted preset "${preset.name}" by ${actor}`,
                            });
                            toast({ title: `Deleted preset "${preset.name}"` });
                          }}
                        >
                          <Trash2 className="me-1 h-3 w-3" /> Delete
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 3: DLP & RETENTION POLICY */}
          <TabsContent value="policy">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">DLP, Signed URL &amp; Artifact Retention Policy</CardTitle>
                <CardDescription>
                  Enforce SOC-2 and GDPR Art. 20 guardrails across all exported artifacts, signed download tokens, and rollback snapshots.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="pol-ttl" className="text-xs">
                      Signed URL TTL (5–60 min)
                    </Label>
                    <Input
                      id="pol-ttl"
                      type="number"
                      min={5}
                      max={60}
                      disabled={!canWrite}
                      value={policyDraft.signedUrlTtlMinutes}
                      onChange={(e) =>
                        setPolicyDraft((p) => ({
                          ...p,
                          signedUrlTtlMinutes: Number(e.target.value),
                        }))
                      }
                      className="font-mono"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="pol-max-dl" className="text-xs">
                      Max Downloads / Token (1–10)
                    </Label>
                    <Input
                      id="pol-max-dl"
                      type="number"
                      min={1}
                      max={10}
                      disabled={!canWrite}
                      value={policyDraft.maxDownloadsPerToken}
                      onChange={(e) =>
                        setPolicyDraft((p) => ({
                          ...p,
                          maxDownloadsPerToken: Number(e.target.value),
                        }))
                      }
                      className="font-mono"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="pol-art-ret" className="text-xs">
                      Artifact Retention (7–365 days)
                    </Label>
                    <Input
                      id="pol-art-ret"
                      type="number"
                      min={7}
                      max={365}
                      disabled={!canWrite}
                      value={policyDraft.artifactRetentionDays}
                      onChange={(e) =>
                        setPolicyDraft((p) => ({
                          ...p,
                          artifactRetentionDays: Number(e.target.value),
                        }))
                      }
                      className="font-mono"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="pol-rb-ret" className="text-xs">
                      Rollback Snapshot Retention (7–90 days)
                    </Label>
                    <Input
                      id="pol-rb-ret"
                      type="number"
                      min={7}
                      max={90}
                      disabled={!canWrite}
                      value={policyDraft.rollbackRetentionDays}
                      onChange={(e) =>
                        setPolicyDraft((p) => ({
                          ...p,
                          rollbackRetentionDays: Number(e.target.value),
                        }))
                      }
                      className="font-mono"
                    />
                  </div>
                </div>

                <div className="space-y-3 rounded-lg border bg-muted/20 p-4">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-medium">Require Justification for Unmasked PII Downloads</p>
                      <p className="text-xs text-muted-foreground">
                        Prompts operators for a ticket ref / business reason and DLP attestation before releasing unmasked files.
                      </p>
                    </div>
                    <Switch
                      disabled={!canWrite}
                      checked={policyDraft.requireUnmaskedJustification}
                      onCheckedChange={(checked) =>
                        setPolicyDraft((p) => ({ ...p, requireUnmaskedJustification: checked }))
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between gap-4 border-t pt-3">
                    <div>
                      <p className="text-sm font-medium">Auto-Encrypt Unmasked Exports (Password-Protected ZIP)</p>
                      <p className="text-xs text-muted-foreground">
                        Forces archive encryption whenever a new unmasked PII export or DSAR pack is enqueued.
                      </p>
                    </div>
                    <Switch
                      disabled={!canWrite}
                      checked={policyDraft.autoEncryptUnmaskedExports}
                      onCheckedChange={(checked) =>
                        setPolicyDraft((p) => ({ ...p, autoEncryptUnmaskedExports: checked }))
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between gap-4 border-t pt-3">
                    <div>
                      <p className="text-sm font-medium">Alert on Failed Warehouse Syncs</p>
                      <p className="text-xs text-muted-foreground">
                        Flags unhealthy S3/SFTP/Snowflake/BigQuery schedules in the KPI strip and audit stream.
                      </p>
                    </div>
                    <Switch
                      disabled={!canWrite}
                      checked={policyDraft.alertOnFailedSyncs}
                      onCheckedChange={(checked) =>
                        setPolicyDraft((p) => ({ ...p, alertOnFailedSyncs: checked }))
                      }
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <Button disabled={!canWrite} onClick={handleSavePolicy}>
                    <ShieldCheck className="me-1.5 h-4 w-4" /> Save DLP Policy
                  </Button>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </PageContent>

      {/* ARTIFACT INSPECTOR DIALOG */}
      <Dialog open={Boolean(inspectJob)} onOpenChange={(open) => !open && setInspectJobId(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              Artifact Inspector
              {inspectJob && (
                <Badge variant="outline" className="font-mono text-[10px]">
                  {inspectJob.id}
                </Badge>
              )}
            </DialogTitle>
            <DialogDescription>{inspectJob?.title}</DialogDescription>
          </DialogHeader>
          {inspectJob && (
            <div className="space-y-4 text-xs">
              <div className="grid gap-3 rounded-lg border bg-muted/20 p-3 sm:grid-cols-2">
                <div>
                  <p className="text-muted-foreground">File Name</p>
                  <p className="font-mono font-medium">{inspectJob.fileName}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Chunk Size / Retry Attempts</p>
                  <p className="font-mono font-medium">
                    {inspectJob.chunkSize} rows/chunk · {inspectJob.retryAttempts} retry(s)
                  </p>
                </div>
                <div className="sm:col-span-2">
                  <p className="text-muted-foreground">Full SHA-256 Checksum</p>
                  <div className="mt-0.5 flex items-center gap-2">
                    <code className="break-all font-mono text-[11px]">{inspectJob.sha256}</code>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 px-2"
                      onClick={() => void copyText(inspectJob.sha256, "SHA-256 checksum")}
                    >
                      <Copy className="h-3 w-3" />
                    </Button>
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <p className="text-muted-foreground">Signed Download Token</p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2">
                    <code className="font-mono text-[11px]">{inspectJob.signedUrlToken}</code>
                    <Badge
                      variant={
                        inspectJob.isRevoked || inspectJob.isExpired ? "destructive" : "secondary"
                      }
                      className="text-[10px]"
                    >
                      {inspectJob.isRevoked
                        ? "Revoked"
                        : inspectJob.isExpired
                        ? "Expired"
                        : `Active · ${inspectJob.remainingDownloads} DL left`}
                    </Badge>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 px-2"
                      onClick={() =>
                        void copyText(
                          `https://artifacts.pfaas.internal/dl/${inspectJob.signedUrlToken}`,
                          "Signed URL",
                        )
                      }
                    >
                      <Copy className="h-3 w-3" />
                    </Button>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <p className="font-semibold">Chain-of-Custody Download Log ({inspectJob.downloads.length})</p>
                {inspectJob.downloads.length === 0 ? (
                  <div className="rounded-lg border p-4 text-center text-muted-foreground">
                    No downloads recorded yet for this artifact.
                  </div>
                ) : (
                  <div className="max-h-48 overflow-y-auto rounded-lg border">
                    <table className="w-full text-start">
                      <thead className="bg-muted/50 text-[11px] text-muted-foreground">
                        <tr>
                          <th className="p-2">Timestamp</th>
                          <th className="p-2">Actor</th>
                          <th className="p-2">Token</th>
                          <th className="p-2">Justification</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {inspectJob.downloads.map((d) => (
                          <tr key={d.id}>
                            <td className="p-2 font-mono text-[11px]">
                              {new Date(d.at).toLocaleString()}
                            </td>
                            <td className="p-2">{d.actor}</td>
                            <td className="p-2 font-mono text-[11px]">{d.token}</td>
                            <td className="p-2 text-muted-foreground">{d.justification}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
          <DialogFooter className="flex flex-wrap justify-between gap-2 sm:justify-between">
            <div className="flex flex-wrap gap-2">
              {inspectJob && canExport && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const manifest = buildArtifactManifestJson(inspectJob, tenantName);
                    triggerBrowserDownload(
                      `${inspectJob.id}.sha256.json`,
                      JSON.stringify(manifest, null, 2),
                      "application/json;charset=utf-8;",
                    );
                    toast({ title: "Integrity manifest downloaded (.sha256.json)" });
                  }}
                >
                  <FileJson className="me-1.5 h-3.5 w-3.5" /> Manifest (.sha256.json)
                </Button>
              )}
              {inspectJob && canWrite && !inspectJob.isRevoked && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleRevokeLink(inspectJob)}
                >
                  <Ban className="me-1.5 h-3.5 w-3.5" /> Revoke Link
                </Button>
              )}
              {inspectJob && canWrite && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleRefreshToken(inspectJob)}
                >
                  <RefreshCw className="me-1.5 h-3.5 w-3.5" /> Refresh Link
                </Button>
              )}
            </div>
            <Button size="sm" onClick={() => setInspectJobId(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* UNMASKED PII DOWNLOAD ATTESTATION DIALOG */}
      <Dialog open={Boolean(downloadTarget)} onOpenChange={(o) => !o && setDownloadTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-amber-800 dark:text-amber-300">
              <ShieldAlert className="h-5 w-5" /> Unmasked PII Access Attestation
            </DialogTitle>
            <DialogDescription>
              This artifact contains unmasked trader PII. Access is logged immutably to the SOC-2 &amp; GDPR audit trail.
            </DialogDescription>
          </DialogHeader>
          {downloadTarget && (
            <div className="space-y-4 text-xs">
              <div className="rounded-lg border bg-muted/30 p-3">
                <p className="font-semibold">{downloadTarget.title}</p>
                <p className="mt-0.5 font-mono text-muted-foreground">
                  {downloadTarget.fileName} · {downloadTarget.totalRows.toLocaleString()} rows
                </p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="dl-justification">
                  Business Justification / Ticket Reference (min 10 chars) *
                </Label>
                <Textarea
                  id="dl-justification"
                  rows={3}
                  value={dlJustification}
                  onChange={(e) => setDlJustification(e.target.value)}
                  placeholder="e.g. DSAR-2026-0144 verified trader identity export per DPO review"
                />
              </div>
              <label className="flex items-start gap-2.5 text-xs">
                <Checkbox
                  checked={dlAttested}
                  onCheckedChange={(c) => setDlAttested(c === true)}
                />
                <span>
                  I attest this file will be handled strictly under firm DLP policy, stored encrypted, and not redistributed outside approved channels.
                </span>
              </label>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDownloadTarget(null)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                if (!downloadTarget) return;
                const err = validateUnmaskedDownloadRequest({
                  justification: dlJustification,
                  dlpAttested: dlAttested,
                  policy,
                });
                if (err) {
                  toast({ title: "Attestation required", description: err, variant: "destructive" });
                  return;
                }
                executeDownload(downloadTarget, dlJustification.trim());
                setDownloadTarget(null);
              }}
            >
              <Download className="me-1.5 h-4 w-4" /> Confirm &amp; Download
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* NEW DATA JOB LAUNCHER DIALOG */}
      <Dialog open={newJobOpen} onOpenChange={setNewJobOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Launch New Background Data Job</DialogTitle>
            <DialogDescription>
              Enqueue an async export, GDPR Art. 20 DSAR pack, or warehouse cohort sync with SHA-256 verification.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="space-y-1.5">
              <Label>Job Template</Label>
              <Select
                value={newJobForm.templateKey}
                onValueChange={(v) => handleTemplateChange(v as NewJobTemplateKey)}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(JOB_TEMPLATES).map(([k, meta]) => (
                    <SelectItem key={k} value={k}>
                      {meta.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="nj-title">Job Title</Label>
              <Input
                id="nj-title"
                value={newJobForm.title}
                onChange={(e) => setNewJobForm((f) => ({ ...f, title: e.target.value }))}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Format</Label>
                <Select
                  value={newJobForm.format}
                  onValueChange={(v) =>
                    setNewJobForm((f) => ({ ...f, format: v as DataJobRecord["format"] }))
                  }
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CSV">CSV</SelectItem>
                    <SelectItem value="XLSX">XLSX</SelectItem>
                    <SelectItem value="JSONL">JSONL</SelectItem>
                    <SelectItem value="ZIP">ZIP</SelectItem>
                    <SelectItem value="DSAR_ZIP">DSAR_ZIP</SelectItem>
                    <SelectItem value="PARQUET_SYNC">PARQUET_SYNC</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="nj-rows">Est. Rows</Label>
                <Input
                  id="nj-rows"
                  type="number"
                  min={1}
                  max={500000}
                  value={newJobForm.estimatedRows}
                  onChange={(e) =>
                    setNewJobForm((f) => ({
                      ...f,
                      estimatedRows: Number(e.target.value) || 0,
                    }))
                  }
                  className="font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <Label>PII Mode</Label>
                <Select
                  value={newJobForm.piiMode}
                  onValueChange={(v) =>
                    setNewJobForm((f) => ({
                      ...f,
                      piiMode: v as "masked" | "unmasked",
                      passwordProtected:
                        v === "unmasked" && policy.autoEncryptUnmaskedExports
                          ? true
                          : f.passwordProtected,
                    }))
                  }
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="masked">Masked</SelectItem>
                    <SelectItem value="unmasked">Unmasked</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            {newJobForm.templateKey === "warehouse_sync" && (
              <div className="space-y-1.5">
                <Label htmlFor="nj-dest">Destination URI *</Label>
                <Input
                  id="nj-dest"
                  value={newJobForm.destinationTarget}
                  onChange={(e) =>
                    setNewJobForm((f) => ({ ...f, destinationTarget: e.target.value }))
                  }
                  placeholder="s3://bucket/path/"
                  className="font-mono"
                />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="nj-reason">
                Business Justification {newJobForm.piiMode === "unmasked" ? "*" : "(optional)"}
              </Label>
              <Textarea
                id="nj-reason"
                rows={2}
                value={newJobForm.justification}
                onChange={(e) =>
                  setNewJobForm((f) => ({ ...f, justification: e.target.value }))
                }
              />
            </div>
            <label className="flex items-center gap-2">
              <Checkbox
                checked={newJobForm.passwordProtected}
                onCheckedChange={(c) =>
                  setNewJobForm((f) => ({ ...f, passwordProtected: c === true }))
                }
              />
              <span>Password-protect exported archive (recommended for unmasked PII)</span>
            </label>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewJobOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => void handleCreateNewJob()}>Enqueue Job</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* GUARDED ROLLBACK ALERT DIALOG */}
      <AlertDialog
        open={Boolean(rollbackTarget)}
        onOpenChange={(o) => {
          if (!o) {
            setRollbackTarget(null);
            setRollbackReason("");
            setRollbackPhrase("");
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Roll back import snapshot · {rollbackTarget?.title}?</AlertDialogTitle>
            <AlertDialogDescription>
              This reverts {rollbackTarget?.totalRows.toLocaleString()} imported records using the 30-day rollback snapshot and records a critical audit log entry.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <div className="space-y-1.5">
              <Label htmlFor="rb-reason">Rollback Reason (min 10 chars) *</Label>
              <Textarea
                id="rb-reason"
                rows={2}
                value={rollbackReason}
                onChange={(e) => setRollbackReason(e.target.value)}
                placeholder="e.g. Incorrect drawdown buffer column detected in wave 2 import"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rb-phrase">
                Type <code className="font-mono font-semibold">{rollbackCheck.expectedPhrase}</code> to confirm *
              </Label>
              <Input
                id="rb-phrase"
                value={rollbackPhrase}
                onChange={(e) => setRollbackPhrase(e.target.value)}
                placeholder={rollbackCheck.expectedPhrase}
                className="font-mono text-xs"
              />
            </div>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={!canWrite || !rollbackCheck.valid}
              className="bg-rose-600 text-white hover:bg-rose-700"
              onClick={() => {
                if (!rollbackTarget || !rollbackCheck.valid) return;
                updateDataJob(rollbackTarget.id, (cur) => ({ ...cur, status: "rolled_back" }));
                recordAudit({
                  action: "Rolled back async import snapshot",
                  entity: "data-job",
                  entityId: rollbackTarget.id,
                  module: "trading",
                  severity: "critical",
                  summary: `Rolled back ${rollbackTarget.title} (${rollbackTarget.totalRows.toLocaleString()} rows) — Reason: ${rollbackReason.trim()}`,
                });
                toast({
                  title: "Import batch rolled back",
                  description: `${rollbackTarget.title} reverted cleanly and logged globally.`,
                });
                setRollbackTarget(null);
                setRollbackReason("");
                setRollbackPhrase("");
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
