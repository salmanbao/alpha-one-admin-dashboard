"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Download,
  History,
  Lock,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Timer,
  Users,
  X,
} from "lucide-react";
import {
  updateTenantMigration,
  useTenantMigrations,
  type TenantMigration,
} from "@pfaas/platform-core";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { Page, PageContent } from "@/components/platform/page";
import { PageAsyncBoundary, EmptyState } from "@/components/platform/guards";
import { StatusBadge } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

function hasUnresolvedIssues(
  row: TenantMigration["rows"][number],
  rows: TenantMigration["rows"],
): boolean {
  return row.issues.some((issue) => {
    if (row.action === "link" && row.targetUserId && issue.includes("already belongs"))
      return false;
    if (issue.includes("Legacy account ID is duplicated")) {
      return rows.some(
        (other) =>
          other.id !== row.id &&
          other.action !== "skip" &&
          other.accountId.toLowerCase() === row.accountId.toLowerCase(),
      );
    }
    return true;
  });
}

function summarizeProject(project: TenantMigration) {
  const eligibleRows = project.rows.filter(
    (row) => row.action !== "skip" && !hasUnresolvedIssues(row, project.rows),
  );
  const uniqueUsers = new Set(eligibleRows.map((row) => row.email.toLowerCase())).size;
  const newUsers = new Set(
    eligibleRows
      .filter((row) => row.action === "include")
      .map((row) => row.email.toLowerCase()),
  ).size;
  const linkedUsers = new Set(
    eligibleRows
      .filter((row) => row.action === "link")
      .map((row) => row.email.toLowerCase()),
  ).size;
  const snapshots = project.scope.accountSnapshots
    ? eligibleRows.filter((row) => row.accountId).length
    : 0;
  const skipped = project.rows.filter(
    (row) => row.action === "skip" || hasUnresolvedIssues(row, project.rows),
  ).length;

  return {
    eligibleUsers: project.reconciliation?.sourceUsers ?? uniqueUsers,
    newUsers: project.reconciliation?.importedUsers ?? newUsers,
    linkedUsers: project.reconciliation?.linkedUsers ?? linkedUsers,
    snapshots: project.reconciliation?.accountSnapshots ?? snapshots,
    skippedRows: project.reconciliation?.skippedRows ?? skipped,
  };
}

