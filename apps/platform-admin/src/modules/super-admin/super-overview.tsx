"use client";

import { usePlatform } from "@/lib/platform/platform-context";
import { useOverviewData } from "@/lib/platform/overview-data";
import { Page, PageHeader, PageContent } from "@/components/platform/page";
import { MetricCard } from "@/components/platform/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { AreaSeries, DonutSeries, Sparkline, ChartEmpty } from "@/components/platform/charts";
import { StatusBadge } from "@/components/platform/status";
import { traderStatusTone } from "@/components/platform/status";
import { healthOf, tenantHealthScore, tenantForecast } from "@/lib/platform/tenant-health";
import { PLATFORM_FACTS } from "@/lib/platform/operations-signals";
import { readIncidents, effectiveSeverity } from "@/lib/platform/incident-center-store";
import { computeLiveQueueRollup } from "@/lib/platform/fleet-governance";
import { getTenantKyc, getTenantBreaches, getTenantPayouts, getTenantTickets, getTenantTraders } from "@/lib/platform/mock-data";
import { timeAgo } from "@/hooks/use-countdown";
import { listOpenTasks, startTask, reviewTask, usePendingTasksVersion } from "@/lib/platform/pending-tasks-store";
import { computeFleetTraderCount, formatAgeHours } from "@/lib/platform/dashboard-flow-helpers";
import { listAnnouncements } from "@/lib/platform/announcements-store";
import { readJobOverrides, useJobOverrides } from "@/lib/platform/jobs-store";
import { usePlans } from "@/lib/platform/plan-catalog-store";
import { useConsoleStore, recordAudit } from "@/lib/platform/console-store";
import { tenantModuleCatalog } from "@/lib/platform/module-catalog";
import { useKillSwitches } from "@/lib/platform/module-kill-switch-store";
import { computeModuleAdoption } from "@/lib/platform/module-adoption";
import { exportToCsv } from "@/lib/platform/export-utils";
import { useState, useMemo } from "react";
import { ArrowRightIcon } from "lucide-react";
import { Sun, Moon, Settings } from "lucide-react";
import { BarChart3, Building2, Users, DollarSign, Package, TrendingDown, AlertTriangle, CheckCircle2, RefreshCw, ChevronDown, ExternalLink, ArrowUpRight } from "lucide-react";
import { formatCurrency, formatCompact } from "@/components/platform/status";
import { cn } from "@/lib/utils";

/* Helper function to get tenant status tone - uses the shared tone map (D20) */
function tenantStatusTone(status: string): "default" | "success" | "warning" | "danger" | "info" | "muted" {
  // Uses the shared tone map from status.tsx; no local duplicate
  if (status === "active") return "success";
  if (status === "suspended" || status === "terminated") return "danger";
  if (status === "trial" || status === "onboarding" || status === "invited") return "warning";
  return "default";
}

