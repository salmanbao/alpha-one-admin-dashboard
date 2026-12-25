"use client";

/**
 * Adoption Funnel Page — Terra Operations Control Plane.
 *
 * Per-tenant funnel from invited → trial → onboarding → active → engaged,
 * with stage drop-off reasons, module enablement progress, CSV export,
 * URL-synced DataTable search, and confirmed Saved Views.
 */

import { useMemo, useState, useEffect } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { Page, PageContent, MetricCard } from "@/components/platform/page";
import { BarSeries } from "@/components/platform/charts";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DataTable, type Column, type TableState } from "@/components/platform/data-table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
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
  Users,
  Filter,
  Funnel,
  BarChart2,
  AlertTriangle,
  CheckCircle2,
  Zap,
  Plus,
  Trash2,
  ArrowRight,
  RotateCcw,
  Sparkles,
  Lock,
  X,
} from "lucide-react";
import { useSavedViews, type SavedView } from "@/lib/platform/saved-views";
import {
  tenantHealthScore,
  tenantForecast,
  type ChurnRisk,
  type Health,
} from "@/lib/platform/tenant-health";
import { readRuns, type OnboardingRun } from "@/lib/platform/onboarding-runs-store";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { EmptyState, PageAsyncBoundary } from "@/components/platform/guards";
import {
  funnelStageOf,
  funnelSummaries,
  ENGAGED_MODULE_THRESHOLD,
} from "@/lib/platform/adoption-stages";
import { PromptDialog } from "@/components/platform/prompt-dialog";
import { cn } from "@/lib/utils";

interface TenantAdoptionRow {
  id: string;
  tenant: string;
  tenantId: string;
  currentStage: string;
  daysInStage: number | null;
  modulesEnabled: number;
  targetModules: number;
  enablementVelocity: number | "—";
  healthScore: number;
  healthBand: Health;
  churnRisk: ChurnRisk;
  topChurnDriver?: string;
  lastActivity: string | undefined;
}

const CHURN_SEVERITY_RANK: Record<ChurnRisk, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

const STAGE_BAR_COLORS: string[] = [
  "var(--chart-1)",
  "var(--chart-5)",
  "var(--chart-4)",
  "var(--chart-2)",
  "var(--chart-3)",
];

function formatUtcDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toISOString().slice(0, 10);
}