function formatUtcDateTime(iso: string, mounted: boolean): string {
  if (!mounted) return iso.slice(0, 10);
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toLocaleString("en-US", {
    timeZone: "UTC",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })} UTC`;
}

function readTenantParam(routerVal: string | undefined): string {
  if (routerVal) return routerVal;
  if (typeof window === "undefined") return "";
  return new URLSearchParams(window.location.search).get("tenant") ?? "";
}

export function MigrationOversightPage() {
  const { user, router, navigate } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnlyRole = roleProfile.accessLevel === "Read-only review";
  const canManageTenants = !isReadOnlyRole && can("platform.tenants.manage", user);

  const {
    data: hydrated,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => true, { delayMs: 220 }), []);

  const projects = useTenantMigrations();
  const tenantParam = readTenantParam(router.params.tenant);

  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [reviewFilter, setReviewFilter] = useState<string>("all");
  const [confirmReviewProject, setConfirmReviewProject] = useState<TenantMigration | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);

  const ordered = useMemo(
    () => [...projects].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [projects],
  );

  const scopedProjects = useMemo(
    () => (tenantParam ? ordered.filter((p) => p.tenantId === tenantParam) : ordered),
    [ordered, tenantParam],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedProjects.filter((p) => {
      if (statusFilter !== "all" && p.status !== statusFilter) return false;
      if (reviewFilter !== "all") {
        const rev = p.platformReview ?? "none";
        if (rev !== reviewFilter) return false;
      }
      if (
        q &&
        !`${p.name} ${p.tenantName} ${p.tenantId} ${p.sourceProvider} ${p.status}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [scopedProjects, search, statusFilter, reviewFilter]);

  const active = scopedProjects.filter(
    (project) => project.status === "running" || project.status === "paused",
  ).length;
  const completed = scopedProjects.filter((project) => project.status === "completed").length;
  const reviewQueue = scopedProjects.filter(
    (project) => project.status === "completed" && project.platformReview === "requested",
  ).length;
  const avgProgress =
    scopedProjects.length > 0
      ? Math.round(
          scopedProjects.reduce((sum, p) => sum + (p.progressPct ?? 0), 0) /
            scopedProjects.length,
        )
      : 0;

  const hasFilters =
    search.trim().length > 0 ||
    statusFilter !== "all" ||
    reviewFilter !== "all" ||
    Boolean(tenantParam);

  const resetFilters = () => {
    setSearch("");
    setStatusFilter("all");
    setReviewFilter("all");
    if (tenantParam) {
      navigate("migration-oversight", {}, { replace: true });
    }
  };

  const handleExportCsv = () => {
    exportToCsv(
      filtered,
      [
        { key: "id", header: "Project ID", value: (p) => p.id },
        { key: "name", header: "Project Name", value: (p) => p.name },
        { key: "tenantId", header: "Tenant ID", value: (p) => p.tenantId },
        { key: "tenantName", header: "Tenant Name", value: (p) => p.tenantName },
        { key: "sourceProvider", header: "Source Provider", value: (p) => p.sourceProvider },
        { key: "status", header: "Status", value: (p) => p.status },
        { key: "progressPct", header: "Progress %", value: (p) => p.progressPct },
        { key: "platformReview", header: "Platform Review", value: (p) => p.platformReview ?? "none" },
        { key: "eligibleUsers", header: "Eligible Users", value: (p) => summarizeProject(p).eligibleUsers },
        { key: "newUsers", header: "New Users", value: (p) => summarizeProject(p).newUsers },
        { key: "linkedUsers", header: "Linked Users", value: (p) => summarizeProject(p).linkedUsers },
        { key: "snapshots", header: "Snapshots", value: (p) => summarizeProject(p).snapshots },
        { key: "skippedRows", header: "Skipped Rows", value: (p) => summarizeProject(p).skippedRows },
        { key: "updatedAt", header: "Updated At", value: (p) => p.updatedAt },
      ],
      `migration-oversight-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const executeReview = (project: TenantMigration) => {
    if (!canManageTenants) return;
    const actorName = user?.name ?? "Platform operator";
    try {
      updateTenantMigration(project.id, (current) => ({
        ...current,
        platformReview: "reviewed",
        audit: [
          ...current.audit,
          {
            id: `${current.id}-platform-review-${Date.now().toString(36)}`,
            at: new Date().toISOString(),
            actor: actorName,
            action: "Platform migration review completed",
            detail: "Platform team verified the aggregate migration summary and reconciliation.",
          },
        ],
      }));
      recordAudit({
        actor: actorName,
        action: "tenant.migration_reviewed",
        target: project.id,
        tenantId: project.tenantId,
        severity: "info",
        detail: `Completed platform migration review for ${project.tenantName} — project "${project.name}" (${project.sourceProvider})`,
      });
      toast({
        title: "Platform review recorded",
        description: `Verified reconciliation summary for ${project.tenantName} and logged to Platform Audit.`,
      });
    } catch (err) {
      toast({
        title: "Review could not be saved",
        description:
          err instanceof Error ? err.message : "The browser could not persist state.",
        variant: "destructive",
      });
    } finally {
      setConfirmReviewProject(null);
    }
  };

  const selectedProject = selectedProjectId
    ? ordered.find((p) => p.id === selectedProjectId) ?? null
    : null;
  const selectedStats = selectedProject ? summarizeProject(selectedProject) : null;

  return (
    <Page>
      <header className="flex flex-col gap-4 border-b border-border/70 pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                reviewQueue > 0
                  ? "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                  : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
              )}
            >
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  reviewQueue > 0 ? "bg-amber-500" : "bg-emerald-500",
                )}
              />
              {reviewQueue > 0
                ? `${reviewQueue} awaiting sign-off`
                : "Review queue clear"}
            </span>
            <span className="text-[11px] text-muted-foreground tabular-nums">
              {scopedProjects.length} migration project{scopedProjects.length === 1 ? "" : "s"}
            </span>
            {!canManageTenants ? (
              <Badge variant="outline" className="gap-1 text-[10px]">
                <Lock className="h-3 w-3" /> Read-only
              </Badge>
            ) : null}
          </div>
          <div>
            <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
              Migration Oversight
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Monitor tenant migration readiness and sign off reconciliation summaries without exposing trader-level PII.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
          <Button
            size="sm"
            variant="outline"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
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
        </div>
      </header>

      <PageContent className="space-y-5">
        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading migration projects…"
        >
          {tenantParam ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/5 px-4 py-2.5 text-xs">
              <span>
                Filtered to tenant{" "}
                <span className="font-semibold text-foreground">
                  {scopedProjects[0]?.tenantName ?? tenantParam}
                </span>
                .
              </span>
              <Button
                size="sm"
                variant="outline"
                className="h-7 gap-1 text-xs"
                onClick={() => navigate("migration-oversight", {}, { replace: true })}
              >
                <X className="h-3 w-3" /> Show all tenants
              </Button>
            </div>
          ) : null}

          <section
            aria-label="Migration oversight metrics"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <button
              type="button"
              onClick={() => setStatusFilter(statusFilter === "running" ? "all" : "running")}
              className={cn(
                "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30",
                statusFilter === "running" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Active Cutovers</span>
                <Timer className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {active}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">Running or paused imports</p>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter(statusFilter === "completed" ? "all" : "completed")}
              className={cn(
                "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30",
                statusFilter === "completed" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Completed Migrations</span>
                <Users className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {completed}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">Reconciled tenant cutovers</p>
            </button>

            <button
              type="button"
              onClick={() => setReviewFilter(reviewFilter === "requested" ? "all" : "requested")}
              className={cn(
                "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30",
                reviewFilter === "requested" ? "border-primary ring-1 ring-primary/30" : "border-border/80",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Review Queue</span>
                <ShieldCheck
                  className={cn(
                    "h-4 w-4 shrink-0",
                    reviewQueue > 0 ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400",
                  )}
                />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {reviewQueue}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">Pending platform sign-off</p>
            </button>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Avg Progress</span>
                <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {avgProgress}%
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">Across scoped projects</p>
            </div>
          </section>

          <div className="flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-50/60 p-4 text-sm dark:bg-amber-950/20">
            <History className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            <div>
              <p className="font-semibold text-foreground">Privacy-bounded aggregate transport</p>
              <p className="text-xs text-muted-foreground">
                Reads aggregate reconciliation metadata from the shared browser store. Trader names, emails, and raw source rows are intentionally omitted from platform oversight.
              </p>
            </div>
          </div>

          {/* Search & filter toolbar */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
              <Search
                className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search project, tenant, or provider…"
                className="h-9 ps-8 pe-8 text-xs"
                aria-label="Search migrations"
              />
              {search ? (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label="Clear migration search"
                  className="absolute end-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="h-9 w-36 text-xs" aria-label="Filter by migration status">
                <SelectValue placeholder="All statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="draft">Draft</SelectItem>
                <SelectItem value="running">Running</SelectItem>
                <SelectItem value="paused">Paused</SelectItem>
                <SelectItem value="completed">Completed</SelectItem>
                <SelectItem value="rolled-back">Rolled back</SelectItem>
              </SelectContent>
            </Select>
            <Select value={reviewFilter} onValueChange={setReviewFilter}>
              <SelectTrigger className="h-9 w-44 text-xs" aria-label="Filter by review status">
                <SelectValue placeholder="All review states" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All review states</SelectItem>
                <SelectItem value="requested">Review requested</SelectItem>
                <SelectItem value="reviewed">Platform reviewed</SelectItem>
                <SelectItem value="none">No review requested</SelectItem>
              </SelectContent>
            </Select>
            {hasFilters ? (
              <Button
                size="sm"
                variant="ghost"
                className="h-9 gap-1 px-2.5 text-xs"
                onClick={resetFilters}
              >
                <RotateCcw className="h-3 w-3" /> Reset
              </Button>
            ) : null}
          </div>

          {ordered.length === 0 ? (
            <EmptyState
              title="No tenant migration projects yet"
              description="When a prop firm starts an import cutover from legacy infrastructure, its aggregate reconciliation summary will appear here for platform oversight."
              icon={History}
            />
          ) : filtered.length === 0 ? (
            <EmptyState
              title="No migrations match your filters"
              description="Try adjusting the search query, status, or review state filters."
              icon={History}
              action={
                <Button size="sm" variant="outline" onClick={resetFilters}>
                  <RotateCcw className="me-1.5 h-3.5 w-3.5" /> Reset filters
                </Button>
              }
            />
          ) : (
            <div className="grid gap-4">
              {filtered.map((project) => {
                const stats = summarizeProject(project);
                return (
                  <Card key={project.id}>
                    <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
                      <div className="space-y-1">
                        <CardTitle className="text-base">{project.name}</CardTitle>
                        <p className="text-sm text-muted-foreground">
                          <button
                            type="button"
                            onClick={() =>
                              navigate("tenant-detail", { id: project.tenantId })
                            }
                            className="font-medium text-foreground hover:underline underline-offset-2 text-start"
                          >
                            {project.tenantName}
                          </button>{" "}
                          · {project.sourceProvider}
                        </p>
                      </div>
                      <StatusBadge
                        tone={
                          project.status === "completed"
                            ? "success"
                            : project.status === "running"
                              ? "warning"
                              : project.status === "rolled-back"
                                ? "danger"
                                : "muted"
                        }
                      >
                        {project.status.replace("-", " ")}
                      </StatusBadge>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                        <Metric label="Eligible users" value={String(stats.eligibleUsers)} />
                        <Metric label="New users" value={String(stats.newUsers)} />
                        <Metric label="Existing linked" value={String(stats.linkedUsers)} />
                        <Metric label="Read-only snapshots" value={String(stats.snapshots)} />
                        <Metric label="Skipped rows" value={String(stats.skippedRows)} />
                        <Metric label="Progress" value={`${project.progressPct}%`} />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <span>Last updated {formatUtcDateTime(project.updatedAt, mounted)}</span>
                          <Badge
                            variant={
                              project.platformReview === "reviewed"
                                ? "default"
                                : project.platformReview === "requested"
                                  ? "secondary"
                                  : "outline"
                            }
                          >
                            {project.platformReview === "reviewed"
                              ? "Platform reviewed"
                              : project.platformReview === "requested"
                                ? "Review requested"
                                : "No review requested"}
                          </Badge>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 text-xs"
                            onClick={() => setSelectedProjectId(project.id)}
                          >
                            Inspect summary <ArrowRight className="ms-1 h-3.5 w-3.5 rtl:rotate-180" />
                          </Button>
                          {canManageTenants &&
                          project.status === "completed" &&
                          project.platformReview === "requested" ? (
                            <Button
                              size="sm"
                              className="h-8 text-xs"
                              onClick={() => setConfirmReviewProject(project)}
                            >
                              <ShieldCheck className="me-1.5 h-3.5 w-3.5" /> Mark review complete
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </PageAsyncBoundary>
      </PageContent>

      {/* Sign-off confirmation dialog */}
      <AlertDialog
        open={confirmReviewProject !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmReviewProject(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Complete platform migration review?</AlertDialogTitle>
            <AlertDialogDescription>
              Confirms that you reviewed the aggregate reconciliation counts for{" "}
              <span className="font-semibold text-foreground">
                {confirmReviewProject?.tenantName}
              </span>{" "}
              ({confirmReviewProject?.name}) and writes a{" "}
              <code className="font-mono">tenant.migration_reviewed</code> entry to the Platform Audit log.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (confirmReviewProject) executeReview(confirmReviewProject);
              }}
            >
              Confirm review complete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Aggregate Migration Detail Sheet (no trader PII) */}
      <Sheet
        open={selectedProject !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedProjectId(null);
        }}
      >
        <SheetContent size="lg">
          {selectedProject && selectedStats ? (
            <>
              <SheetHeader>
                <SheetTitle>{selectedProject.name}</SheetTitle>
                <SheetDescription>
                  {selectedProject.tenantName} · {selectedProject.sourceProvider} · aggregate reconciliation summary only.
                </SheetDescription>
              </SheetHeader>
              <SheetBody className="space-y-5 text-sm">
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">Cutover Progress</span>
                    <span className="font-mono font-semibold tabular-nums">
                      {selectedProject.progressPct}%
                    </span>
                  </div>
                  <Progress value={selectedProject.progressPct} className="h-2" />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <Metric label="Eligible users" value={String(selectedStats.eligibleUsers)} />
                  <Metric label="New users" value={String(selectedStats.newUsers)} />
                  <Metric label="Existing linked" value={String(selectedStats.linkedUsers)} />
                  <Metric label="Snapshots" value={String(selectedStats.snapshots)} />
                  <Metric label="Skipped rows" value={String(selectedStats.skippedRows)} />
                  <Metric
                    label="Review status"
                    value={
                      selectedProject.platformReview === "reviewed"
                        ? "Reviewed"
                        : selectedProject.platformReview === "requested"
                          ? "Requested"
                          : "None"
                    }
                  />
                </div>

                <div className="rounded-lg border p-3 space-y-2">
                  <p className="text-xs font-medium text-foreground">Migration Scope</p>
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(selectedProject.scope).map(([key, enabled]) => (
                      <Badge
                        key={key}
                        variant={enabled ? "secondary" : "outline"}
                        className="text-[10px] capitalize"
                      >
                        {key.replace(/([A-Z])/g, " $1").trim()}: {enabled ? "on" : "off"}
                      </Badge>
                    ))}
                  </div>
                </div>

                <div className="rounded-lg border p-3 space-y-2">
                  <p className="text-xs font-medium text-foreground">Project Audit Trail</p>
                  {selectedProject.audit.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No audit entries recorded yet.</p>
                  ) : (
                    <div className="space-y-2">
                      {selectedProject.audit
                        .slice(-10)
                        .reverse()
                        .map((entry) => (
                          <div
                            key={entry.id}
                            className="border-b pb-2 last:border-b-0 last:pb-0 text-xs"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="font-medium text-foreground">{entry.action}</span>
                              <span className="shrink-0 text-[10px] text-muted-foreground tabular-nums">
                                {formatUtcDateTime(entry.at, mounted)}
                              </span>
                            </div>
                            <p className="mt-0.5 text-muted-foreground">{entry.detail}</p>
                            <p className="mt-0.5 text-[10px] text-muted-foreground">
                              Actor: {entry.actor}
                            </p>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              </SheetBody>
              <SheetFooter className="flex-wrap sm:justify-between">
                <Button variant="outline" size="sm" onClick={() => setSelectedProjectId(null)}>
                  Close
                </Button>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const tid = selectedProject.tenantId;
                      setSelectedProjectId(null);
                      navigate("tenant-detail", { id: tid });
                    }}
                  >
                    Open tenant detail <ArrowRight className="ms-1 h-3.5 w-3.5 rtl:rotate-180" />
                  </Button>
                  {canManageTenants &&
                  selectedProject.status === "completed" &&
                  selectedProject.platformReview === "requested" ? (
                    <Button
                      size="sm"
                      onClick={() => {
                        const target = selectedProject;
                        setSelectedProjectId(null);
                        setConfirmReviewProject(target);
                      }}
                    >
                      <ShieldCheck className="me-1.5 h-3.5 w-3.5" /> Mark review complete
                    </Button>
                  ) : null}
                </div>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </Page>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums">{value}</p>
    </div>
  );
}
