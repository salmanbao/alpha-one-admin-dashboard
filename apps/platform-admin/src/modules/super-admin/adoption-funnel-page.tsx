"use client";

/**
 * Adoption Funnel Page — drill-down for tenant module adoption.
 *
 * Tier 2 — Per-tenant funnel from invited → trial → onboarding → active → engaged,
 * with stage drop-off reasons, module enablement progress, CSV export, and saved views.
 */

import { useMemo, useState, useEffect } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { BarSeries } from "@/components/platform/charts";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DataTable, type Column } from "@/components/platform/data-table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
} from "lucide-react";
import { useSavedViews } from "@/lib/platform/saved-views";
import { tenantHealthScore, tenantForecast } from "@/lib/platform/tenant-health";
import { readRuns, OnboardingRun } from "@/lib/platform/onboarding-runs-store";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { EmptyState, PageAsyncBoundary } from "@/components/platform/guards";
import { funnelStageOf, funnelSummaries, ENGAGED_MODULE_THRESHOLD } from "@/lib/platform/adoption-stages";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { PromptDialog } from "@/components/platform/prompt-dialog";

interface TenantAdoptionRow {
  id: string;
  tenant: string;
  tenantId: string;
  currentStage: string;
  daysInStage: number;
  modulesEnabled: number;
  targetModules: number;
  enablementVelocity: number | "—";
  healthScore: number;
  riskLevel: "low" | "medium" | "high";
  lastActivity: string | undefined;
}