export function AdoptionFunnelPage() {
  const { user, router, navigate } = usePlatform();
  const tenants = useTenants();
  const { views, saveView, deleteView } = useSavedViews("adoption-funnel", user?.id ?? "anon");

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnlyRole = roleProfile.accessLevel === "Read-only review";
  const canCreateTenant = !isReadOnlyRole && can("platform.tenants.create", user);

  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [viewToDelete, setViewToDelete] = useState<SavedView | null>(null);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [tableState, setTableState] = useState<Omit<TableState, "search">>({
    sortKey: null,
    sortDir: "asc",
    page: 1,
    pageSize: 10,
  });

  const stageParam = router.params.stage || "";
  const riskParam = router.params.risk || "";
  const searchParam = router.params.search || "";

  const tenantRoster = useMemo(
    () => tenants.filter((t) => t.id !== "platform"),
    [tenants],
  );

  const { data: hydrated, loading, error, retry } = useAsyncMock(
    () => mockAsync(() => true, { delayMs: 250 }),
    [],
  );
  const [onboardingRuns, setOnboardingRuns] = useState<OnboardingRun[]>([]);

  useEffect(() => {
    setNowMs(Date.now());
    try {
      setOnboardingRuns(readRuns());
    } catch {
      setOnboardingRuns([]);
    }
  }, []);

  const updateFilterParam = (key: "stage" | "risk" | "search", value: string) => {
    const next = { ...router.params };
    if (!value || value === "all") {
      delete next[key];
    } else {
      next[key] = value;
    }
    delete next.page;
    setTableState((prev) => ({ ...prev, page: 1 }));
    navigate("adoption-funnel", next, { replace: true });
  };

  const clearAllFilters = () => {
    setTableState((prev) => ({ ...prev, page: 1 }));
    navigate("adoption-funnel", {}, { replace: true });
  };

  const stages = useMemo(() => {
    const runsConverted = onboardingRuns.map((run) => ({
      stamps: run.stamps,
      tenantId: run.tenantId,
    }));
    return funnelSummaries(tenantRoster, runsConverted);
  }, [tenantRoster, onboardingRuns]);

  const allAdoptionRows = useMemo((): TenantAdoptionRow[] => {
    return tenantRoster.map((t) => {
      const health = tenantHealthScore(t);
      const forecast = tenantForecast(t);
      const currentStage = funnelStageOf(t);

      let daysInStage: number | null = null;
      if (nowMs !== null) {
        const refIso =
          t.statusHistory && t.statusHistory.length > 0
            ? t.statusHistory[t.statusHistory.length - 1].at
            : t.createdAt;
        const refTime = new Date(refIso).getTime();
        daysInStage = Number.isNaN(refTime)
          ? 0
          : Math.max(0, Math.floor((nowMs - refTime) / 86_400_000));
      }

      const monthsLive = daysInStage !== null ? Math.max(1, daysInStage / 30) : 1;
      const enablementVelocity: number | "—" =
        daysInStage !== null &&
        (t.status === "active" || t.status === "trial" || t.status === "onboarding")
          ? Number((t.enabledModules.length / monthsLive).toFixed(1))
          : "—";

      return {
        id: `adopt-${t.id}`,
        tenant: t.name,
        tenantId: t.id,
        currentStage,
        daysInStage,
        modulesEnabled: t.enabledModules.length,
        targetModules: ENGAGED_MODULE_THRESHOLD,
        enablementVelocity,
        healthScore: health.score,
        healthBand: health.band,
        churnRisk: forecast.churnRisk,
        topChurnDriver: forecast.churnDrivers?.[0],
        lastActivity: t.liveAt,
      };
    });
  }, [tenantRoster, nowMs]);

  const adoptionRows = useMemo(() => {
    let rows = allAdoptionRows;
    if (stageParam) {
      rows = rows.filter((r) => r.currentStage === stageParam);
    }
    if (riskParam) {
      rows = rows.filter((r) => r.churnRisk === riskParam);
    }
    if (searchParam) {
      const search = searchParam.toLowerCase();
      rows = rows.filter(
        (r) =>
          r.tenant.toLowerCase().includes(search) ||
          r.currentStage.toLowerCase().includes(search) ||
          r.churnRisk.toLowerCase().includes(search) ||
          (r.topChurnDriver?.toLowerCase().includes(search) ?? false),
      );
    }
    return rows;
  }, [allAdoptionRows, stageParam, riskParam, searchParam]);

  // All 4 KPIs aligned to the exact same fleet scope (allAdoptionRows)
  const stats = useMemo(() => {
    const engagedCount = allAdoptionRows.filter((r) => r.currentStage === "engaged").length;
    const stalledCount = allAdoptionRows.filter(
      (r) => r.daysInStage !== null && r.daysInStage > 30 && r.currentStage !== "engaged",
    ).length;
    const withVelocity = allAdoptionRows.filter(
      (r) =>
        (r.currentStage === "active" || r.currentStage === "engaged") &&
        typeof r.enablementVelocity === "number",
    );
    const avgVelocity =
      withVelocity.length > 0
        ? withVelocity.reduce(
            (s, r) => s + (typeof r.enablementVelocity === "number" ? r.enablementVelocity : 0),
            0,
          ) / withVelocity.length
        : 0;

    return {
      totalTenants: allAdoptionRows.length,
      engagedCount,
      stalledCount,
      avgVelocity,
      highRiskCount: allAdoptionRows.filter((r) => r.churnRisk === "high").length,
    };
  }, [allAdoptionRows]);

  const hasActiveFilters = Boolean(stageParam || riskParam || searchParam);

  const postureTone: "success" | "warning" | "danger" =
    stats.highRiskCount > 0 ? "danger" : stats.stalledCount > 0 ? "warning" : "success";
  const postureLabel =
    stats.highRiskCount > 0
      ? `${stats.highRiskCount} high churn risk`
      : stats.stalledCount > 0
        ? `${stats.stalledCount} stalled >30d`
        : "Funnel healthy";

  const columns: Column<TenantAdoptionRow>[] = [
    {
      key: "tenant",
      header: "Tenant",
      cell: (r) => (
        <button
          type="button"
          className="flex items-center gap-2 text-start transition-colors hover:text-primary"
          onClick={(e) => {
            e.stopPropagation();
            navigate("tenant-detail", { id: r.tenantId });
          }}
        >
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10">
            <span className="text-xs font-medium text-primary">
              {r.tenant.charAt(0).toUpperCase()}
            </span>
          </span>
          <span className="font-medium underline-offset-2 hover:underline">{r.tenant}</span>
        </button>
      ),
      sortValue: (r) => r.tenant,
    },
    {
      key: "currentStage",
      header: "Stage",
      cell: (r) => (
        <Badge variant="outline" className="text-[11px] capitalize">
          {r.currentStage.replace(/_/g, " ")}
        </Badge>
      ),
      sortValue: (r) => r.currentStage,
    },
    {
      key: "daysInStage",
      header: "Days in Status",
      numeric: true,
      cell: (r) => (
        <span className="text-sm tabular-nums">
          {r.daysInStage === null ? "—" : r.daysInStage}
        </span>
      ),
      sortValue: (r) => r.daysInStage ?? -1,
    },
    {
      key: "modulesEnabled",
      header: "Modules",
      cell: (r) => (
        <div className="flex items-center gap-1 tabular-nums">
          <span className="font-semibold">{r.modulesEnabled}</span>
          <span className="text-xs text-muted-foreground">/ {r.targetModules}</span>
          {r.modulesEnabled >= r.targetModules ? (
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          ) : null}
        </div>
      ),
      sortValue: (r) => r.modulesEnabled,
    },
    {
      key: "enablementVelocity",
      header: "Velocity (mod/mo)",
      numeric: true,
      cell: (r) => (
        <span className="text-sm font-medium tabular-nums">
          {r.enablementVelocity === "—" ? "—" : r.enablementVelocity}
        </span>
      ),
      sortValue: (r) => (r.enablementVelocity === "—" ? -1 : r.enablementVelocity),
    },
    {
      key: "healthScore",
      header: "Health",
      numeric: true,
      cell: (r) => (
        <Badge
          variant="outline"
          className={cn(
            "text-[11px] font-bold tabular-nums",
            r.healthBand === "healthy"
              ? "border-emerald-500/60 text-emerald-700 dark:border-emerald-400/50 dark:text-emerald-300"
              : r.healthBand === "watch"
                ? "border-amber-500/60 text-amber-700 dark:border-amber-400/50 dark:text-amber-300"
                : "border-rose-500/60 text-rose-700 dark:border-rose-400/50 dark:text-rose-300",
          )}
        >
          {r.healthScore}
        </Badge>
      ),
      sortValue: (r) => r.healthScore,
    },
    {
      key: "churnRisk",
      header: "Churn Risk",
      cell: (r) => (
        <div className="flex flex-col gap-0.5">
          <Badge
            variant={
              r.churnRisk === "high"
                ? "destructive"
                : r.churnRisk === "medium"
                  ? "secondary"
                  : "default"
            }
            className="w-fit text-[11px] capitalize"
          >
            {r.churnRisk}
          </Badge>
          {r.topChurnDriver ? (
            <span className="text-[11px] text-muted-foreground" title={r.topChurnDriver}>
              {r.topChurnDriver.length > 34
                ? `${r.topChurnDriver.slice(0, 34)}…`
                : r.topChurnDriver}
            </span>
          ) : null}
        </div>
      ),
      sortValue: (r) => CHURN_SEVERITY_RANK[r.churnRisk],
    },
    {
      key: "lastActivity",
      header: "Live Since (UTC)",
      cell: (r) =>
        r.lastActivity ? (
          <span className="font-mono text-xs text-muted-foreground tabular-nums">
            {formatUtcDate(r.lastActivity)}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        ),
      sortValue: (r) => (r.lastActivity ? new Date(r.lastActivity).getTime() : 0),
    },
    {
      key: "actions",
      header: "",
      cell: (r) => (
        <Button
          size="sm"
          variant="ghost"
          className="h-7 text-xs whitespace-nowrap"
          onClick={(e) => {
            e.stopPropagation();
            navigate("tenant-detail", { id: r.tenantId, tab: "modules" });
          }}
        >
          Modules <ArrowRight className="ms-1 h-3 w-3" />
        </Button>
      ),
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
                  postureTone === "success"
                    ? "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
                    : postureTone === "warning"
                      ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      : "border-rose-600/30 bg-rose-500/10 text-rose-900 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    postureTone === "success"
                      ? "bg-emerald-600 dark:bg-emerald-400"
                      : postureTone === "warning"
                        ? "bg-amber-600 dark:bg-amber-400"
                        : "bg-rose-600 dark:bg-rose-400",
                  )}
                />
                {postureLabel}
              </span>
              <span className="font-mono text-[11px] text-muted-foreground">
                {stats.totalTenants} firms tracked
              </span>
              {!canCreateTenant ? (
                <Badge variant="outline" className="gap-1 text-[11px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Adoption Funnel
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Tenant module adoption drill-down: invited → engaged conversion, enablement velocity, and drop-off analysis.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("tenant-health")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              Tenant Health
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
            {canCreateTenant ? (
              <Button
                size="sm"
                onClick={() => navigate("create-tenant")}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Create Tenant
              </Button>
            ) : null}
          </div>
        </header>

        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading adoption data…"
        >
          <div className="space-y-5">
            {/* ══ 4-col Top KPI Strip (aligned to fleet scope) ══ */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <MetricCard
                label="Total Tenants"
                value={stats.totalTenants}
                icon={Users}
                deltaLabel="Active fleet scope"
                onClick={hasActiveFilters ? clearAllFilters : undefined}
              />
              <MetricCard
                label={`Engaged (${ENGAGED_MODULE_THRESHOLD}+ modules)`}
                value={stats.engagedCount}
                icon={CheckCircle2}
                tone="positive"
                deltaLabel={`${stats.totalTenants ? Math.round((stats.engagedCount / stats.totalTenants) * 100) : 0}% of fleet`}
                onClick={() =>
                  updateFilterParam("stage", stageParam === "engaged" ? "" : "engaged")
                }
              />
              <MetricCard
                label="Stalled (>30d)"
                value={stats.stalledCount}
                icon={AlertTriangle}
                tone={stats.stalledCount > 0 ? "warning" : "positive"}
                deltaLabel={
                  nowMs === null ? "Computing durations…" : "Non-engaged firms >30d"
                }
              />
              <MetricCard
                label="Avg Velocity (active+)"
                value={
                  stats.avgVelocity === 0
                    ? "—"
                    : `${stats.avgVelocity.toFixed(1)} mod/mo`
                }
                icon={Zap}
                deltaLabel="Fleet enablement pace"
              />
            </div>

            {/* ══ Funnel Breakdown Card ══ */}
            <Card>
              <CardHeader>
                <h2 className="flex items-center gap-2 font-serif text-base font-semibold">
                  <Funnel className="h-4 w-4 text-primary" /> Stage Conversion Funnel
                </h2>
              </CardHeader>
              <CardContent>
                {tenantRoster.length === 0 ? (
                  <EmptyState
                    title="No tenants found"
                    description="There are no tenants to display in the adoption funnel."
                    action={
                      canCreateTenant ? (
                        <Button onClick={() => navigate("create-tenant")}>
                          Create tenant
                        </Button>
                      ) : undefined
                    }
                  />
                ) : (
                  <div className="space-y-5">
                    <BarSeries
                      data={stages.map((s) => ({ stage: s.label, tenants: s.count }))}
                      xKey="stage"
                      yKey="tenants"
                      color="var(--chart-1)"
                      height={190}
                      formatValue={(v) => `${v} firms`}
                      label="Tenant count across adoption funnel stages"
                    />
                    <div className="space-y-2.5">
                      {stages.map((stage, idx) => {
                        const maxCount = Math.max(...stages.map((s) => s.count), 1);
                        const width = (stage.count / maxCount) * 100;
                        const solidColor = stage.isOutside
                          ? "var(--muted-foreground)"
                          : STAGE_BAR_COLORS[idx % STAGE_BAR_COLORS.length];
                        const background = stage.isOutside
                          ? `linear-gradient(90deg, color-mix(in srgb, ${solidColor} 35%, transparent), color-mix(in srgb, ${solidColor} 12%, transparent))`
                          : `linear-gradient(90deg, ${solidColor}, color-mix(in srgb, ${solidColor} 55%, transparent))`;

                        const isSelected = stageParam === stage.id;
                        const handleStageClick = () => {
                          if (stage.isOutside) return;
                          updateFilterParam("stage", isSelected ? "" : stage.id);
                        };

                        return (
                          <button
                            key={stage.id}
                            type="button"
                            disabled={stage.isOutside}
                            onClick={handleStageClick}
                            className={cn(
                              "w-full rounded-md p-2 text-start transition-colors",
                              stage.isOutside
                                ? "cursor-default opacity-80"
                                : isSelected
                                  ? "bg-primary/5 ring-1 ring-primary/40"
                                  : "hover:bg-muted/50",
                            )}
                            aria-label={`${stage.label} — ${stage.count} tenants, ${stage.pctOfFleet}% of fleet`}
                          >
                            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={cn(
                                    "w-32 text-sm font-medium",
                                    stage.isOutside && "text-muted-foreground",
                                  )}
                                >
                                  {stage.label}
                                </span>
                                <span className="w-10 text-end text-sm font-semibold tabular-nums">
                                  {stage.count}
                                </span>
                                <span className="w-12 text-end text-sm text-muted-foreground tabular-nums">
                                  {stage.pctOfFleet}%
                                </span>
                                {stage.conversionPct !== null ? (
                                  <span className="text-end text-sm text-muted-foreground tabular-nums">
                                    → {stage.conversionPct}%
                                  </span>
                                ) : null}
                              </div>
                              {stage.dropOff > 0 ? (
                                <span className="text-end text-sm font-medium text-rose-600 tabular-nums dark:text-rose-400">
                                  −{stage.dropOff}
                                </span>
                              ) : null}
                            </div>
                            <div className="relative h-7 overflow-hidden rounded bg-muted">
                              <div
                                className="h-full rounded transition-all duration-300"
                                style={{ width: `${width}%`, background }}
                              />
                            </div>
                            {stage.dropOffReason ? (
                              <div className="mt-1 text-[11px] text-muted-foreground">
                                {stage.dropOffReason}
                              </div>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* ══ Drill-Down Table Card ══ */}
            <Card>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 font-serif text-base font-semibold">
                    <BarChart2 className="h-4 w-4 text-primary" /> Tenant Adoption Drill-Down
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Showing {adoptionRows.length} of {allAdoptionRows.length} tenant
                    {allAdoptionRows.length === 1 ? "" : "s"}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Select
                    value={riskParam || "all"}
                    onValueChange={(v) => updateFilterParam("risk", v)}
                  >
                    <SelectTrigger
                      className="h-8 w-36 text-xs"
                      aria-label="Filter by churn risk"
                    >
                      <SelectValue placeholder="All risk levels" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All risk levels</SelectItem>
                      <SelectItem value="high">High risk</SelectItem>
                      <SelectItem value="medium">Medium risk</SelectItem>
                      <SelectItem value="low">Low risk</SelectItem>
                    </SelectContent>
                  </Select>

                  {stageParam ? (
                    <Badge variant="secondary" className="gap-1 text-xs">
                      Stage: {stageParam.replace(/_/g, " ")}
                      <button
                        type="button"
                        aria-label="Clear stage filter"
                        onClick={() => updateFilterParam("stage", "")}
                        className="rounded-sm p-0.5 hover:text-foreground"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </Badge>
                  ) : null}

                  {hasActiveFilters ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 gap-1 text-xs"
                      onClick={clearAllFilters}
                    >
                      <RotateCcw className="h-3 w-3" /> Reset filters
                    </Button>
                  ) : null}

                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button size="sm" variant="outline" className="h-8 gap-1 text-xs">
                        <Filter className="h-3 w-3" /> Views ({views.length})
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-60">
                      {views.length === 0 ? (
                        <DropdownMenuItem disabled className="text-xs text-muted-foreground">
                          No saved views
                        </DropdownMenuItem>
                      ) : (
                        views.map((view) => (
                          <DropdownMenuItem
                            key={view.id}
                            className="flex items-center justify-between gap-2 text-xs"
                            onClick={() => {
                              const next: Record<string, string> = {};
                              Object.entries(view.filters).forEach(([key, value]) => {
                                if (value && value !== "all") next[key] = value;
                              });
                              setTableState((prev) => ({ ...prev, page: 1 }));
                              navigate("adoption-funnel", next, { replace: true });
                            }}
                          >
                            <span className="truncate">{view.name}</span>
                            <button
                              type="button"
                              aria-label={`Delete view ${view.name}`}
                              className="text-muted-foreground hover:text-destructive"
                              onClick={(e) => {
                                e.stopPropagation();
                                setViewToDelete(view);
                              }}
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </DropdownMenuItem>
                        ))
                      )}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        className="flex items-center gap-2 text-xs"
                        onClick={() => setSaveDialogOpen(true)}
                      >
                        <Plus className="h-3 w-3" /> Save current filters
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </CardHeader>
              <CardContent className="p-0 px-4 pb-4">
                <DataTable
                  columns={columns}
                  data={adoptionRows}
                  rowKey={(r) => r.id}
                  onRowClick={(r) => navigate("tenant-detail", { id: r.tenantId })}
                  searchableText={(r) =>
                    `${r.tenant} ${r.currentStage} ${r.churnRisk} ${r.topChurnDriver ?? ""}`
                  }
                  searchPlaceholder="Search tenants, stages, or drivers…"
                  state={{
                    ...tableState,
                    search: searchParam,
                  }}
                  onStateChange={(next) => {
                    setTableState({
                      sortKey: next.sortKey,
                      sortDir: next.sortDir,
                      page: next.page,
                      pageSize: next.pageSize,
                    });
                    if (next.search !== searchParam) {
                      updateFilterParam("search", next.search);
                    }
                  }}
                  emptyTitle="No tenants match filters"
                  emptyDescription="Adjust stage, churn risk, or search filters."
                  emptyAction={
                    hasActiveFilters ? (
                      <Button size="sm" variant="outline" onClick={clearAllFilters}>
                        Reset filters
                      </Button>
                    ) : undefined
                  }
                  exportCsv={{
                    filename: "adoption-funnel",
                    headers: [
                      "Tenant",
                      "Stage",
                      "Days in Status",
                      "Modules",
                      "Target",
                      "Health Score",
                      "Health Band",
                      "Churn Risk",
                      "Top Churn Driver",
                    ],
                    toRow: (r) => [
                      r.tenant,
                      r.currentStage,
                      r.daysInStage === null ? "" : String(r.daysInStage),
                      String(r.modulesEnabled),
                      String(r.targetModules),
                      String(r.healthScore),
                      r.healthBand,
                      r.churnRisk,
                      r.topChurnDriver ?? "",
                    ],
                  }}
                />
              </CardContent>
            </Card>
          </div>
        </PageAsyncBoundary>
      </PageContent>

      <PromptDialog
        open={saveDialogOpen}
        onOpenChange={setSaveDialogOpen}
        title="Save funnel view"
        description="Store the current stage, churn risk, and search filters for quick recall."
        label="View name"
        defaultValue={`View ${views.length + 1}`}
        confirmLabel="Save view"
        onConfirm={(name) => {
          const currentFilters: Record<string, string> = {};
          if (stageParam) currentFilters.stage = stageParam;
          if (riskParam) currentFilters.risk = riskParam;
          if (searchParam) currentFilters.search = searchParam;
          saveView(name, currentFilters);
        }}
      />

      <AlertDialog
        open={viewToDelete !== null}
        onOpenChange={(open) => !open && setViewToDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete saved view?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes &ldquo;{viewToDelete?.name}&rdquo; from your saved funnel views.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (viewToDelete) deleteView(viewToDelete.id);
                setViewToDelete(null);
              }}
            >
              Delete view
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
