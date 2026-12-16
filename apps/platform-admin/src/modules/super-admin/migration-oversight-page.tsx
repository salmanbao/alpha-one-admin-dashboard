"use client";

import { useMemo } from "react";
import { History, ShieldCheck, Timer, Users } from "lucide-react";
import {
  updateTenantMigration,
  useTenantMigrations,
  type TenantMigration,
} from "@pfaas/platform-core";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "@/hooks/use-toast";

function hasUnresolvedIssues(
  row: TenantMigration["rows"][number],
  rows: TenantMigration["rows"],
): boolean {
  return row.issues.some(
    (issue) => {
      if (row.action === "link" && row.targetUserId && issue.includes("already belongs")) return false;
      if (issue.includes("Legacy account ID is duplicated")) {
        return rows.some(
          (other) =>
            other.id !== row.id &&
            other.action !== "skip" &&
            other.accountId.toLowerCase() === row.accountId.toLowerCase(),
        );
      }
      return true;
    },
  );
}

export function MigrationOversightPage() {
  const { user } = usePlatform();
  const projects = useTenantMigrations();
  const ordered = useMemo(
    () => [...projects].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [projects],
  );
  const active = ordered.filter((project) => project.status === "running" || project.status === "paused").length;
  const completed = ordered.filter((project) => project.status === "completed").length;
  const reviewQueue = ordered.filter(
    (project) => project.status === "completed" && project.platformReview === "requested",
  ).length;

  const review = (migrationId: string) => {
    try {
      updateTenantMigration(migrationId, (project) => ({
        ...project,
        platformReview: "reviewed",
        audit: [
          ...project.audit,
          {
            id: `${project.id}-platform-review-${Date.now().toString(36)}`,
            at: new Date().toISOString(),
            actor: user?.name ?? "Platform operator",
            action: "Platform migration review completed",
            detail: "Platform team verified the demo migration summary and reconciliation.",
          },
        ],
      }));
      toast({ title: "Platform review recorded", description: "The tenant can see the review update in its migration workspace." });
    } catch (error) {
      toast({
        title: "Review could not be saved",
        description: error instanceof Error ? error.message : "The browser could not persist demo state.",
        variant: "destructive",
      });
    }
  };

  return (
    <Page>
      <PageHeader
        title="Migration oversight"
        description="Monitor tenant migration readiness and review reconciliation summaries without exposing trader-level data."
        icon={History}
      />
      <PageContent className="space-y-5">
        <div className="grid gap-3 md:grid-cols-3">
          <MetricCard label="Active cutovers" value={String(active)} icon={Timer} />
          <MetricCard label="Completed migrations" value={String(completed)} icon={Users} />
          <MetricCard label="Platform review queue" value={String(reviewQueue)} icon={ShieldCheck} />
        </div>
        <div className="flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-50/60 p-4 text-sm dark:bg-amber-950/20">
          <History className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
          <div>
            <p className="font-semibold">Demo transport only</p>
            <p className="text-muted-foreground">
              This view reads the shared browser demo store. It is not a production migration queue or provider integration. Only aggregate project metadata is shown; trader names, emails, and source rows are intentionally omitted.
            </p>
          </div>
        </div>

        {ordered.length === 0 ? (
          <Card><CardContent className="py-12 text-center text-sm text-muted-foreground">No tenant migration projects have been created.</CardContent></Card>
        ) : (
          <div className="grid gap-4">
            {ordered.map((project) => {
              const eligibleRows = project.rows.filter(
                (row) => row.action !== "skip" && !hasUnresolvedIssues(row, project.rows),
              );
              const uniqueUsers = new Set(eligibleRows.map((row) => row.email.toLowerCase())).size;
              const newUsers = new Set(
                eligibleRows.filter((row) => row.action === "include").map((row) => row.email.toLowerCase()),
              ).size;
              const linkedUsers = new Set(
                eligibleRows.filter((row) => row.action === "link").map((row) => row.email.toLowerCase()),
              ).size;
              const snapshots = project.scope.accountSnapshots
                ? eligibleRows.filter((row) => row.accountId).length
                : 0;
              return (
                <Card key={project.id}>
                  <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
                    <div className="space-y-1">
                      <CardTitle className="text-base">{project.name}</CardTitle>
                      <p className="text-sm text-muted-foreground">{project.tenantName} · {project.sourceProvider}</p>
                    </div>
                    <StatusBadge tone={project.status === "completed" ? "success" : project.status === "running" ? "warning" : project.status === "rolled-back" ? "danger" : "muted"}>
                      {project.status.replace("-", " ")}
                    </StatusBadge>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid gap-3 sm:grid-cols-5">
                      <Metric label="Eligible users" value={String(project.reconciliation?.sourceUsers ?? uniqueUsers)} />
                      <Metric label="New users" value={String(project.reconciliation?.importedUsers ?? newUsers)} />
                      <Metric label="Existing users linked" value={String(project.reconciliation?.linkedUsers ?? linkedUsers)} />
                      <Metric label="Read-only snapshots" value={String(project.reconciliation?.accountSnapshots ?? snapshots)} />
                      <Metric label="Skipped rows" value={String(project.reconciliation?.skippedRows ?? project.rows.filter((row) => row.action === "skip" || hasUnresolvedIssues(row, project.rows)).length)} />
                      <Metric label="Progress" value={`${project.progressPct}%`} />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span>Last updated {new Date(project.updatedAt).toLocaleString()}</span>
                        <Badge variant={project.platformReview === "reviewed" ? "default" : project.platformReview === "requested" ? "secondary" : "outline"}>
                          {project.platformReview === "reviewed" ? "Platform reviewed" : project.platformReview === "requested" ? "Review requested" : "No review requested"}
                        </Badge>
                      </div>
                      {project.status === "completed" && project.platformReview === "requested" && (
                        <Button size="sm" onClick={() => review(project.id)}>
                          <ShieldCheck className="mr-2 h-4 w-4" /> Mark review complete
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </PageContent>
    </Page>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-semibold">{value}</p>
    </div>
  );
}
