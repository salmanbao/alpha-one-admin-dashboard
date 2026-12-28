"use client";

/**
 * Deployments — Terra Operations Control Plane.
 * Wired to `deployments-store.ts` with zero mock delay.
 * Supports Environment filter, Promote (`staging`/`canary`/`production`),
 * Canary Traffic % adjuster (5/25/50/100%) + Abort Canary, Release Diff modal,
 * 12-service breakdown synced to `state.currentVersion` with Restart Service,
 * reactive `selectedVersion` inspector Sheet, two-operator Rollback with
 * `beforeState`/`afterState`/`onApprovalInitiated`, DataTable, and audited CSV export.
 */

import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpRight,
  CheckCircle2,
  Container,
  Download,
  ExternalLink,
  GitBranch,
  GitCommit,
  GitCompare,
  Lock,
  MoreHorizontal,
  PauseCircle,
  RotateCcw,
  Sparkles,
  Square,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { DrawerCopyButton } from "@/components/platform/drawer-parts";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { can } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import {
  useDeploymentsState,
  promoteDeployment,
  updateCanaryTraffic,
  abortCanary,
  restartService,
  type Deployment,
  type DeploymentEnvironment,
  type DeploymentServiceStatus,
} from "@/lib/platform/deployments-store";
import { cn } from "@/lib/utils";

const CANARY_STEPS = [5, 25, 50, 100] as const;

