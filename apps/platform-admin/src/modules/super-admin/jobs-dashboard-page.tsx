"use client";

/**
 * Jobs & Scheduler Dashboard — background jobs, failures, retry queue, and
 * persisted status transitions with real failure logs and audit history.
 */

import { useMemo, useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Lock,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  XCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { DrawerReadOnlyNotice } from "@/components/platform/drawer-parts";
import { Button } from "@/components/ui/button";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { toast } from "@/hooks/use-toast";
import {
  useJobOverrides,
  markJobStatus,
  effectiveJobs,
  type Job,
  formatRelativeTime,
  formatDurationMs,
} from "@/lib/platform/jobs-store";
import { useConsoleStore } from "@/lib/platform/console-store";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";

const statusTone = (s: Job["status"]) =>
  s === "succeeded" ? "success" : s === "running" ? "info" : s === "failed" ? "danger" : "muted";

function useTicker(intervalMs: number) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
}

const columns: Column<Job>[] = [
  {
    key: "name",
    header: "Job",
    cell: (j) => (
      <div className="min-w-0">
        <span className="font-medium text-foreground">{j.name}</span>
        {j.schedule ? (
          <p className="font-mono text-[11px] text-muted-foreground">{j.schedule}</p>
        ) : null}
      </div>
    ),
    sortValue: (j) => j.name,
  },
  {
    key: "lastRun",
    header: "Last Run",
    cell: (j) => (
      <span className="text-xs text-muted-foreground tabular-nums">
        {formatRelativeTime(j.lastRunAt)}
      </span>
    ),
    sortValue: (j) => j.lastRunAt ?? 0,
  },
  {
    key: "duration",
    header: "Duration",
    cell: (j) => (
      <span className="text-xs tabular-nums">{formatDurationMs(j.durationMs)}</span>
    ),
    sortValue: (j) => j.durationMs ?? 0,
    numeric: true,
  },
  {
    key: "nextRun",
    header: "Next Run",
    cell: (j) => (
      <span className="text-xs text-muted-foreground tabular-nums">
        {formatRelativeTime(j.nextRunAt)}
      </span>
    ),
    sortValue: (j) => j.nextRunAt ?? 0,
  },
  {
    key: "status",
    header: "Status",
    cell: (j) => <StatusBadge tone={statusTone(j.status)}>{j.status}</StatusBadge>,
    sortValue: (j) => j.status,
  },
  {
    key: "lockHolder",
    header: "Lock",
    cell: (j) => <span className="font-mono text-xs">{j.lockHolder ?? "—"}</span>,
    sortValue: (j) => (j.lockHolder ?? "").charCodeAt(0) || 0,
  },
  {
    key: "failures",
    header: "Failures",
    cell: (j) => (
      <span
        className={cn(
          "text-xs font-medium tabular-nums",
          j.failureCount > 0 ? "text-rose-600 dark:text-rose-400" : "",
        )}
      >
        {j.failureCount}
      </span>
    ),
    sortValue: (j) => j.failureCount,
    numeric: true,
  },
  {
    key: "lastFailure",
    header: "Last Failure",
    cell: (j) => (
      <span
        className={cn(
          "text-xs tabular-nums",
          j.lastFailure !== "—"
            ? "font-medium text-rose-700 dark:text-rose-400"
            : "text-muted-foreground",
        )}
      >
        {j.lastFailure}
      </span>
    ),
    sortValue: (j) => (j.lastFailure === "—" ? -1 : j.failureCount || 1),
  },
];

