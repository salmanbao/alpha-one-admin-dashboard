"use client";

/**
 * Provisioning Queue & Live Saga Inspector (CON-03 ← docs/03 §3.5).
 *
 * - Without `?job=`: shows the full Tenant Provisioning Queue across all
 *   live, blocked, completed, and compensated sagas, plus orphaned/stale
 *   tenants (`isStaleProvisioning`) with one-click re-attach or draft cleanup.
 * - With `?job=<id>`: renders the live 9-step saga view with step status,
 *   blockers, idempotent per-step retry, and operator-driven compensation.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary, EmptyState } from "@/components/platform/guards";
import { usePlatform } from "@/lib/platform/platform-context";
import { useTenants, updateTenant } from "@/lib/platform/tenant-store";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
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
  useProvisioningStore,
  retryStep,
  compensateJob,
  isStaleProvisioning,
  reattachProvisioning,
  deleteProvisioningDraft,
  type ProvisioningJob,
  type SagaStep,
} from "@/lib/platform/provisioning-saga";
import { recordAudit } from "@/lib/platform/console-store";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  CircleDashed,
  GitBranch,
  Loader2,
  Play,
  Plus,
  RotateCcw,
  Server,
  Trash2,
  Undo2,
  Upload,
  XCircle,
} from "lucide-react";

const stateTone = (s: SagaStep["state"]) =>
  s === "completed"
    ? "success"
    : s === "failed"
      ? "danger"
      : s === "running"
        ? "warning"
        : s === "skipped"
          ? "muted"
          : s === "compensated"
            ? "info"
            : "muted";

const jobTone = (s: ProvisioningJob["state"]) =>
  s === "completed"
    ? "success"
    : s === "blocked"
      ? "danger"
      : s === "running"
        ? "warning"
        : "muted";

function StepIcon({ state }: { state: SagaStep["state"] }) {
  if (state === "completed")
    return <CheckCircle2 className="h-4 w-4 text-emerald-600" />;
  if (state === "failed")
    return <XCircle className="h-4 w-4 text-destructive" />;
  if (state === "running")
    return <Loader2 className="h-4 w-4 animate-spin text-amber-600" />;
  if (state === "skipped")
    return <CircleDashed className="h-4 w-4 text-muted-foreground/50" />;
  if (state === "compensated")
    return <Undo2 className="h-4 w-4 text-muted-foreground" />;
  return <CircleDashed className="h-4 w-4 text-muted-foreground" />;
}

export function ProvisioningSagaPage() {
  const {
    data: hydrated,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => true, { delayMs: 250 }), []);
  const { router, navigate, pushNotification, user } = usePlatform();
  const tenants = useTenants();
  const store = useProvisioningStore();
  const jobIdParam = router.params.job;
  const job = jobIdParam ? store.jobs.find((j) => j.id === jobIdParam) : undefined;
  const [stateFilter, setStateFilter] = useState<string>("all");
  const [deleteDraftTarget, setDeleteDraftTarget] = useState<{ id: string; name: string } | null>(null);
  const [confirmCompensateOpen, setConfirmCompensateOpen] = useState(false);

  /* ---- Apply tenant status transitions from the inspected job ---- */
  const applied = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!job) return;
    const key = `${job.id}:${job.state}`;
    if (applied.current.has(key)) return;
    const tenant = tenants.find((t) => t.id === job.tenantId);
    const done = job.steps.filter((s) => s.state === "completed").length;
    const runnable = job.steps.filter((s) => s.state !== "skipped").length;
    if (!tenant) return;
    applied.current.add(key);

    if (job.state === "completed" && tenant.status !== "onboarding") {
      updateTenant(tenant.id, { status: "onboarding" });
      recordAudit({
        actor: job.createdBy,
        action: "tenant.provisioned",
        target: tenant.id,
        tenantId: tenant.id,
        severity: "info",
        detail: `Provisioning saga ${job.id} completed — ${done}/${runnable} steps, status=onboarding`,
      });
      if (job.invitation) {
        recordAudit({
          actor: job.createdBy,
          action: "tenant.provisioning_invite_sent",
          target: tenant.id,
          tenantId: tenant.id,
          severity: "info",
          detail: `Welcome invite recorded for ${job.invitation.name} <${job.invitation.email}>`,
        });
      }
      pushNotification({
        title: `${tenant.name} provisioned`,
        message: "All 9 saga steps completed — onboarding checklist started.",
        severity: "success",
        module: "super-admin",
      });
      toast({
        title: "Provisioning complete",
        description: job.invitation
          ? `${tenant.name} is onboarding — welcome invite recorded for ${job.invitation.email}.`
          : `${tenant.name} is onboarding.`,
      });
    } else if (job.state === "blocked" && tenant.status !== "provisioning_failed") {
      updateTenant(tenant.id, { status: "provisioning_failed" });
      recordAudit({
        actor: "system",
        action: "tenant.provisioning_failed",
        target: tenant.id,
        tenantId: tenant.id,
        severity: "warning",
        detail: `Saga ${job.id} blocked at step ${job.blocker?.stepNum} — ${job.blocker?.message}`,
      });
      pushNotification({
        title: `Provisioning blocked: ${tenant.name}`,
        message: `Step ${job.blocker?.stepNum} failed — manual resume required from the console.`,
        severity: "warning",
        module: "super-admin",
      });
    } else if (job.state === "compensated" && tenant.status !== "rolled_back") {
      updateTenant(tenant.id, { status: "rolled_back" });
      recordAudit({
        actor: user.name,
        action: "tenant.provisioning_compensated",
        target: tenant.id,
        tenantId: tenant.id,
        severity: "warning",
        detail: `Saga ${job.id} compensated — completed steps rolled back in reverse order; tenant landed rolled_back`,
      });
    }
  }, [job, job?.state, tenants, pushNotification, user.name]);

  const staleTenants = useMemo(
    () =>
      tenants.filter((t) => {
        void store.jobs;
        return t.id !== "platform" && isStaleProvisioning(t);
      }),
    [tenants, store.jobs],
  );

  const filteredJobs = useMemo(() => {
    const rank: Record<ProvisioningJob["state"], number> = {
      blocked: 0,
      running: 1,
      completed: 2,
      compensated: 3,
    };
    return store.jobs
      .filter((j) => stateFilter === "all" || j.state === stateFilter)
      .slice()
      .sort((a, b) => rank[a.state] - rank[b.state]);
  }, [store.jobs, stateFilter]);

  /* ── Queue view (no valid ?job= active) ────────────────────────── */
  if (!job) {
    const blockedCount = store.jobs.filter((j) => j.state === "blocked").length;
    const runningCount = store.jobs.filter((j) => j.state === "running").length;
    const completedCount = store.jobs.filter((j) => j.state === "completed").length;

    const queueColumns: Column<ProvisioningJob>[] = [
      {
        key: "tenantName",
        header: "Tenant",
        sortValue: (j) => j.tenantName,
        cell: (j) => (
          <div className="min-w-[140px]">
            <p className="font-medium text-foreground">{j.tenantName}</p>
            <p className="text-[11px] font-mono text-muted-foreground">
              {j.slug} · {j.id.slice(0, 12)}
            </p>
          </div>
        ),
      },
      {
        key: "plan",
        header: "Plan",
        sortValue: (j) => j.plan,
        cell: (j) => <span className="text-xs capitalize">{j.plan}</span>,
      },
      {
        key: "state",
        header: "Saga State",
        sortValue: (j) => j.state,
        cell: (j) => (
          <StatusBadge tone={jobTone(j.state)}>
            {j.state}
          </StatusBadge>
        ),
      },
      {
        key: "progress",
        header: "Steps",
        sortValue: (j) => j.steps.filter((s) => s.state === "completed").length,
        cell: (j) => {
          const done = j.steps.filter((s) => s.state === "completed").length;
          const runnable = j.steps.filter((s) => s.state !== "skipped").length;
          const pct = runnable > 0 ? Math.round((done / runnable) * 100) : 0;
          return (
            <div className="w-36 space-y-1">
              <div className="flex justify-between text-[11px] tabular-nums text-muted-foreground">
                <span>
                  {done}/{runnable} steps
                </span>
                <span>{pct}%</span>
              </div>
              <Progress value={pct} className="h-1.5" />
            </div>
          );
        },
      },
      {
        key: "blocker",
        header: "Blocker / Current Step",
        sortValue: (j) => j.blocker?.stepNum ?? "",
        cell: (j) =>
          j.blocker ? (
            <span className="text-xs text-destructive">
              Step {j.blocker.stepNum}: {j.blocker.message}
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">
              {j.state === "completed"
                ? "Provisioned cleanly"
                : j.state === "compensated"
                  ? "Rolled back"
                  : "Executing"}
            </span>
          ),
      },
      {
        key: "actions",
        header: "",
        cell: (j) => {
          const failed = j.steps.find((s) => s.state === "failed");
          return (
            <div className="flex items-center justify-end gap-1 whitespace-nowrap">
              {j.state === "blocked" && failed ? (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 px-2 text-xs whitespace-nowrap"
                  onClick={(e) => {
                    e.stopPropagation();
                    retryStep(j.id, failed.num);
                    toast({
                      title: `Retrying step ${failed.num}`,
                      description: `Resumed provisioning saga for ${j.tenantName}.`,
                    });
                  }}
                >
                  <Play className="h-3 w-3 me-1" /> Retry
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2.5 text-xs whitespace-nowrap"
                onClick={(e) => {
                  e.stopPropagation();
                  navigate("provisioning-saga", { job: j.id });
                }}
              >
                Inspect saga <ArrowRight className="ms-1 h-3 w-3" />
              </Button>
            </div>
          );
        },
      },
    ];

    return (
      <Page>
        <PageHeader
          title="Tenant Provisioning Queue"
          description="Monitor live 9-step provisioning sagas, retry blocked DNS/bridge steps, and recover orphaned tenant drafts."
          icon={GitBranch}
          actions={
            <Button
              size="sm"
              className="whitespace-nowrap shrink-0"
              onClick={() => navigate("create-tenant")}
            >
              <Plus className="h-3.5 w-3.5 me-1" /> Provision tenant
            </Button>
          }
        />
        <PageContent>
          <PageAsyncBoundary
            loading={loading}
            error={error}
            onRetry={retry}
            hasData={hydrated !== undefined}
            loadingLabel="Loading provisioning queue…"
          >
            {jobIdParam ? (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2">
                <span>
                  Provisioning job <code className="font-mono">{jobIdParam}</code> was not found in this browser session. Showing the full provisioning queue.
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs"
                  onClick={() => navigate("provisioning-saga", {}, { replace: true })}
                >
                  Clear job param
                </Button>
              </div>
            ) : null}

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <MetricCard
                label="Provisioning Jobs"
                value={store.jobs.length}
                icon={GitBranch}
              />
              <MetricCard
                label="Blocked / Orphaned"
                value={blockedCount + staleTenants.length}
                icon={AlertTriangle}
                tone={blockedCount + staleTenants.length > 0 ? "negative" : "positive"}
                deltaLabel={`${staleTenants.length} stale tenant(s)`}
              />
              <MetricCard
                label="Running"
                value={runningCount}
                icon={Activity}
                tone={runningCount > 0 ? "warning" : "default"}
              />
              <MetricCard
                label="Completed"
                value={completedCount}
                icon={CheckCircle2}
                tone="positive"
              />
            </div>

            {staleTenants.length > 0 ? (
              <Card>
                <CardContent className="p-4 space-y-2">
                  <p className="text-sm font-medium text-foreground">
                    Stale provisioning recovery ({staleTenants.length})
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Tenants stuck in provisioning or failure states without an active saga in this session.
                  </p>
                  <div className="space-y-2 pt-1">
                    {staleTenants.map((t) => (
                      <div
                        key={t.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs"
                      >
                        <div>
                          <span className="font-medium text-foreground">{t.name}</span>
                          <span className="text-muted-foreground"> · status: {t.status}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs whitespace-nowrap"
                            onClick={() => {
                              const newJob = reattachProvisioning({
                                tenantId: t.id,
                                tenantName: t.name,
                                slug: t.slug,
                                plan: t.plan,
                                createdBy: user.name,
                              });
                              toast({
                                title: "Saga re-attached",
                                description: `Started recovery saga ${newJob.id} for ${t.name}.`,
                              });
                              navigate("provisioning-saga", { job: newJob.id });
                            }}
                          >
                            <Upload className="h-3 w-3 me-1" /> Re-attach saga
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 text-xs text-destructive hover:text-destructive whitespace-nowrap"
                            onClick={() => setDeleteDraftTarget({ id: t.id, name: t.name })}
                          >
                            <Trash2 className="h-3 w-3 me-1" /> Delete draft
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            ) : null}

            {store.jobs.length === 0 ? (
              <EmptyState
                title="No provisioning jobs in queue"
                description="All existing prop firms are active or onboarding. Launch the Create Tenant wizard to start a new 9-step provisioning saga."
                icon={GitBranch}
                action={
                  <Button size="sm" onClick={() => navigate("create-tenant")}>
                    <Plus className="h-3.5 w-3.5 me-1" /> Create Tenant
                  </Button>
                }
              />
            ) : (
              <DataTable
                columns={queueColumns}
                data={filteredJobs}
                rowKey={(j) => j.id}
                onRowClick={(j) => navigate("provisioning-saga", { job: j.id })}
                searchableText={(j) => `${j.tenantName} ${j.slug} ${j.id} ${j.state} ${j.plan}`}
                searchPlaceholder="Search provisioning jobs by tenant or job ID…"
                toolbar={
                  <Select value={stateFilter} onValueChange={setStateFilter}>
                    <SelectTrigger className="h-8 w-40 text-xs" aria-label="Filter jobs by state">
                      <SelectValue placeholder="All states" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All states</SelectItem>
                      <SelectItem value="blocked">Blocked</SelectItem>
                      <SelectItem value="running">Running</SelectItem>
                      <SelectItem value="completed">Completed</SelectItem>
                      <SelectItem value="compensated">Compensated</SelectItem>
                    </SelectContent>
                  </Select>
                }
                exportCsv={{
                  filename: "provisioning-queue",
                  headers: ["Job ID", "Tenant", "Slug", "Plan", "State", "Blocker"],
                  toRow: (j) => [
                    j.id,
                    j.tenantName,
                    j.slug,
                    j.plan,
                    j.state,
                    j.blocker ? `Step ${j.blocker.stepNum}: ${j.blocker.message}` : "",
                  ],
                }}
              />
            )}
          </PageAsyncBoundary>
        </PageContent>

        <AlertDialog
          open={deleteDraftTarget !== null}
          onOpenChange={(open) => !open && setDeleteDraftTarget(null)}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete provisioning draft?</AlertDialogTitle>
              <AlertDialogDescription>
                This permanently removes the stuck provisioning draft for{" "}
                <span className="font-semibold text-foreground">{deleteDraftTarget?.name}</span> and writes an audit entry.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={() => {
                  if (!deleteDraftTarget) return;
                  deleteProvisioningDraft(deleteDraftTarget.id, user.name);
                  toast({
                    title: "Draft removed",
                    description: `Removed stuck provisioning draft for ${deleteDraftTarget.name}.`,
                  });
                  setDeleteDraftTarget(null);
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

  /* ── Single-job live saga inspector ────────────────────────────── */
  const tenant = tenants.find((t) => t.id === job.tenantId);
  const done = job.steps.filter((s) => s.state === "completed").length;
  const runnable = job.steps.filter((s) => s.state !== "skipped").length;
  const pct = Math.round(
    (job.steps.filter((s) => s.state === "completed" || s.state === "compensated").length /
      runnable) *
      100,
  );
  const failedStep = job.steps.find((s) => s.state === "failed");

  const onRetry = () => {
    if (!failedStep) return;
    const ok = retryStep(job.id, failedStep.num);
    if (ok) {
      recordAudit({
        actor: user.name,
        action: "console.operator_action",
        target: `provisioning.step_${failedStep.num}`,
        tenantId: job.tenantId,
        severity: "warning",
        detail: `Retried failed saga step ${failedStep.num} on ${job.id} (idempotent resume)`,
      });
      toast({
        title: `Retrying step ${failedStep.num}`,
        description: `${job.tenantName} — job context preserved, resuming from the failed step.`,
      });
    }
  };

  const onCompensate = () => {
    compensateJob(job.id);
    toast({
      title: "Compensation started",
      description: `${job.tenantName} — completed steps rolled back in reverse order (audited).`,
      variant: "destructive",
    });
  };

  return (
    <Page>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="ghost"
          size="sm"
          className="w-fit"
          onClick={() => navigate("provisioning-saga", {}, { replace: true })}
        >
          <ArrowLeft className="me-1 h-4 w-4" /> All provisioning jobs
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="w-fit"
          onClick={() => navigate("create-tenant")}
        >
          Create wizard
        </Button>
      </div>

      <PageHeader
        title={`Provisioning: ${job.tenantName}`}
        description={`Job ${job.id} · plan ${job.plan} · slug ${job.slug}. Live saga view — step state, blockers, per-step retry, operator-driven compensation.`}
        icon={GitBranch}
        actions={
          <>
            <StatusBadge tone={jobTone(job.state)}>
              {job.state}
            </StatusBadge>
            {tenant ? (
              <Button size="sm" variant="outline" onClick={() => navigate("tenant-detail", { id: tenant.id })}>
                Tenant detail <ArrowRight className="ms-1 h-3.5 w-3.5" />
              </Button>
            ) : null}
          </>
        }
      />
      <PageContent>
        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading saga…"
        >
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard label="Steps complete" value={`${done}/${runnable}`} icon={CheckCircle2} tone={job.state === "blocked" ? "warning" : "positive"} />
          <MetricCard label="Progress" value={`${pct}%`} icon={Activity} />
          <MetricCard label="Job id" value={job.id.slice(0, 12)} icon={GitBranch} />
          <MetricCard
            label="Blocked" value={job.blocker ? 1 : 0} icon={AlertTriangle}
            tone={job.blocker ? "negative" : "positive"}
          />
        </div>

        <Progress value={pct} className="h-2" />

        {job.state === "blocked" && failedStep ? (
          <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-4">
            <p className="flex items-center gap-2 text-sm font-semibold text-destructive">
              <AlertTriangle className="h-4 w-4" />
              Blocked at step {failedStep.num} — manual resume required
            </p>
            <p className="mt-1 text-sm">{failedStep.error}</p>
            <div className="mt-2 grid gap-2 text-xs text-muted-foreground sm:grid-cols-3">
              <span>Compensate: <span className="text-foreground">{failedStep.compensate}</span></span>
              <span>Spec fail-mode: <span className="text-foreground">{failedStep.failMode}</span></span>
              <span>Attempts: <span className="text-foreground">{failedStep.attempts}</span></span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" onClick={onRetry}>
                <Play className="me-1 h-3.5 w-3.5" /> Retry step {failedStep.num}
              </Button>
              <Button size="sm" variant="outline" className="text-destructive" onClick={() => setConfirmCompensateOpen(true)}>
                <Undo2 className="me-1 h-3.5 w-3.5" /> Compensate completed steps
              </Button>
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground">
              Retries are idempotent and the job context (`provisioning_jobs`) is preserved —
              the saga resumes from this exact step, not from the start.
            </p>
          </div>
        ) : null}

        {job.state === "completed" ? (
          <div className="rounded-lg border border-emerald-600/40 bg-emerald-50/50 p-4 dark:bg-emerald-950/20">
            <p className="flex items-center gap-2 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-4 w-4" /> Provisioning complete — tenant is onboarding
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              All {runnable} runnable steps completed (skipped sub-steps excluded).
              {job.invitation
                ? ` Welcome invite recorded for ${job.invitation.email}.`
                : " Owner invite step completed."}{" "}
              The ADM-39 onboarding checklist starts on the tenant side.
              Recorded as `tenant.provisioned` in the audit trail.
            </p>
          </div>
        ) : null}

        {job.state === "compensated" ? (
          <div className="rounded-lg border bg-muted/40 p-4">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <Undo2 className="h-4 w-4" /> Job compensated
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Completed steps were rolled back in reverse order. The tenant landed in{" "}
              <code>rolled_back</code> — restart provisioning or delete the draft when ready.
            </p>
          </div>
        ) : null}

        <Card>
          <CardContent className="space-y-1 p-4">
            {job.steps.map((step) => (
              <div key={step.num}>
                <div
                  className={cn(
                    "flex items-start gap-3 rounded-md px-2 py-2",
                    step.subOf && "ms-6 ps-3 border border-border/60",
                    step.state === "running" && "bg-amber-50/60 dark:bg-amber-950/20",
                    step.state === "failed" && "bg-destructive/5",
                    step.state === "skipped" && "opacity-60",
                  )}
                >
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center">
                    <StepIcon state={step.state} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className="font-mono text-[9px]">{step.num}</Badge>
                      <span className="text-sm font-medium">{step.title}</span>
                      <Badge
                        variant={
                          stateTone(step.state) === "danger"
                            ? "destructive"
                            : stateTone(step.state) === "success"
                              ? "default"
                              : "secondary"
                        }
                        className="text-[9px] capitalize"
                      >
                        {step.state}
                      </Badge>
                      {step.attempts > 0 ? (
                        <span className="text-[10px] text-muted-foreground tabular-nums">
                          attempt {step.attempts}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      Compensate: {step.compensate} · fails → {step.failMode}
                      {step.error ? (
                        <span className="text-destructive"> · {step.error}</span>
                      ) : null}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <div className="rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground">
          <p className="font-medium text-foreground">How the saga works (03 §3.5)</p>
          <p className="mt-1">
            The orchestrator runs in workers on a PG `FOR UPDATE SKIP LOCKED` job queue. Every
            step is idempotent with a timeout and ≤3 retries; on terminal failure the tenant
            becomes `provisioning_failed`, an alert lands in the console, and the job context is
            saved here for manual resume. Step 3a runs only when the tenant contracted SSO.
            Compensation (rollback of completed steps) is operator-driven from this screen.
          </p>
          <p className="mt-1 flex items-center gap-1">
            <Server className="h-3 w-3" /> Started by {job.createdBy} ·{" "}
            <RotateCcw className="ms-2 h-3 w-3" /> step 5 can be retried idempotently on first failure.
          </p>
        </div>
        </PageAsyncBoundary>
      </PageContent>

      <AlertDialog open={confirmCompensateOpen} onOpenChange={setConfirmCompensateOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Compensate completed saga steps?</AlertDialogTitle>
            <AlertDialogDescription>
              Rolls back all {done} completed step(s) for {job.tenantName} in reverse order and transitions the tenant to rolled_back.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                setConfirmCompensateOpen(false);
                onCompensate();
              }}
            >
              Compensate steps
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