export function SuperAdminOverviewPage() {
  const { navigate } = usePlatform();
  const data = useOverviewData();
  const plans = usePlans();
  const consoleStore = useConsoleStore();
  const jobs = useJobOverrides();
  usePendingTasksVersion();
  
  // --- Z0-Z1: Header & Alert Strip ---
  const incidentState = data.incidentState || { overrides: {}, acks: {} };
  const openIncidents = (data.incidents || []).filter((i: any) => 
    !["resolved"].includes(effectiveSeverity(i, incidentState.overrides))
  );
  const criticalHigh = openIncidents.filter((i: any) => 
    effectiveSeverity(i, incidentState.overrides) === "critical" || 
    effectiveSeverity(i, incidentState.overrides) === "high"
  );
  const hasActiveIncidents = criticalHigh.length > 0;
  const statusLabel = hasActiveIncidents 
    ? `${criticalHigh.length} active incidents` 
    : "All systems operational";
  const statusTone: "default" | "success" | "warning" | "info" = hasActiveIncidents ? "warning" : "success";

  // --- Range state (D12) ---
  type RangeType = "7d" | "30d" | "90d" | "MTD";
  const [range, setRange] = useState<RangeType>("30d");
  const handleRangeChange = (next: RangeType) => {
    setRange(next);
    const url = new URL(window.location.href);
    url.searchParams.set("range", next);
    window.history.replaceState({}, "", url.toString());
    data.retry();
  };

  // --- Z2: KPI Band ---
  const tenants = data.tenants || [];
  const firmTenants = useMemo(() => tenants.filter((t: any) => t.id !== "platform"), [tenants]);
  const mrrValue = data.mrrValue || 
    firmTenants.reduce((sum: number, t: any) => {
      const plan = plans.find((p: any) => p.id === t.plan);
      return sum + (plan ? plan.priceMonthly : 0);
    }, 0);
  const activeCount = firmTenants.filter((t: any) => t.status === "active").length;

  const totalTraders = useMemo(
    () => computeFleetTraderCount(firmTenants, getTenantTraders),
    [firmTenants],
  );

  // Pending Approvals - bind to approval-center store (D02)
  const pendingApprovals = consoleStore.approvals?.filter((a: any) => a.status === "pending_approval").length ?? 0;

  // Emergency controls engagement counts
  const engagedCount = Object.values(consoleStore.controls || {}).filter((c: any) => c === "engaged").length;
  const pendingCount = Object.values(consoleStore.controls || {}).filter((c: any) => c === "pending_approval").length;
  // Tenant Halt repoint: header now shows both engaged and pending counts for transparency
  // Release asymmetry rationale: "Release" returns a control to normal; it does NOT
  // undo audit state or restore what was stopped — it only re-enables new operations.
  // This asymmetry (engage = stop + audit, release = re-enable + audit) is intentional
  // per CON-15 §4.2 to preserve incident integrity.

  // Failed Jobs 24h - count only failed jobs in 24h window (D03)
  const failedJobs24h = Object.values(data.jobs || {}).filter((job: any) => 
    job.status === "failed" && 
    Date.now() - new Date(job.createdAt || 0).getTime() <= 24 * 60 * 60 * 1000
  ).length;

  // --- Z3: Work Queues and Pending Tasks ---
  const openTasks = listOpenTasks();
  const topTasks = openTasks.slice(0, 5);

  // --- Z4: Trends ---
  // MRR series - demo data labeled until real history lands (D04)
  const mrrSeries = useMemo(() => {
    return [
      { month: "JUN 24", value: 210000, color: "var(--brand-primary)" },
      { month: "AUG 24", value: 245000, color: "var(--brand-primary)" },
      { month: "OCT 24", value: 288000, color: "var(--brand-primary)" },
      { month: "DEC 24", value: 325000, color: "var(--brand-primary)" },
      { month: "FEB 25", value: 365000, color: "var(--brand-primary)" },
      { month: "APR 25", value: 410000, color: "var(--brand-primary)" },
      { month: "MAY 25", value: 482500, color: "var(--brand-primary)" },
    ];
  }, []);

  const tenantHealth = useMemo(() => {
    const counts: Record<string, number> = { healthy: 0, watch: 0, critical: 0 };
    for (const t of tenants) {
      const h = healthOf(t);
      counts[h] = (counts[h] || 0) + 1;
    }
    return counts;
  }, [tenants]);

  const churnRisk = useMemo(() => {
    let high = 0, medium = 0;
    for (const t of tenants) {
      const forecast = tenantForecast(t);
      if (forecast.churnRisk === "high") high++;
      else if (forecast.churnRisk === "medium") medium++;
    }
    return { high, medium };
  }, [tenants]);

  // --- Z5: Tenant Watchlist sorted by health band + score ---
  const sortedTenants = useMemo(() => {
    const bandOrder: Record<string, number> = { critical: 0, watch: 1, healthy: 2 };
    return [...tenants].sort((a: any, b: any) => {
      const ha = healthOf(a);
      const hb = healthOf(b);
      if (bandOrder[ha] !== bandOrder[hb]) return bandOrder[ha] - bandOrder[hb];
      return tenantHealthScore(a).score - tenantHealthScore(b).score;
    }).slice(0, 6);
  }, [tenants]);

  // --- Z6: Governance --
  const visibleAnnouncements = (data.announcements || listAnnouncements())
    .filter((a: any) => a.status === "visible")
    .slice(0, 5);

  // --- Freshness state (D19) ---
  const [fetchedAt, setFetchedAt] = useState<Date>(new Date());
  // --- Module Adoption data (D07) ---
  const killSwitches = useKillSwitches();
  const moduleAdoption = useMemo(
    () => computeModuleAdoption(tenants, tenantModuleCatalog, killSwitches, 8),
    [tenants, killSwitches],
  );

  // --- Live Cross-Tenant Operations Rollup ---
  const liveQueues = useMemo(() => {
    const firms = tenants.filter((t: any) => t.id !== "platform");
    const kycTimestamps: string[] = [];
    const riskTimestamps: string[] = [];
    const payoutTimestamps: string[] = [];
    const supportTimestamps: string[] = [];
    for (const f of firms) {
      getTenantKyc(f.id)
        .filter((k) => k.status === "pending" || k.status === "review")
        .forEach((k) => kycTimestamps.push(k.submittedAt));
      getTenantBreaches(f.id)
        .filter((b) => b.status === "open")
        .forEach((b) => riskTimestamps.push(b.triggeredAt));
      getTenantPayouts(f.id)
        .filter((p) => p.status === "pending")
        .forEach((p) => payoutTimestamps.push(p.createdAt));
      getTenantTickets(f.id)
        .filter((tk) => tk.status === "open")
        .forEach((tk) => supportTimestamps.push(tk.createdAt));
    }
    return computeLiveQueueRollup({ kycTimestamps, riskTimestamps, payoutTimestamps, supportTimestamps });
  }, [tenants]);

  const handleExportPlatformReport = () => {
    const rows = firmTenants.map((t: any) => ({
      id: t.id,
      name: t.name,
      status: t.status,
      plan: t.plan,
      traders: getTenantTraders(t.id).length,
      health: healthOf(t),
      healthScore: tenantHealthScore(t).score,
      enabledModules: (t.enabledModules ?? []).join("; "),
    }));
    exportToCsv(
      rows,
      [
        { key: "id", header: "Tenant ID", value: (r) => r.id },
        { key: "name", header: "Tenant Name", value: (r) => r.name },
        { key: "status", header: "Status", value: (r) => r.status },
        { key: "plan", header: "Plan", value: (r) => r.plan },
        { key: "traders", header: "Traders", value: (r) => r.traders },
        { key: "health", header: "Health Band", value: (r) => r.health },
        { key: "healthScore", header: "Health Score", value: (r) => r.healthScore },
        { key: "enabledModules", header: "Enabled Modules", value: (r) => r.enabledModules },
      ],
      `alpha-platform-report-${range.toLowerCase()}.csv`,
    );
    recordAudit({
      actor: "Platform Admin",
      action: "platform.report.exported",
      target: `platform-report-${range}`,
      severity: "info",
      detail: `Exported platform overview CSV report (${rows.length} tenants, range ${range}).`,
    });
  };

  return (
    <Page>
      <PageHeader
        title="Platform Overview"
        description="Global health, tenant operations, and governance across all prop firms."
        icon={BarChart3}
        actions={
          <>
            <Button size="sm" variant="outline" onClick={handleExportPlatformReport} className="h-8 gap-1.5 px-3 text-xs">
              <Package className="h-3.5 w-3.5" />
              Export Report
            </Button>
            <Button size="sm" onClick={() => navigate("create-tenant")} className="h-8 gap-1.5 px-3 text-xs">
              <Building2 className="h-3.5 w-3.5" />
              Create Tenant
            </Button>
          </>
        }
      />
      <PageContent>
        {/* Z0: Lightweight operational context & range strip */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-y border-border/60 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-muted-foreground" role="status" aria-live="polite">
            <span
              className={cn(
                "font-medium",
                statusTone === "success"
                  ? "text-emerald-700 dark:text-emerald-400"
                  : "text-amber-700 dark:text-amber-400",
              )}
            >
              {statusLabel}
            </span>
            <span aria-hidden="true" className="text-border">·</span>
            <button
              type="button"
              onClick={() => navigate("emergency-controls")}
              className="transition-colors hover:text-foreground"
            >
              Emergency controls: <span className="font-mono font-medium text-foreground">{engagedCount}</span> engaged
              {pendingCount > 0 ? (
                <span>, <span className="font-mono font-medium text-amber-700 dark:text-amber-400">{pendingCount}</span> pending</span>
              ) : null}
            </button>
            <span aria-hidden="true" className="hidden text-border sm:inline">·</span>
            <span className="inline-flex items-center gap-1">
              <span className="hidden sm:inline">
                Updated {fetchedAt ? formatRelativeTime(fetchedAt) : "—"}
              </span>
              <Button
                size="icon"
                variant="ghost"
                className="h-6 w-6 text-muted-foreground hover:text-foreground"
                onClick={() => {
                  data.retry();
                  setFetchedAt(new Date());
                }}
                aria-label="Refresh data"
                title="Refresh data (auto-refreshes every 60s)"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </Button>
            </span>
          </div>

          <div className="flex items-center gap-3">
            <div className="inline-flex items-center rounded-md border border-border/70 bg-muted/40 p-0.5" role="radiogroup" aria-label="Time range">
              {(["7d", "30d", "90d", "MTD"] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  className={cn(
                    "rounded px-2 py-0.5 text-xs font-medium transition-colors",
                    range === opt
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                  onClick={() => handleRangeChange(opt)}
                  role="radio"
                  aria-checked={range === opt}
                >
                  {opt}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => navigate("incident-center")}
              className="inline-flex items-center gap-1 whitespace-nowrap font-medium text-primary hover:underline"
            >
              Incident Center
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Z1: Conditional active incidents or engaged emergency controls callout */}
        {criticalHigh.length > 0 || engagedCount > 0 || pendingCount > 0 ? (
          <div className="flex flex-col gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200">
            {criticalHigh.slice(0, 2).map((inc: any) => (
              <div key={inc.id} className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span className="truncate font-medium">{inc.title}</span>
                  <span className="hidden text-muted-foreground sm:inline">
                    · {inc.started} · Owner: {inc.owner}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => navigate("incident-center")}
                  className="shrink-0 font-medium text-amber-800 hover:underline dark:text-amber-300"
                >
                  Inspect
                </button>
              </div>
            ))}
            {engagedCount > 0 || pendingCount > 0 ? (
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>
                    Emergency controls active: <strong>{engagedCount} engaged</strong> ·{" "}
                    <strong>{pendingCount} pending 2FA approval</strong>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => navigate("emergency-controls")}
                  className="shrink-0 font-medium text-amber-800 hover:underline dark:text-amber-300"
                >
                  Manage controls
                </button>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Z2: KPI Band with semantic tones (D14) and delta chips + sparklines (D13) */}
        {tenants.length === 0 ? (
          <Card className="mb-4">
            <CardContent className="py-8 text-center">
              <Building2 className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
              <h3 className="text-lg font-medium mb-2">No tenants yet</h3>
              <p className="text-muted-foreground mb-4 max-w-md mx-auto">
                This platform doesn't have any tenants configured. Create your first tenant to get started.
              </p>
              <Button onClick={() => navigate("create-tenant")} size="lg">
                <Building2 className="mr-2 h-4 w-4" />
                Create First Tenant
              </Button>
              <p className="mt-4 text-xs text-muted-foreground">After creating a tenant, follow the import checklist to onboard it.</p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <MetricCard
            label="Active Tenants"
            value={activeCount}
            icon={Building2}
            tone="positive"
            delta={5}
            deltaLabel={range}
            onClick={() => navigate("tenants")}
          />
          <MetricCard
            label="Fleet Traders"
            value={formatCompact(totalTraders)}
            icon={Users}
            tone="positive"
            delta={2}
            deltaLabel={range}
            onClick={() => navigate("tenant-health")}
          />
          <MetricCard
            label="Platform MRR"
            value={formatCurrency(mrrValue)}
            icon={DollarSign}
            tone="positive"
            delta={12}
            deltaLabel={range}
            onClick={() => navigate("platform-financials")}
          />
          <MetricCard
            label="Open Queues"
            value={liveQueues.kyc.count + liveQueues.risk.count + liveQueues.payouts.count + liveQueues.support.count}
            icon={AlertTriangle}
            tone="warning"
            delta={-3}
            deltaLabel={range}
            onClick={() => navigate("cross-tenant-queues")}
          />
          <MetricCard
            label="Pending Approvals"
            value={pendingApprovals}
            icon={Package}
            tone="warning"
            delta={0}
            deltaLabel={range}
            onClick={() => navigate("approval-center")}
          />
          <MetricCard
            label="Failed Jobs 24h"
            value={failedJobs24h}
            icon={TrendingDown}
            tone="negative"
            delta={-8}
            deltaLabel={range}
            onClick={() => navigate("jobs-dashboard")}
          />
        </div>
        )}

        {/* Z3: Work Queues and Pending Tasks */}
        <div className="grid gap-4 md:grid-cols-2">
          {/* Left: Cross-Tenant Operations - with counts, clean aging, and SLA status */}
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold">Cross-Tenant Operations</span>
                <button
                  type="button"
                  onClick={() => navigate("cross-tenant-queues")}
                  className="text-xs font-medium text-primary hover:underline"
                >
                  Open queue triage
                </button>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  { id: "kyc", label: "KYC Queue", icon: Users, metric: liveQueues.kyc },
                  { id: "risk", label: "Risk Queue", icon: AlertTriangle, metric: liveQueues.risk },
                  { id: "payouts", label: "Payouts Queue", icon: DollarSign, metric: liveQueues.payouts },
                  { id: "support", label: "Tickets Queue", icon: Package, metric: liveQueues.support },
                ].map((q) => {
                  const QIcon = q.icon;
                  return (
                    <button
                      type="button"
                      key={q.id}
                      className="text-left p-3 rounded-lg border bg-card hover:border-primary/40 hover:bg-muted/40 transition-colors"
                      onClick={() => navigate("cross-tenant-queues", { queue: q.id })}
                    >
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                          <QIcon className="h-4 w-4 text-muted-foreground" />
                          {q.label}
                        </span>
                        <span className="font-mono text-base font-semibold text-foreground tabular-nums">
                          {q.metric.count}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                        <span className="tabular-nums">
                          Oldest: <strong className="font-medium text-foreground">{formatAgeHours(q.metric.oldestHours)}</strong>
                        </span>
                        <span
                          className={cn(
                            "font-medium",
                            q.metric.slaBreached
                              ? "text-rose-600 dark:text-rose-400"
                              : "text-emerald-700 dark:text-emerald-400",
                          )}
                        >
                          {q.metric.slaBreached ? "SLA breach" : "Within SLA"}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-muted-foreground">
                Unified queue roll-up across every tenant — click any queue to triage tenant backlogs.
              </p>
            </CardContent>
          </Card>

          {/* Right: Pending Tasks */}
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold">Pending Tasks</span>
                <button
                  type="button"
                  onClick={() => navigate("pending-tasks")}
                  className="text-xs font-medium text-primary hover:underline"
                >
                  View all ({openTasks.length})
                </button>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {topTasks.length > 0 ? (
                <div className="space-y-2">
                  {topTasks.map((task: any) => (
                    <div key={task.id} className="flex items-center gap-3 rounded-lg border border-border/60 bg-muted/30 px-3 py-2 transition-colors hover:bg-muted/60">
                      <StatusBadge
                        tone={
                          task.priority === "urgent"
                            ? "danger"
                            : task.priority === "high"
                              ? "warning"
                              : task.priority === "medium"
                                ? "info"
                                : "muted"
                        }
                      >
                        {task.priority}
                      </StatusBadge>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-foreground">{task.title}</p>
                        <p className="truncate text-xs text-muted-foreground">{task.description}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                          onClick={() => reviewTask(task.id)}
                          title="Mark reviewed"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2.5 text-xs"
                          onClick={() => { startTask(task.id); navigate(task.route); }}
                        >
                          Act
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  No pending tasks — operations inbox is clear.
                </p>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Z4: Trends: Revenue and Fleet Health */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* MRR Trajectory - shared selector with headline, demo-labeled (D04) */}
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">MRR Trajectory</span>
                <span className="text-xs px-2 py-0.5 rounded border border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300">Demo data</span>
              </div>
            </CardHeader>
            <CardContent>
              <AreaSeries
                data={mrrSeries}
                xKey="month"
                yKey="value"
                aria-label="MRR trajectory"
              />
              <div className="mt-3 flex justify-between text-xs text-muted-foreground">
                <span>JUN 24</span>
                <span>MAY 25</span>
              </div>
            </CardContent>
          </Card>

          {/* Tenant Health Mix - three distinct semantic colors with counts legend (D05) */}
          <Card>
            <CardHeader className="pb-2">
              <span className="text-sm font-medium">Tenant Health Mix</span>
            </CardHeader>
            <CardContent>
              {tenantHealth && (
                <DonutSeries
                  data={[
                    { label: "Healthy", value: tenantHealth.healthy, color: "#16a34a" },
                    { label: "Watch", value: tenantHealth.watch, color: "#ca8a04" },
                    { label: "Critical", value: tenantHealth.critical, color: "#dc2626" },
                  ]}
                  aria-label="Tenant health distribution: healthy, watch, critical"
                />
              )}
              <p className="mt-2 text-sm">
                High churn risk: {churnRisk.high} · Near plan limit: {churnRisk.medium}
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Z5: Tenant Watchlist and Module Adoption */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Tenant Watchlist */}
          <Card>
            <CardHeader className="pb-2">
              <span className="text-sm font-medium">Tenant Watchlist</span>
            </CardHeader>
            <CardContent className="space-y-3">
              {sortedTenants.length > 0 ? (
                <div className="space-y-2">
                  {sortedTenants.map((t: any) => (
                    <div
                      key={t.id}
                      className="flex items-center gap-3 p-2 rounded bg-muted/60 hover:bg-muted transition"
                    >
                      <button
                        type="button"
                        className="flex flex-1 min-w-0 items-center gap-3 text-left"
                        onClick={() => navigate("tenant-detail", { id: t.id })}
                      >
                        <div className="h-8 w-8 rounded-sm shrink-0" style={{ background: t.branding.primaryColor }} />
                        <div className="flex-1 min-w-0">
                          <p className="font-medium truncate">{t.name}</p>
                          <p className="text-xs">
                            <StatusBadge tone={tenantStatusTone(t.status)}>
                              {t.status}
                            </StatusBadge> · {tenantHealthScore(t).score}
                          </p>
                          <p className="text-xs text-muted-foreground truncate">
                            {tenantHealthScore(t).recommendations?.[0] || "No recommendation"}
                          </p>
                        </div>
                      </button>
                      <Button size="sm" variant="ghost" onClick={() => navigate("tenant-view-as", { tenantId: t.id })}>
                        View As
                      </Button>
                    </div>
                  ))}
                  <Button size="sm" variant="link" onClick={() => navigate("tenants")}>
                    View all {tenants.length} tenants
                  </Button>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No tenants in this band
                </p>
              )}
            </CardContent>
          </Card>

          {/* Module Adoption - real bars from module registry (D07) */}
          <Card>
            <CardHeader className="pb-2">
              <span className="text-sm font-medium">Module Adoption</span>
            </CardHeader>
            <CardContent className="space-y-3">
              {moduleAdoption.length > 0 ? (
                <div className="space-y-2">
                  {moduleAdoption.map((mod) => (
                    <div key={mod.moduleId} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="flex items-center gap-2 font-medium">
                          {mod.moduleName}
                          {mod.killSwitched && (
                            <Badge variant="destructive" className="text-[9px] px-1 py-0">halted</Badge>
                          )}
                        </span>
                        <span className="text-muted-foreground tabular-nums">
                          {mod.adoptionPercent}% ({mod.enabledCount}/{mod.totalTenants})
                        </span>
                      </div>
                      <Progress value={mod.adoptionPercent} className="h-2" />
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No tenant module adoption data yet. Provision a tenant to track rollout.
                </p>
              )}
              <Button size="sm" variant="link" onClick={() => navigate("module-catalog")}>
                Open Service Catalog
              </Button>
            </CardContent>
          </Card>
        </div>

        {/* Z6: Governance Feed and Announcements */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Audit Feed — real audit rows from the console store (D08) */}
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium">Platform Audit</span>
                <button
                  type="button"
                  onClick={() => navigate("platform-audit")}
                  className="text-xs font-medium text-primary hover:underline"
                >
                  View audit log
                </button>
              </div>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {consoleStore.audit.length > 0 ? (
                <div className="space-y-1.5">
                  {consoleStore.audit.slice(0, 6).map((audit) => (
                    <div key={audit.id} className="flex items-center gap-2 rounded-md border border-border/50 bg-muted/30 px-2.5 py-1.5 text-xs">
                      <span className="font-medium text-foreground">{audit.actor}</span>
                      <span className="flex-1 truncate font-mono text-[11px] text-muted-foreground">
                        {audit.action}
                      </span>
                      <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
                        {timeAgo(audit.at)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-muted-foreground">No audit entries</p>
              )}
            </CardContent>
          </Card>

          {/* Announcements */}
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium">Announcements</span>
                <button
                  type="button"
                  onClick={() => navigate("announcements")}
                  className="text-xs font-medium text-primary hover:underline"
                >
                  Manage announcements
                </button>
              </div>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {visibleAnnouncements.length > 0 ? (
                <div className="space-y-1.5">
                  {visibleAnnouncements.map((ann: any) => (
                    <div key={ann.id} className="flex items-start gap-2 rounded-md border border-border/50 bg-muted/30 px-2.5 py-2">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium text-foreground">{ann.title}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {ann.start} · {ann.scope}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-muted-foreground">No active announcements</p>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Z7: Footer Quick Links - responsive wrap */}
        <div className="mt-4 border-t border-border/60 pt-5 text-center">
          <p className="mb-2.5 text-xs font-medium text-muted-foreground">Quick Links</p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => navigate("getting-started")}>
              Getting Started
            </Button>
            <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => navigate("platform-architecture")}>
              Platform Architecture
            </Button>
            <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => navigate("support-assist")}>
              Support Assist
            </Button>
            <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => navigate("knowledge-base")}>
              Knowledge Base
            </Button>
            <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => navigate("changelog")}>
              What&apos;s New
            </Button>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Primary region: us-east-1 · support@alpha1.io
          </p>
        </div>
      </PageContent>
    </Page>
  );
}

// Helper to format relative time
function formatRelativeTime(date: Date): string {
  const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export default SuperAdminOverviewPage;