export function JobsDashboardPage() {
  const { user, router, navigate } = usePlatform();
  const { audit } = useConsoleStore();
  const searchParams = useSearchParams();

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnlyRole = roleProfile.accessLevel === "Read-only review";
  const canManageJobs = !isReadOnlyRole && can("platform.jobs.manage", user);

  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<
    "pause" | "retry" | "resume" | "retry-all" | null
  >(null);

  const overrides = useJobOverrides();
  const rows = useMemo(() => effectiveJobs(overrides), [overrides]);
  const selectedJob = useMemo(
    () => (selectedJobId ? rows.find((j) => j.id === selectedJobId) ?? null : null),
    [rows, selectedJobId],
  );

  const selectedJobAudit = useMemo(
    () => (selectedJob ? audit.filter((a) => a.target === selectedJob.id).slice(0, 6) : []),
    [audit, selectedJob],
  );

  const succeeded = rows.filter((j) => j.status === "succeeded").length;
  const running = rows.filter((j) => j.status === "running").length;
  const failed = rows.filter((j) => j.status === "failed").length;
  const paused = rows.filter((j) => j.status === "paused").length;

  useTicker(30_000);

  const jobIdParam = router.params.job ?? searchParams.get("job");
  const statusParam = router.params.status ?? searchParams.get("status");
  const qParam = router.params.q ?? searchParams.get("q") ?? "";
  const sortParam = router.params.sort ?? searchParams.get("sort") ?? null;
  const dirParam = (router.params.dir ?? searchParams.get("dir") ?? "asc") as "asc" | "desc";
  const pageParam = parseInt(router.params.page ?? searchParams.get("page") ?? "1", 10) || 1;

  useEffect(() => {
    if (jobIdParam && rows.some((j) => j.id === jobIdParam)) {
      setSelectedJobId(jobIdParam);
      setIsSheetOpen(true);
    }
  }, [jobIdParam, rows]);

  const filteredRows = useMemo(() => {
    if (statusParam) {
      return rows.filter((j) => j.status === statusParam);
    }
    return rows;
  }, [statusParam, rows]);

  const setStatusFilter = (nextStatus: Job["status"] | null) => {
    const params: Record<string, string> = {};
    if (nextStatus) params.status = nextStatus;
    if (qParam) params.q = qParam;
    if (sortParam) params.sort = sortParam;
    if (dirParam !== "asc") params.dir = dirParam;
    navigate("jobs-dashboard", params, { replace: true });
  };

  const handleRowClick = (job: Job) => {
    setSelectedJobId(job.id);
    setIsSheetOpen(true);
  };

  const handleRunNow = () => {
    if (!selectedJob || !canManageJobs) {
      if (!canManageJobs) {
        toast({
          title: "Access denied",
          description: "You need platform.jobs.manage permission to run jobs.",
          variant: "destructive",
        });
      }
      return;
    }
    const now = Date.now();
    markJobStatus(
      selectedJob.id,
      selectedJob.name,
      {
        status: "running",
        lastRunAt: now,
        durationMs: null,
        nextRunAt: null,
        lockHolder: "worker-1",
      },
      {
        action: "jobs.run_now",
        detail: `Manual run triggered for ${selectedJob.name}`,
        severity: "info",
      },
      user?.name ?? "Console operator",
    );
    toast({ title: "Job triggered", description: `${selectedJob.name} — run queued` });
  };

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
                  failed > 0
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-900 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : paused > 0
                      ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    failed > 0
                      ? "bg-rose-600 dark:bg-rose-400"
                      : paused > 0
                        ? "bg-amber-600 dark:bg-amber-400"
                        : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {failed > 0
                  ? `${failed} job${failed === 1 ? "" : "s"} failing`
                  : paused > 0
                    ? `${paused} job${paused === 1 ? "" : "s"} paused`
                    : "Scheduler healthy"}
              </span>
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {rows.length} registered workers
              </span>
              {!canManageJobs ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Jobs &amp; Scheduler Dashboard
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Inspect cron schedules, live lock holders, failure logs, and retry controls with full audit tracking.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("system-health")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Activity className="h-3.5 w-3.5" />
              System Health
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
            {failed > 0 && canManageJobs ? (
              <Button
                size="sm"
                onClick={() => setPendingAction("retry-all")}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Retry All Failed ({failed})
              </Button>
            ) : null}
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Scheduler job metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <button
            type="button"
            onClick={() => setStatusFilter(statusParam === "succeeded" ? null : "succeeded")}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/50",
              statusParam === "succeeded" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Succeeded</span>
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {succeeded}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">Healthy last execution</p>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter(statusParam === "running" ? null : "running")}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/50",
              statusParam === "running" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Running</span>
              <Clock className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {running}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">Holding active worker locks</p>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter(statusParam === "failed" ? null : "failed")}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/50",
              statusParam === "failed" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Failed</span>
              <XCircle
                className={cn(
                  "h-4 w-4 shrink-0",
                  failed > 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {failed}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {failed > 0 ? "Requires retry or inspection" : "Zero failed jobs"}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter(statusParam === "paused" ? null : "paused")}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/50",
              statusParam === "paused" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Paused</span>
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {paused}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">Held from automatic scheduling</p>
          </button>
        </section>

        {failed > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/35 bg-rose-50/50 px-4 py-3 dark:bg-rose-950/20">
            <div className="flex items-center gap-2 text-xs font-medium text-rose-800 dark:text-rose-300">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                {failed} job{failed === 1 ? "" : "s"} currently failing — open the job row to inspect failure traces and retry.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {statusParam === "failed" ? (
                <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setStatusFilter(null)}>
                  Clear filter
                </Button>
              ) : (
                <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setStatusFilter("failed")}>
                  Show failed jobs
                </Button>
              )}
              {canManageJobs ? (
                <Button size="sm" className="h-7 text-xs" onClick={() => setPendingAction("retry-all")}>
                  Retry all failed
                </Button>
              ) : null}
            </div>
          </div>
        )}

        {/* Status Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: null, label: `All (${rows.length})` },
              { key: "succeeded", label: `Succeeded (${succeeded})` },
              { key: "running", label: `Running (${running})` },
              { key: "failed", label: `Failed (${failed})` },
              { key: "paused", label: `Paused (${paused})` },
            ] as const
          ).map((item) => (
            <Button
              key={item.key ?? "all"}
              size="sm"
              variant={(statusParam ?? null) === item.key ? "default" : "outline"}
              className="h-7 px-2.5 text-xs tabular-nums"
              onClick={() => setStatusFilter(item.key)}
            >
              {item.label}
            </Button>
          ))}
        </div>

        <DataTable
          columns={columns}
          data={filteredRows}
          rowKey={(j) => j.id}
          searchableText={(j) => `${j.name} ${j.status} ${j.id} ${j.schedule ?? ""}`}
          searchPlaceholder="Search jobs, schedules, or IDs…"
          pageSize={20}
          emptyTitle="No matching jobs"
          emptyDescription="Adjust your search query or status filter to view registered scheduler jobs."
          onRowClick={handleRowClick}
          state={{
            search: qParam,
            sortKey: sortParam,
            sortDir: dirParam,
            page: pageParam,
          }}
          onStateChange={(next) => {
            const params: Record<string, string> = {};
            if (statusParam) params.status = statusParam;
            if (next.search) params.q = next.search;
            if (next.sortKey) params.sort = next.sortKey;
            if (next.sortDir && next.sortDir !== "asc") params.dir = next.sortDir;
            if (next.page && next.page > 1) params.page = String(next.page);
            navigate("jobs-dashboard", params, { replace: true });
          }}
          exportCsv={{
            filename: "jobs",
            headers: [
              "Job",
              "Schedule",
              "Last Run",
              "Duration",
              "Next Run",
              "Status",
              "Lock",
              "Failures",
              "Last Failure",
            ],
            toRow: (j) => [
              j.name,
              j.schedule ?? "—",
              formatRelativeTime(j.lastRunAt),
              formatDurationMs(j.durationMs),
              formatRelativeTime(j.nextRunAt),
              j.status,
              j.lockHolder ?? "—",
              String(j.failureCount),
              j.lastFailure,
            ],
          }}
        />

        <Sheet
          open={isSheetOpen && Boolean(selectedJob)}
          onOpenChange={(open) => {
            if (!open) setSelectedJobId(null);
            setIsSheetOpen(open);
          }}
        >
          <SheetContent side="right" size="lg">
            <SheetHeader>
              <div className="flex flex-wrap items-center gap-2">
                <SheetTitle>{selectedJob?.name}</SheetTitle>
                {selectedJob ? (
                  <StatusBadge tone={statusTone(selectedJob.status)}>
                    {selectedJob.status}
                  </StatusBadge>
                ) : null}
              </div>
              <SheetDescription className="font-mono text-xs">
                {selectedJob?.id}
                {selectedJob?.schedule ? ` · ${selectedJob.schedule}` : ""}
              </SheetDescription>
            </SheetHeader>

            {selectedJob ? (
              <>
                <SheetBody className="space-y-5">
                  {!canManageJobs ? (
                    <DrawerReadOnlyNotice message="Requires platform.jobs.manage permission to run, pause, retry, or resume background jobs." />
                  ) : null}
                <div className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/20 p-3 text-xs">
                  <div>
                    <p className="text-[11px] text-muted-foreground">Last Run</p>
                    <p className="mt-0.5 font-medium tabular-nums">
                      {formatRelativeTime(selectedJob.lastRunAt)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-muted-foreground">Next Run</p>
                    <p className="mt-0.5 font-medium tabular-nums">
                      {formatRelativeTime(selectedJob.nextRunAt)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-muted-foreground">Duration</p>
                    <p className="mt-0.5 font-medium tabular-nums">
                      {formatDurationMs(selectedJob.durationMs)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-muted-foreground">Lock Holder</p>
                    <p className="mt-0.5 font-mono font-medium">
                      {selectedJob.lockHolder ?? "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-muted-foreground">Failure Count</p>
                    <p
                      className={cn(
                        "mt-0.5 font-semibold tabular-nums",
                        selectedJob.failureCount > 0 ? "text-rose-600 dark:text-rose-400" : "",
                      )}
                    >
                      {selectedJob.failureCount}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-muted-foreground">Last Failure</p>
                    <p className="mt-0.5 font-medium">{selectedJob.lastFailure}</p>
                  </div>
                </div>

                {/* Real Failure Log Entries */}
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-foreground">
                    Failure Log ({selectedJob.failures.length})
                  </p>
                  {selectedJob.failures.length === 0 ? (
                    <p className="rounded-md border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">
                      No recorded failure events for this job.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {selectedJob.failures.map((f, idx) => (
                        <li
                          key={`${f.at}-${idx}`}
                          className="rounded-md border border-rose-500/30 bg-rose-500/5 px-3 py-2 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px] text-rose-700 dark:text-rose-300">
                            <span className="font-semibold">Failure #{idx + 1}</span>
                            <span className="font-mono tabular-nums">
                              {formatRelativeTime(f.at)}
                            </span>
                          </div>
                          <p className="mt-1 font-mono text-[11px] text-foreground">{f.message}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Recent Audit History */}
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-foreground">
                    Recent Operator Actions ({selectedJobAudit.length})
                  </p>
                  {selectedJobAudit.length === 0 ? (
                    <p className="rounded-md border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">
                      No manual transitions logged in this session.
                    </p>
                  ) : (
                    <ul className="space-y-1.5">
                      {selectedJobAudit.map((ev) => (
                        <li key={ev.id} className="rounded-md border bg-muted/30 px-3 py-2 text-xs">
                          <div className="flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
                            <span className="font-medium text-foreground">{ev.actor}</span>
                            <span className="tabular-nums">{new Date(ev.at).toLocaleTimeString()}</span>
                          </div>
                          <p className="mt-0.5 text-foreground">{ev.detail ?? ev.action}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                </SheetBody>
                <SheetFooter className="flex-wrap sm:justify-between">
                  <Button variant="outline" size="sm" onClick={() => setIsSheetOpen(false)}>
                    Close
                  </Button>
                  {canManageJobs ? (
                    <div className="flex flex-wrap items-center gap-2">
                      {selectedJob.status === "running" && (
                        <Button size="sm" variant="outline" onClick={() => setPendingAction("pause")}>
                          <Pause className="me-1 h-3.5 w-3.5" />
                          Pause Job
                        </Button>
                      )}
                      {selectedJob.status === "failed" && (
                        <Button size="sm" variant="outline" onClick={() => setPendingAction("retry")}>
                          <RotateCcw className="me-1 h-3.5 w-3.5" />
                          Retry Job
                        </Button>
                      )}
                      {selectedJob.status === "paused" && (
                        <Button size="sm" variant="outline" onClick={() => setPendingAction("resume")}>
                          <Play className="me-1 h-3.5 w-3.5" />
                          Resume Job
                        </Button>
                      )}
                      <Button size="sm" onClick={handleRunNow}>
                        <Play className="me-1 h-3.5 w-3.5" />
                        Run Now
                      </Button>
                    </div>
                  ) : null}
                </SheetFooter>
              </>
            ) : null}
          </SheetContent>
        </Sheet>

        {selectedJob && (
          <>
            <SensitiveActionDialog
              open={pendingAction === "pause"}
              onOpenChange={(open) => !open && setPendingAction(null)}
              actionKey="jobs.run_pause"
              title={`Pause ${selectedJob.name}`}
              consequence="Pause this job so it can be safely retried or manually resumed."
              blastRadius={["Stops scheduled runs until resumed", "Releases active worker lock"]}
              beforeState={{ status: selectedJob.status, lockHolder: selectedJob.lockHolder ?? "none" }}
              afterState={{ status: "paused", lockHolder: "none" }}
              confirmPhrase="Pause"
              requireReason
              onExecute={(reason) => {
                const now = Date.now();
                markJobStatus(
                  selectedJob.id,
                  selectedJob.name,
                  { status: "paused", lastRunAt: now, nextRunAt: null, lockHolder: null },
                  {
                    action: "jobs.pause",
                    detail: `Paused ${selectedJob.name} — ${reason}`,
                    severity: "warning",
                  },
                  user?.name ?? "Console operator",
                );
                toast({
                  title: "Job paused",
                  description: `${selectedJob.name} — paused (${reason})`,
                });
                setPendingAction(null);
              }}
            />
            <SensitiveActionDialog
              open={pendingAction === "retry"}
              onOpenChange={(open) => !open && setPendingAction(null)}
              actionKey="jobs.run_retry"
              title={`Retry ${selectedJob.name}`}
              consequence="Retry this job to recover from the last failure and reset failure count."
              blastRadius={["Queues immediate worker execution", "Resets failure count to 0"]}
              beforeState={{ status: selectedJob.status, failureCount: selectedJob.failureCount }}
              afterState={{ status: "running", failureCount: 0 }}
              confirmPhrase="Retry"
              requireReason
              onExecute={(reason) => {
                const now = Date.now();
                markJobStatus(
                  selectedJob.id,
                  selectedJob.name,
                  {
                    status: "running",
                    lastRunAt: now,
                    durationMs: null,
                    nextRunAt: null,
                    failureCount: 0,
                    lastFailure: "—",
                    lockHolder: "worker-1",
                  },
                  {
                    action: "jobs.retry",
                    detail: `Retry scheduled for ${selectedJob.name} — ${reason}`,
                    severity: "info",
                  },
                  user?.name ?? "Console operator",
                );
                toast({
                  title: "Retry queued",
                  description: `${selectedJob.name} — retry scheduled (${reason})`,
                });
                setPendingAction(null);
              }}
            />
            <SensitiveActionDialog
              open={pendingAction === "resume"}
              onOpenChange={(open) => !open && setPendingAction(null)}
              actionKey="jobs.run_resume"
              title={`Resume ${selectedJob.name}`}
              consequence="Resume this job to continue from its paused state."
              blastRadius={["Resumes scheduled execution on worker-1"]}
              beforeState={{ status: selectedJob.status, lockHolder: "none" }}
              afterState={{ status: "running", lockHolder: "worker-1" }}
              confirmPhrase="Resume"
              requireReason
              onExecute={(reason) => {
                const now = Date.now();
                markJobStatus(
                  selectedJob.id,
                  selectedJob.name,
                  {
                    status: "running",
                    lastRunAt: now,
                    durationMs: null,
                    nextRunAt: null,
                    lockHolder: "worker-1",
                  },
                  {
                    action: "jobs.resume",
                    detail: `Resumed ${selectedJob.name} — ${reason}`,
                    severity: "info",
                  },
                  user?.name ?? "Console operator",
                );
                toast({
                  title: "Job resumed",
                  description: `${selectedJob.name} — resumed (${reason})`,
                });
                setPendingAction(null);
              }}
            />
          </>
        )}

        <SensitiveActionDialog
          open={pendingAction === "retry-all"}
          onOpenChange={(open) => !open && setPendingAction(null)}
          actionKey="jobs.retry_all"
          title={`Retry all ${failed} failed jobs`}
          consequence="Queues immediate re-execution for every job currently in failed status."
          blastRadius={[`${failed} failed background jobs`, "Worker queue capacity"]}
          beforeState={{ failedJobs: failed, status: "failed" }}
          afterState={{ failedJobs: 0, status: "running" }}
          confirmPhrase="Retry all"
          requireReason
          onExecute={(reason) => {
            const failedJobs = rows.filter((j) => j.status === "failed");
            const now = Date.now();
            failedJobs.forEach((j) => {
              markJobStatus(
                j.id,
                j.name,
                {
                  status: "running",
                  lastRunAt: now,
                  durationMs: null,
                  nextRunAt: null,
                  failureCount: 0,
                  lastFailure: "—",
                  lockHolder: "worker-1",
                },
                {
                  action: "jobs.retry_all",
                  detail: `Bulk retry scheduled for ${j.name} — ${reason}`,
                  severity: "info",
                },
                user?.name ?? "Console operator",
              );
            });
            toast({
              title: "Bulk retry queued",
              description: `Scheduled retry for ${failedJobs.length} failed job(s).`,
            });
            setPendingAction(null);
          }}
        />
      </PageContent>
    </Page>
  );
}