export function AdoptionFunnelPage() {
  const { user, router, navigate } = usePlatform();
  const tenants = useTenants();
  const { views, saveView, deleteView } = useSavedViews("adoption-funnel", user?.id ?? "anon");
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);

  const stageParam = router.params.stage || "";
  const riskParam = router.params.risk || "";
  const searchParam = router.params.search || "";

  const tenantRoster = tenants.filter((t) => t.id !== "platform");

  const { data: hydrated, loading, error, retry } = useAsyncMock(
    () => mockAsync(() => true, { delayMs: 250 }),
    [],
  );
  const [onboardingRuns, setOnboardingRuns] = useState<OnboardingRun[]>([]);

  useEffect(() => {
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
    navigate("adoption-funnel", next, { replace: true });
  };

  const stages = useMemo(() => {
    const runsConverted = onboardingRuns.map((run) => ({
      stamps: run.stamps,
      tenantId: run.tenantId,
    }));
    return funnelSummaries(tenantRoster, runsConverted);
  }, [tenantRoster, onboardingRuns]);

  const adoptionRows = useMemo((): TenantAdoptionRow[] => {
    let rows = tenantRoster.map((t) => {
      const health = tenantHealthScore(t);
      const currentStage = funnelStageOf(t);

      const now = Date.now();
      let daysInStatus: number;
      if (t.statusHistory && t.statusHistory.length > 0) {
        const lastStatus = t.statusHistory[t.statusHistory.length - 1];
        daysInStatus = Math.max(0, Math.floor((now - new Date(lastStatus.at).getTime()) / 86_400_000));
      } else {
        daysInStatus = Math.max(0, Math.floor((now - new Date(t.createdAt).getTime()) / 86_400_000));
      }

      const monthsLive = Math.max(1, daysInStatus / 30);
      const enablementVelocity: number | "—" =
        t.status === "active" || t.status === "trial" || t.status === "onboarding"
          ? Number((t.enabledModules.length / monthsLive).toFixed(1))
          : "—";

      return {
        id: `adopt-${t.id}`,
        tenant: t.name,
        tenantId: t.id,
        currentStage,
        daysInStage: daysInStatus,
        modulesEnabled: t.enabledModules.length,
        targetModules: ENGAGED_MODULE_THRESHOLD,
        enablementVelocity,
        healthScore: health.score,
        riskLevel: (health.band === "critical" ? "high" : health.band === "watch" ? "medium" : "low") as
          | "low"
          | "medium"
          | "high",
        lastActivity: t.liveAt,
      };
    });

    if (stageParam) {
      rows = rows.filter((r) => r.currentStage === stageParam);
    }
    if (riskParam) {
      rows = rows.filter((r) => r.riskLevel === riskParam);
    }
    if (searchParam) {
      const search = searchParam.toLowerCase();
      rows = rows.filter(
        (r) =>
          r.tenant.toLowerCase().includes(search) ||
          r.currentStage.toLowerCase().includes(search),
      );
    }
    return rows;
  }, [tenantRoster, stageParam, riskParam, searchParam]);

  const stats = useMemo(() => {
    const engagedCount = adoptionRows.filter((r) => r.currentStage === "engaged").length;
    const stalledCount = adoptionRows.filter(
      (r) => r.daysInStage > 30 && r.currentStage !== "engaged",
    ).length;
    const withVelocity = adoptionRows.filter(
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
      totalTenants: tenantRoster.length,
      engagedCount,
      stalledCount,
      avgVelocity,
    };
  }, [tenantRoster, adoptionRows]);

  const columns: Column<TenantAdoptionRow>[] = [
    {
      key: "tenant",
      header: "Tenant",
      cell: (r) => (
        <button
          type="button"
          className="flex items-center gap-2 text-start hover:text-primary transition-colors"
          onClick={(e) => {
            e.stopPropagation();
            navigate("tenant-detail", { id: r.tenantId });
          }}
        >
          <span className="h-6 w-6 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
            <span className="text-xs font-medium text-primary">{r.tenant[0]}</span>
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
        <Badge variant="outline" className="text-[10px] capitalize">
          {r.currentStage}
        </Badge>
      ),
      sortValue: (r) => r.currentStage,
    },
    {
      key: "daysInStage",
      header: "Days in Status",
      numeric: true,
      cell: (r) => <span className="text-sm tabular-nums">{r.daysInStage}</span>,
      sortValue: (r) => r.daysInStage,
    },
    {
      key: "modulesEnabled",
      header: "Modules",
      cell: (r) => (
        <div className="flex items-center gap-1 tabular-nums">
          <span className="font-semibold">{r.modulesEnabled}</span>
          <span className="text-xs text-muted-foreground">/ {r.targetModules}</span>
          {r.modulesEnabled >= r.targetModules ? (
            <CheckCircle2 className="h-3 w-3 text-emerald-500" />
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
      sortValue: (r) => (r.enablementVelocity === "—" ? 0 : r.enablementVelocity),
    },
    {
      key: "healthScore",
      header: "Health",
      numeric: true,
      cell: (r) => {
        const tenant = tenantRoster.find((t) => t.id === r.tenantId);
        const healthScoreResult = tenant ? tenantHealthScore(tenant) : { score: 0, band: "healthy" };
        const band = healthScoreResult.band;

        return (
          <Badge
            variant="outline"
            className={`text-[10px] font-bold tabular-nums ${
              band === "healthy"
                ? "border-emerald-500 text-emerald-600"
                : band === "watch"
                  ? "border-amber-500 text-amber-600"
                  : "border-rose-500 text-rose-600"
            }`}
          >
            {r.healthScore}
          </Badge>
        );
      },
      sortValue: (r) => r.healthScore,
    },
    {
      key: "riskLevel",
      header: "Churn Risk",
      cell: (r) => {
        const tenant = tenantRoster.find((t) => t.id === r.tenantId);
        const forecast = tenant ? tenantForecast(tenant) : null;
        const churnRisk = forecast?.churnRisk ?? "low";
        const topDriver = forecast?.churnDrivers?.[0];

        return (
          <div className="flex flex-col gap-0.5">
            <Badge
              variant={
                churnRisk === "high"
                  ? "destructive"
                  : churnRisk === "medium"
                    ? "secondary"
                    : "default"
              }
              className="w-fit capitalize"
            >
              {churnRisk}
            </Badge>
            {topDriver ? (
              <span className="text-[10px] text-muted-foreground" title={topDriver}>
                {topDriver.length > 32 ? `${topDriver.slice(0, 32)}…` : topDriver}
              </span>
            ) : null}
          </div>
        );
      },
      sortValue: (r) => r.riskLevel,
    },
    {
      key: "lastActivity",
      header: "Live Since",
      cell: (r) =>
        r.lastActivity ? (
          <span className="text-xs text-muted-foreground tabular-nums">
            {new Date(r.lastActivity).toLocaleDateString()}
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
    <Page>
      <PageHeader
        title="Adoption Funnel"
        description="Tenant module adoption drill-down: invited → engaged conversion, enablement velocity, and drop-off analysis."
        icon={Funnel}
      />
      <PageContent>
        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading adoption data…"
        >
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <h2 className="text-base font-semibold flex items-center gap-2">
                  <Funnel className="h-4 w-4" /> Adoption Funnel
                </h2>
              </CardHeader>
              <CardContent>
                {tenantRoster.length === 0 ? (
                  <EmptyState
                    title="No tenants found"
                    description="There are no tenants to display in the adoption funnel."
                    action={
                      <Button onClick={() => navigate("create-tenant")}>Create tenant</Button>
                    }
                  />
                ) : (
                  <div className="space-y-5">
                    <BarSeries
                      data={stages.map((s) => ({ stage: s.label, tenants: s.count }))}
                      xKey="stage"
                      yKey="tenants"
                      color="#0284c7"
                      height={190}
                      formatValue={(v) => `${v} firms`}
                    />
                    <div className="flex flex-col lg:flex-row gap-6">
                      <div className="flex-1 space-y-2.5">
                      {stages.map((stage, idx) => {
                        const maxCount = Math.max(...stages.map((s) => s.count), 1);
                        const width = (stage.count / maxCount) * 100;
                        const gradientRamp: Record<number, string> = {
                          0: "linear-gradient(90deg, hsl(var(--primary)), hsl(var(--primary)/0.6))",
                          1: "linear-gradient(90deg, hsl(var(--secondary)/0.8), hsl(var(--secondary)/0.4))",
                          2: "linear-gradient(90deg, hsl(var(--accent)/0.8), hsl(var(--accent)/0.4))",
                          3: "linear-gradient(90deg, hsl(var(--warning)/0.8), hsl(var(--warning)/0.4))",
                          4: "linear-gradient(90deg, hsl(var(--destructive)/0.8), hsl(var(--destructive)/0.4))",
                        };
                        const background = stage.isOutside
                          ? "linear-gradient(90deg, hsl(var(--muted-foreground)/0.3), hsl(var(--muted-foreground)/0.1))"
                          : gradientRamp[idx] ??
                            "linear-gradient(90deg, hsl(var(--muted-foreground)/0.3), hsl(var(--muted-foreground)/0.1))";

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
                            className={`w-full text-left rounded p-1.5 transition-colors ${
                              stage.isOutside
                                ? "cursor-default opacity-80"
                                : isSelected
                                  ? "bg-primary/5 ring-1 ring-primary/40"
                                  : "hover:bg-muted/50"
                            }`}
                            aria-label={`${stage.label} — ${stage.count} tenants, ${stage.pctOfFleet}% of fleet`}
                          >
                            <div className="flex items-center justify-between mb-1">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`w-32 font-medium text-sm ${
                                    stage.isOutside ? "text-muted-foreground" : ""
                                  }`}
                                >
                                  {stage.label}
                                </span>
                                <span className="w-12 text-end text-sm font-semibold tabular-nums">
                                  {stage.count}
                                </span>
                                <span className="w-14 text-end text-sm text-muted-foreground tabular-nums">
                                  {stage.pctOfFleet}%
                                </span>
                                {stage.conversionPct !== null ? (
                                  <span className="text-end text-sm text-muted-foreground tabular-nums">
                                    → {stage.conversionPct}%
                                  </span>
                                ) : null}
                              </div>
                              {stage.dropOff > 0 ? (
                                <span className="w-20 text-end text-sm text-rose-500 tabular-nums">
                                  −{stage.dropOff}
                                </span>
                              ) : null}
                            </div>
                            <div className="h-7 bg-muted rounded relative overflow-hidden">
                              <div
                                className="h-full rounded transition-all duration-300"
                                style={{ width: `${width}%`, background }}
                              />
                            </div>
                            {stage.dropOffReason ? (
                              <div className="text-[11px] text-muted-foreground mt-1">
                                {stage.dropOffReason}
                              </div>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 lg:w-64 shrink-0">
                      <MetricCard label="Total Tenants" value={stats.totalTenants} icon={Users} />
                      <MetricCard
                        label="Engaged (5+ modules)"
                        value={stats.engagedCount}
                        icon={CheckCircle2}
                        tone="positive"
                      />
                      <MetricCard
                        label="Stalled (>30d)"
                        value={stats.stalledCount}
                        icon={AlertTriangle}
                        tone={stats.stalledCount > 0 ? "negative" : "positive"}
                      />
                      <MetricCard
                        label="Avg Velocity (active+)"
                        value={
                          stats.avgVelocity === 0
                            ? "—"
                            : `${stats.avgVelocity.toFixed(1)} mod/mo`
                        }
                        icon={Zap}
                      />
                    </div>
                  </div>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-2">
                <h2 className="text-base font-semibold flex items-center gap-2">
                  <BarChart2 className="h-4 w-4" /> Tenant Adoption Drill-Down
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  <Select
                    value={riskParam || "all"}
                    onValueChange={(v) => updateFilterParam("risk", v)}
                  >
                    <SelectTrigger className="h-8 w-36 text-xs" aria-label="Filter by churn risk">
                      <SelectValue placeholder="All risk levels" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All risk levels</SelectItem>
                      <SelectItem value="low">Low risk</SelectItem>
                      <SelectItem value="medium">Medium risk</SelectItem>
                      <SelectItem value="high">High risk</SelectItem>
                    </SelectContent>
                  </Select>

                  {stageParam ? (
                    <Badge variant="secondary" className="gap-1 text-xs">
                      Stage: {stageParam}
                      <button
                        type="button"
                        aria-label="Clear stage filter"
                        onClick={() => updateFilterParam("stage", "")}
                        className="hover:text-foreground"
                      >
                        ✕
                      </button>
                    </Badge>
                  ) : null}

                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button size="sm" variant="outline" className="h-8 gap-1 text-xs">
                        <Filter className="h-3 w-3" /> Views ({views.length})
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-60">
                      {views.length === 0 ? (
                        <DropdownMenuItem disabled className="text-muted-foreground text-xs">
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
                                deleteView(view.id);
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
              <CardContent className="p-0">
                <DataTable
                  columns={columns}
                  data={adoptionRows}
                  rowKey={(r) => r.id}
                  onRowClick={(r) => navigate("tenant-detail", { id: r.tenantId })}
                  searchableText={(r) => `${r.tenant} ${r.currentStage} ${r.riskLevel}`}
                  searchPlaceholder="Search tenants…"
                  emptyTitle="No tenants match filters"
                  emptyDescription="Adjust stage, risk, or search filters."
                  pageSize={10}
                  exportCsv={{
                    filename: "adoption-funnel",
                    headers: ["Tenant", "Stage", "Days in Status", "Modules", "Target", "Health", "Churn Risk"],
                    toRow: (r) => [
                      r.tenant,
                      r.currentStage,
                      String(r.daysInStage),
                      String(r.modulesEnabled),
                      String(r.targetModules),
                      String(r.healthScore),
                      r.riskLevel,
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
        description="Store the current stage, risk, and search filters for quick recall."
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
    </Page>
  );
}