function formatTimestamp(iso?: string): string {
  if (!iso) return "—";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return new Date(ms).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function serviceIcon(status: DeploymentServiceStatus["status"]) {
  if (status === "healthy") return <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />;
  if (status === "running") return <Activity className="h-4 w-4 text-sky-600 dark:text-sky-400" />;
  if (status === "degraded") return <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />;
  return <PauseCircle className="h-4 w-4 text-muted-foreground" />;
}

function serviceBadgeClass(status: DeploymentServiceStatus["status"]): string {
  if (status === "healthy") {
    return "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400";
  }
  if (status === "running") {
    return "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-400";
  }
  if (status === "degraded") {
    return "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300";
  }
  return "border-border bg-muted text-muted-foreground";
}

function deploymentEnv(d: Deployment): DeploymentEnvironment {
  if (d.environment) return d.environment;
  if (d.status === "canary") return "canary";
  if (d.status === "staging") return "staging";
  return "production";
}

export function DeploymentsPage() {
  const { user, navigate } = usePlatform();
  const state = useDeploymentsState();

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage = !isReadOnly && can(["*", "platform.infra.manage"], user);

  const [envFilter, setEnvFilter] = useState<"all" | DeploymentEnvironment>("all");
  const [selectedVersion, setSelectedVersion] = useState<string | null>(null);

  // Release diff modal
  const [diffOpen, setDiffOpen] = useState(false);
  const [diffLeft, setDiffLeft] = useState<string>("");
  const [diffRight, setDiffRight] = useState<string>("");

  // Sensitive action targets (never nested)
  const [rollbackTarget, setRollbackTarget] = useState<Deployment | null>(null);
  const [promoteProdTarget, setPromoteProdTarget] = useState<Deployment | null>(null);
  const [abortCanaryTarget, setAbortCanaryTarget] = useState<Deployment | null>(null);
  const [restartTarget, setRestartTarget] = useState<DeploymentServiceStatus | null>(null);

  const deployments = state.deployments;
  const current = useMemo(
    () => deployments.find((d) => d.version === state.currentVersion) ?? deployments.find((d) => d.isCurrent),
    [deployments, state.currentVersion],
  );
  const activeCanary = useMemo(
    () => deployments.find((d) => d.status === "canary"),
    [deployments],
  );
  const inspectedDeployment = useMemo(
    () => (selectedVersion ? deployments.find((d) => d.version === selectedVersion) ?? null : null),
    [deployments, selectedVersion],
  );

  const filteredDeployments = useMemo(() => {
    if (envFilter === "all") return deployments;
    return deployments.filter((d) => deploymentEnv(d) === envFilter);
  }, [deployments, envFilter]);

  const serviceStats = useMemo(() => {
    const total = state.serviceStatuses.length;
    const healthy = state.serviceStatuses.filter((s) => s.status === "healthy" || s.status === "running").length;
    const degraded = state.serviceStatuses.filter((s) => s.status === "degraded").length;
    const paused = state.serviceStatuses.filter((s) => s.status === "paused").length;
    return { total, healthy, degraded, paused };
  }, [state.serviceStatuses]);

  const openDiffModal = (presetVersion?: string) => {
    const right = presetVersion ?? state.currentVersion;
    const fallbackLeft =
      deployments.find((d) => d.version !== right && d.status === "canary")?.version ??
      deployments.find((d) => d.version !== right)?.version ??
      right;
    setDiffLeft(fallbackLeft);
    setDiffRight(right);
    setSelectedVersion(null);
    setDiffOpen(true);
  };

  const diffLeftObj = deployments.find((d) => d.version === diffLeft);
  const diffRightObj = deployments.find((d) => d.version === diffRight);

  const handleExportCsv = () => {
    const filename = `deployments-${new Date().toISOString().slice(0, 10)}.csv`;
    recordAudit({
      actor: user.name,
      action: "platform.deployments_exported",
      target: "deployments",
      severity: "info",
      detail: `Exported ${filteredDeployments.length} deployment records to ${filename}.`,
    });
    exportToCsv(
      filteredDeployments,
      [
        { key: "version", header: "Version", value: (d) => d.version },
        { key: "environment", header: "Environment", value: (d) => deploymentEnv(d) },
        { key: "status", header: "Status", value: (d) => d.status },
        { key: "canaryPct", header: "Canary %", value: (d) => d.canaryPct ?? 0 },
        { key: "commit", header: "Git Commit", value: (d) => d.commit },
        { key: "digest", header: "Image Digest", value: (d) => d.digest },
        { key: "services", header: "Services", value: (d) => d.services },
        { key: "schemaMigration", header: "Schema Migration", value: (d) => (d.schemaMigration ? "Yes" : "No") },
        { key: "deployedBy", header: "Deployed By", value: (d) => d.deployedBy ?? "—" },
        { key: "timestamp", header: "Timestamp", value: (d) => d.deployedAtIso ?? d.timestamp },
      ],
      filename,
    );
  };

  const handlePromoteNonProd = (d: Deployment, targetEnv: "staging" | "canary") => {
    const res = promoteDeployment(d.version, targetEnv, user.name);
    if (!res.ok) {
      toast({ title: "Promotion failed", description: res.error, variant: "destructive" });
      return;
    }
    toast({
      title: `Promoted ${d.version} to ${targetEnv}`,
      description: targetEnv === "canary" ? "Canary traffic ramp initialized." : "Release staged in staging cluster.",
    });
  };

  const handleCanaryStep = (d: Deployment, pct: number) => {
    if (pct === 100) {
      setSelectedVersion(null);
      setPromoteProdTarget(d);
      return;
    }
    const res = updateCanaryTraffic(d.version, pct, user.name);
    if (!res.ok) {
      toast({ title: "Traffic update failed", description: res.error, variant: "destructive" });
      return;
    }
    toast({
      title: `Canary traffic set to ${pct}%`,
      description: `${d.version} now serving ${pct}% of eligible production traffic.`,
    });
  };

  const envCounts: Record<"all" | DeploymentEnvironment, number> = useMemo(
    () => ({
      all: deployments.length,
      production: deployments.filter((d) => deploymentEnv(d) === "production").length,
      canary: deployments.filter((d) => deploymentEnv(d) === "canary").length,
      staging: deployments.filter((d) => deploymentEnv(d) === "staging").length,
    }),
    [deployments],
  );

  const columns: Column<Deployment>[] = [
    {
      key: "version",
      header: "Release",
      sortValue: (d) => d.version,
      cell: (d) => (
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-sm font-semibold tabular-nums text-foreground">
              {d.version}
            </span>
            {d.version === state.currentVersion ? (
              <Badge
                variant="outline"
                className="border-emerald-500/30 bg-emerald-500/10 text-[10px] text-emerald-700 dark:text-emerald-400"
              >
                CURRENT
              </Badge>
            ) : null}
            {d.schemaMigration ? (
              <Badge variant="outline" className="text-[10px]">
                Migration
              </Badge>
            ) : null}
          </div>
          <p className="text-[11px] text-muted-foreground">
            {d.deployedBy ?? "Release Bot"} · {formatTimestamp(d.deployedAtIso ?? d.timestamp)}
          </p>
        </div>
      ),
    },
    {
      key: "env",
      header: "Environment",
      sortValue: (d) => deploymentEnv(d),
      cell: (d) => {
        const env = deploymentEnv(d);
        return (
          <div className="space-y-0.5">
            <Badge variant="outline" className="text-[10px] capitalize">
              {env}
            </Badge>
            {env === "canary" ? (
              <p className="font-mono text-[11px] text-amber-700 dark:text-amber-400 tabular-nums">
                {d.canaryPct ?? 0}% traffic
              </p>
            ) : null}
          </div>
        );
      },
    },
    {
      key: "status",
      header: "Status",
      sortValue: (d) => d.status,
      cell: (d) => (
        <Badge
          variant="outline"
          className={cn(
            "text-[10px] uppercase",
            d.status === "production" &&
              "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
            d.status === "canary" &&
              "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-400",
            d.status === "staging" && "border-border bg-muted text-muted-foreground",
            d.status === "rollback" &&
              "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300",
            d.status === "failed" &&
              "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-400",
          )}
        >
          {d.status}
        </Badge>
      ),
    },
    {
      key: "commit",
      header: "Commit & Digest",
      sortValue: (d) => d.commit,
      cell: (d) => (
        <div className="font-mono text-[11px]">
          <div className="flex items-center gap-1 text-foreground">
            <GitCommit className="h-3 w-3 text-muted-foreground" />
            {d.commit}
          </div>
          <div className="text-muted-foreground">{d.digest}</div>
        </div>
      ),
    },
    {
      key: "services",
      header: "Services",
      numeric: true,
      sortValue: (d) => d.services,
      cell: (d) => <span className="font-mono text-xs tabular-nums text-foreground">{d.services}</span>,
    },
    {
      key: "actions",
      header: "Actions",
      className: "text-end",
      cell: (d) => {
        const isCurrent = d.version === state.currentVersion;
        return (
          <div
            className="flex items-center justify-end gap-1"
            onClick={(e) => e.stopPropagation()}
          >
            {canManage && !isCurrent && d.status !== "failed" ? (
              <Button
                size="sm"
                variant="outline"
                className="h-7 gap-1 px-2 text-[11px] whitespace-nowrap"
                onClick={() => {
                  setSelectedVersion(null);
                  setRollbackTarget(d);
                }}
              >
                <ArrowDownCircle className="h-3 w-3" /> Rollback
              </Button>
            ) : null}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 w-7 p-0"
                  aria-label={`More actions for ${d.version}`}
                >
                  <MoreHorizontal className="h-3.5 w-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuItem onClick={() => setSelectedVersion(d.version)}>
                  <ExternalLink className="me-2 h-3.5 w-3.5" /> Inspect Release
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => openDiffModal(d.version)}>
                  <GitCompare className="me-2 h-3.5 w-3.5" /> Compare Diff
                </DropdownMenuItem>
                {canManage && d.status !== "failed" ? (
                  <>
                    <DropdownMenuSeparator />
                    {deploymentEnv(d) === "staging" ? (
                      <DropdownMenuItem onClick={() => handlePromoteNonProd(d, "canary")}>
                        <ArrowUpRight className="me-2 h-3.5 w-3.5" /> Promote to Canary
                      </DropdownMenuItem>
                    ) : null}
                    {!isCurrent ? (
                      <DropdownMenuItem
                        onClick={() => {
                          setSelectedVersion(null);
                          setPromoteProdTarget(d);
                        }}
                      >
                        <ArrowUpRight className="me-2 h-3.5 w-3.5" /> Promote to Production
                      </DropdownMenuItem>
                    ) : null}
                    {d.status === "canary" ? (
                      <DropdownMenuItem
                        className="text-destructive focus:text-destructive"
                        onClick={() => {
                          setSelectedVersion(null);
                          setAbortCanaryTarget(d);
                        }}
                      >
                        <Square className="me-2 h-3.5 w-3.5" /> Abort Canary
                      </DropdownMenuItem>
                    ) : null}
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        );
      },
    },
  ];

  return (
    <Page className="gap-5">
      <PageContent className="gap-5">
        {/* ══ Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  serviceStats.degraded > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    serviceStats.degraded > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {state.currentVersion} live
                {activeCanary ? ` · canary ${activeCanary.version} (${activeCanary.canaryPct ?? 0}%)` : ""}
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Deployments &amp; Rollback Control
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Production release lineage, progressive canary traffic controls, 12-service version matrix, and two-operator rollback safety.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => openDiffModal()}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <GitCompare className="h-3.5 w-3.5" /> Release Diff
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" /> Ask Copilot
            </Button>
          </div>
        </header>

        {/* ══ 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Deployment metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Active Production</span>
              <GitBranch className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div className="mt-2">
              <p className="font-mono text-2xl font-semibold tabular-nums text-foreground">
                {state.currentVersion}
              </p>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                Commit {current?.commit ?? "—"} · {formatTimestamp(current?.deployedAtIso ?? current?.timestamp)}
              </p>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Active Canary Traffic</span>
              <Activity className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
            </div>
            <div className="mt-2">
              <p className="text-2xl font-semibold tabular-nums text-foreground">
                {activeCanary ? `${activeCanary.canaryPct ?? 0}%` : "0%"}
              </p>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {activeCanary ? `${activeCanary.version} (${activeCanary.commit})` : "No active canary rollout"}
              </p>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Healthy Services</span>
              <Container className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <div className="mt-2">
              <p className="text-2xl font-semibold tabular-nums text-foreground">
                {serviceStats.healthy}/{serviceStats.total}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                {serviceStats.degraded} degraded · {serviceStats.paused} paused
              </p>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Tracked Releases</span>
              <ArrowDownCircle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            </div>
            <div className="mt-2">
              <p className="text-2xl font-semibold tabular-nums text-foreground">{deployments.length}</p>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {state.lastRollbackTo ? `Last rollback: ${state.lastRollbackTo}` : "No recent rollback"}
              </p>
            </div>
          </div>
        </section>

        {/* ══ Active Canary Traffic Controller ══ */}
        {activeCanary ? (
          <Card className="border-sky-500/30 bg-sky-500/[0.04]">
            <CardContent className="flex flex-col gap-3 py-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant="outline"
                    className="border-sky-500/40 bg-sky-500/10 text-[10px] text-sky-700 dark:text-sky-400"
                  >
                    ACTIVE CANARY
                  </Badge>
                  <span className="font-mono text-sm font-semibold text-foreground">
                    {activeCanary.version}
                  </span>
                  <span className="font-mono text-xs text-muted-foreground tabular-nums">
                    ({activeCanary.canaryPct ?? 0}% traffic)
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {activeCanary.releaseNotes ?? "Progressive rollout active across production ingress."}
                </p>
              </div>
              {canManage ? (
                <div className="flex flex-wrap items-center gap-1.5 lg:shrink-0">
                  {CANARY_STEPS.map((pct) => (
                    <Button
                      key={pct}
                      size="sm"
                      variant={activeCanary.canaryPct === pct ? "default" : "outline"}
                      className="h-7 px-2.5 font-mono text-[11px] tabular-nums"
                      onClick={() => handleCanaryStep(activeCanary, pct)}
                    >
                      {pct}%
                    </Button>
                  ))}
                  <Button
                    size="sm"
                    variant="destructive"
                    className="ms-1 h-7 gap-1 px-2.5 text-[11px]"
                    onClick={() => setAbortCanaryTarget(activeCanary)}
                  >
                    <Square className="h-3 w-3" /> Abort
                  </Button>
                </div>
              ) : null}
            </CardContent>
          </Card>
        ) : null}

        {/* ══ Deployment History DataTable ══ */}
        <Card className="border-border/80">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Release &amp; Rollback History</CardTitle>
            <CardDescription>
              Filter by environment, compare image digests, promote staged builds, or initiate a two-operator rollback.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <DataTable
              columns={columns}
              data={filteredDeployments}
              rowKey={(d) => d.version}
              onRowClick={(d) => setSelectedVersion(d.version)}
              searchPlaceholder="Search version, commit, digest, or author…"
              searchableText={(d) =>
                `${d.version} ${d.commit} ${d.digest} ${d.status} ${deploymentEnv(d)} ${d.deployedBy ?? ""} ${d.releaseNotes ?? ""}`
              }
              pageSize={10}
              toolbar={
                <div className="flex flex-wrap items-center gap-1.5">
                  {(["all", "production", "canary", "staging"] as const).map((env) => (
                    <Button
                      key={env}
                      size="sm"
                      variant={envFilter === env ? "default" : "outline"}
                      onClick={() => setEnvFilter(env)}
                      className="h-7 px-2.5 text-xs capitalize"
                    >
                      {env}
                      <span className="ms-1 text-[11px] tabular-nums opacity-75">
                        ({envCounts[env]})
                      </span>
                    </Button>
                  ))}
                </div>
              }
            />
          </CardContent>
        </Card>

        {/* ══ 12-Service Breakdown Synced to currentVersion ══ */}
        <Card className="border-border/80">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">
                  Service-Level Breakdown ({state.serviceStatuses.length} services)
                </CardTitle>
                <CardDescription>
                  Synced live to active release <span className="font-mono font-medium text-foreground">{state.currentVersion}</span>.
                </CardDescription>
              </div>
              <Badge
                variant="outline"
                className="border-emerald-500/30 font-mono text-[10px] text-emerald-700 dark:text-emerald-400"
              >
                {state.currentVersion}
              </Badge>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
              {state.serviceStatuses.map((svc) => (
                <div
                  key={svc.id}
                  className={cn(
                    "flex items-center justify-between gap-2 rounded-lg border p-3 text-xs",
                    svc.status === "degraded"
                      ? "border-amber-500/30 bg-amber-500/[0.05]"
                      : "border-border/80 bg-card",
                  )}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    {serviceIcon(svc.status)}
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">{svc.name}</p>
                      <p className="font-mono text-[10px] text-muted-foreground tabular-nums">
                        {state.currentVersion}
                        {svc.lastRestartAt ? ` · restarted ${formatTimestamp(svc.lastRestartAt)}` : ""}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Badge
                      variant="outline"
                      className={cn("text-[10px] uppercase", serviceBadgeClass(svc.status))}
                    >
                      {svc.status}
                    </Badge>
                    {canManage ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 w-7 p-0"
                        aria-label={`Restart ${svc.name}`}
                        onClick={() => setRestartTarget(svc)}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </PageContent>

      {/* ══ Reactive Deployment Inspector Sheet ══ */}
      <Sheet open={inspectedDeployment !== null} onOpenChange={(open) => !open && setSelectedVersion(null)}>
        <SheetContent size="lg">
          {inspectedDeployment ? (
            <>
              <SheetHeader>
                <SheetTitle className="flex flex-wrap items-center gap-2 font-mono">
                  {inspectedDeployment.version}
                  {inspectedDeployment.version === state.currentVersion ? (
                    <Badge
                      variant="outline"
                      className="border-emerald-500/30 text-[10px] text-emerald-700 dark:text-emerald-400"
                    >
                      CURRENT
                    </Badge>
                  ) : null}
                  <DrawerCopyButton
                    value={inspectedDeployment.version}
                    label="Copy"
                    toastTitle="Release version copied"
                    variant="ghost"
                    className="h-6 px-1.5 text-[10px] font-sans"
                  />
                </SheetTitle>
                <SheetDescription>
                  Deployed {formatTimestamp(inspectedDeployment.deployedAtIso ?? inspectedDeployment.timestamp)} · {inspectedDeployment.status}
                </SheetDescription>
              </SheetHeader>

              <SheetBody className="space-y-4 text-xs">
                <div className="space-y-2 rounded-lg border border-border/80 bg-card p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Environment</span>
                    <span className="font-medium capitalize text-foreground">
                      {deploymentEnv(inspectedDeployment)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Canary traffic</span>
                    <span className="font-mono tabular-nums text-foreground">
                      {inspectedDeployment.canaryPct ?? 0}%
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Git commit</span>
                    <span className="font-mono font-medium text-foreground">{inspectedDeployment.commit}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Image digest</span>
                    <span className="font-mono font-medium text-foreground">{inspectedDeployment.digest}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Services bundled</span>
                    <span className="font-medium tabular-nums text-foreground">{inspectedDeployment.services}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Schema migration</span>
                    <span className="font-medium text-foreground">
                      {inspectedDeployment.schemaMigration ? "Included" : "None"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Deployed by</span>
                    <span className="font-medium text-foreground">{inspectedDeployment.deployedBy ?? "CI Release Bot"}</span>
                  </div>
                </div>

                {inspectedDeployment.releaseNotes ? (
                  <div className="rounded-lg border border-border/80 bg-muted/30 p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Release Notes
                    </p>
                    <p className="mt-1 leading-relaxed text-foreground">{inspectedDeployment.releaseNotes}</p>
                  </div>
                ) : null}
              </SheetBody>
              <SheetFooter className="flex-wrap sm:justify-between">
                <Button variant="outline" size="sm" onClick={() => setSelectedVersion(null)}>
                  Close
                </Button>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => openDiffModal(inspectedDeployment.version)}
                  >
                    <GitCompare className="me-1.5 h-3.5 w-3.5" /> Compare Diff
                  </Button>
                  {canManage && inspectedDeployment.version !== state.currentVersion && inspectedDeployment.status !== "failed" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const target = inspectedDeployment;
                        setSelectedVersion(null);
                        setRollbackTarget(target);
                      }}
                    >
                      <ArrowDownCircle className="me-1.5 h-3.5 w-3.5" />
                      Rollback
                    </Button>
                  ) : null}
                </div>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* ══ Release Diff Comparison Modal ══ */}
      <Dialog open={diffOpen} onOpenChange={setDiffOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Release Diff Comparison</DialogTitle>
            <DialogDescription>
              Inspect commit, digest, migration flag, and release notes across any two tracked versions.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Candidate / Source Release</Label>
              <Select value={diffLeft} onValueChange={setDiffLeft}>
                <SelectTrigger className="font-mono text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {deployments.map((d) => (
                    <SelectItem key={d.version} value={d.version}>
                      {d.version} ({d.status})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Baseline / Target Release</Label>
              <Select value={diffRight} onValueChange={setDiffRight}>
                <SelectTrigger className="font-mono text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {deployments.map((d) => (
                    <SelectItem key={d.version} value={d.version}>
                      {d.version} ({d.status})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {diffLeftObj && diffRightObj ? (
            <div className="space-y-2 rounded-lg border border-border/80 bg-muted/20 p-3 text-xs">
              {[
                { label: "Environment", a: deploymentEnv(diffLeftObj), b: deploymentEnv(diffRightObj) },
                { label: "Status", a: diffLeftObj.status, b: diffRightObj.status },
                { label: "Commit", a: diffLeftObj.commit, b: diffRightObj.commit, mono: true },
                { label: "Digest", a: diffLeftObj.digest, b: diffRightObj.digest, mono: true },
                { label: "Services", a: String(diffLeftObj.services), b: String(diffRightObj.services), mono: true },
                { label: "Schema Migration", a: diffLeftObj.schemaMigration ? "Yes" : "No", b: diffRightObj.schemaMigration ? "Yes" : "No" },
                { label: "Deployed By", a: diffLeftObj.deployedBy ?? "CI Bot", b: diffRightObj.deployedBy ?? "CI Bot" },
              ].map((row) => {
                const changed = row.a !== row.b;
                return (
                  <div
                    key={row.label}
                    className={cn(
                      "grid grid-cols-3 gap-2 rounded-md px-2 py-1.5",
                      changed && "bg-amber-500/10",
                    )}
                  >
                    <span className="font-medium text-muted-foreground">{row.label}</span>
                    <span className={cn("truncate text-foreground", row.mono && "font-mono tabular-nums")}>
                      {row.a}
                    </span>
                    <span className={cn("truncate text-foreground", row.mono && "font-mono tabular-nums")}>
                      {row.b}
                    </span>
                  </div>
                );
              })}
              <div className="grid grid-cols-1 gap-3 border-t border-border/70 pt-3 sm:grid-cols-2">
                <div>
                  <p className="text-[11px] font-medium text-muted-foreground">{diffLeftObj.version} notes</p>
                  <p className="mt-1 text-foreground">{diffLeftObj.releaseNotes ?? "—"}</p>
                </div>
                <div>
                  <p className="text-[11px] font-medium text-muted-foreground">{diffRightObj.version} notes</p>
                  <p className="mt-1 text-foreground">{diffRightObj.releaseNotes ?? "—"}</p>
                </div>
              </div>
            </div>
          ) : null}

          <DialogFooter>
            <Button variant="outline" onClick={() => setDiffOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ══ Two-Operator Production Rollback SensitiveActionDialog ══ */}
      <SensitiveActionDialog
        open={rollbackTarget !== null}
        onOpenChange={(open) => !open && setRollbackTarget(null)}
        actionKey="platform.rollback"
        title={`Rollback to ${rollbackTarget?.version ?? "previous version"}`}
        consequence="Production traffic will be redirected to the selected release. Active connections may momentarily recycle."
        blastRadius={[
          "All 12 production services",
          `Current active release: ${state.currentVersion}`,
          "Requires 2FA step-up and second-operator approval",
        ]}
        beforeState={{ currentVersion: state.currentVersion, environment: "production" }}
        afterState={{ currentVersion: rollbackTarget?.version, environment: "production", rollback: true }}
        approvalPayload={
          rollbackTarget
            ? {
                targetVersion: rollbackTarget.version,
                reason: `Rollback from ${state.currentVersion} to ${rollbackTarget.version}`,
              }
            : undefined
        }
        confirmPhrase="Rollback"
        requireReason
        twoOperator
        onExecute={() => setRollbackTarget(null)}
        onApprovalInitiated={(request) => {
          setRollbackTarget(null);
          toast({
            title: "Rollback approval requested",
            description: `${request.actionLabel} — awaiting second operator sign-off.`,
          });
        }}
      />

      {/* ══ Promote to Production SensitiveActionDialog ══ */}
      <SensitiveActionDialog
        open={promoteProdTarget !== null}
        onOpenChange={(open) => !open && setPromoteProdTarget(null)}
        actionKey="platform.promote"
        title={`Promote ${promoteProdTarget?.version ?? ""} to Production (100%)`}
        consequence="Shifts 100% of production traffic onto this release across all services."
        blastRadius={[
          `Replaces current version ${state.currentVersion}`,
          promoteProdTarget?.schemaMigration ? "Includes database schema migration" : "No schema migration",
        ]}
        beforeState={{ currentVersion: state.currentVersion, canaryPct: promoteProdTarget?.canaryPct ?? 0 }}
        afterState={{ currentVersion: promoteProdTarget?.version, canaryPct: 100, environment: "production" }}
        requireReason
        onExecute={(reason) => {
          if (!promoteProdTarget) return;
          const res = promoteDeployment(promoteProdTarget.version, "production", user.name, reason);
          if (!res.ok) {
            toast({ title: "Promotion failed", description: res.error, variant: "destructive" });
            return;
          }
          toast({
            title: `${promoteProdTarget.version} promoted to production`,
            description: `Active fleet version is now ${promoteProdTarget.version} (100% traffic).`,
          });
          setPromoteProdTarget(null);
        }}
      />

      {/* ══ Abort Canary SensitiveActionDialog ══ */}
      <SensitiveActionDialog
        open={abortCanaryTarget !== null}
        onOpenChange={(open) => !open && setAbortCanaryTarget(null)}
        actionKey="platform.canary_abort"
        title={`Abort canary ${abortCanaryTarget?.version ?? ""}`}
        consequence="Drains canary traffic immediately to 0% and demotes the release back to staging rollback status."
        blastRadius={[
          `Current canary share: ${abortCanaryTarget?.canaryPct ?? 0}%`,
          `Production remains on ${state.currentVersion}`,
        ]}
        beforeState={{ version: abortCanaryTarget?.version, canaryPct: abortCanaryTarget?.canaryPct ?? 0, status: "canary" }}
        afterState={{ version: abortCanaryTarget?.version, canaryPct: 0, status: "rollback" }}
        requireReason
        onExecute={(reason) => {
          if (!abortCanaryTarget) return;
          abortCanary(abortCanaryTarget.version, user.name, reason);
          toast({
            title: `Canary ${abortCanaryTarget.version} aborted`,
            description: "Traffic drained to 0%. Production remains healthy on current version.",
          });
          setAbortCanaryTarget(null);
        }}
      />

      {/* ══ Restart Service SensitiveActionDialog ══ */}
      <SensitiveActionDialog
        open={restartTarget !== null}
        onOpenChange={(open) => !open && setRestartTarget(null)}
        actionKey="platform.service_restart"
        title={`Restart ${restartTarget?.name ?? "service"}`}
        consequence={`Performs a rolling restart of ${restartTarget?.name ?? "the selected service"} on ${state.currentVersion}.`}
        blastRadius={[`Service ID: ${restartTarget?.id ?? "—"}`, `Release: ${state.currentVersion}`]}
        beforeState={restartTarget ? { service: restartTarget.id, status: restartTarget.status } : undefined}
        afterState={restartTarget ? { service: restartTarget.id, status: "healthy" } : undefined}
        requireReason
        onExecute={() => {
          if (!restartTarget) return;
          restartService(restartTarget.id, user.name);
          toast({
            title: `Restarted ${restartTarget.name}`,
            description: `Rolling restart completed cleanly on ${state.currentVersion}.`,
          });
          setRestartTarget(null);
        }}
      />
    </Page>
  );
}
