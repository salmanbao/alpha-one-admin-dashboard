"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  computeMirroredRiskPreview,
  formatDisplayCurrency,
  getCopyMirrorRulesVersion,
  getUiPreferencesVersion,
  readCopyMirrorRules,
  readUiPreferences,
  subscribeCopyMirrorRules,
  subscribeUiPreferences,
  updateCopyMirrorRule,
} from "@pfaas/platform-core";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Building2,
  CheckCircle2,
  Compass,
  Copy,
  DollarSign,
  Download,
  Package,
  RefreshCw,
  ShieldCheck,
  TrendingDown,
  Users,
} from "lucide-react";
import { usePlatform } from "@/lib/platform/platform-context";
import { useOverviewData } from "@/lib/platform/overview-data";
import { can } from "@/lib/platform/permission-engine";
import {
  getRoleWorkspaceProfile,
  resolvePlatformRoleId,
  type OverviewTabId,
  type RoleShortcut,
} from "@/lib/platform/role-workspace";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { openRoleGuideSheet } from "@/components/shell/role-guide-sheet";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { DonutSeries } from "@/components/platform/charts";
import { StatusBadge, formatCompact, formatCurrency } from "@/components/platform/status";
import { healthOf, tenantForecast, tenantHealthScore } from "@/lib/platform/tenant-health";
import { effectiveSeverity } from "@/lib/platform/incident-center-store";
import { computeLiveQueueRollup } from "@/lib/platform/fleet-governance";
import {
  getTenantBreaches,
  getTenantKyc,
  getTenantPayouts,
  getTenantTickets,
  getTenantTraders,
} from "@/lib/platform/mock-data";
import { timeAgo } from "@/hooks/use-countdown";
import {
  listOpenTasks,
  reviewTask,
  startTask,
  usePendingTasksVersion,
} from "@/lib/platform/pending-tasks-store";
import { computeFleetTraderCount, formatAgeHours } from "@/lib/platform/dashboard-flow-helpers";
import { listAnnouncements } from "@/lib/platform/announcements-store";
import { useJobOverrides } from "@/lib/platform/jobs-store";
import { usePlans } from "@/lib/platform/plan-catalog-store";
import { recordAudit, useConsoleStore } from "@/lib/platform/console-store";
import { tenantModuleCatalog } from "@/lib/platform/module-catalog";
import { useKillSwitches } from "@/lib/platform/module-kill-switch-store";
import { computeModuleAdoption } from "@/lib/platform/module-adoption";
import { exportToCsv } from "@/lib/platform/export-utils";
import { cn } from "@/lib/utils";

function tenantStatusTone(
  status: string,
): "default" | "success" | "warning" | "danger" | "info" | "muted" {
  if (status === "active") return "success";
  if (status === "suspended" || status === "terminated") return "danger";
  if (status === "trial" || status === "onboarding" || status === "invited") return "warning";
  return "default";
}

export function SuperAdminOverviewPage() {
  const { navigate, user } = usePlatform();
  const data = useOverviewData();
  const plans = usePlans();
  const consoleStore = useConsoleStore();
  useJobOverrides();
  usePendingTasksVersion();

  const roleId = resolvePlatformRoleId(user);
  const roleProfile = getRoleWorkspaceProfile(user);
  const [activeTab, setActiveTab] = useState<OverviewTabId>(roleProfile.defaultTab);
  const [fleetChartRange, setFleetChartRange] = useState<"6m" | "12m">("12m");

  const uiPrefsVersion = useSyncExternalStore(
    subscribeUiPreferences,
    getUiPreferencesVersion,
    () => 0,
  );
  const displayCurrency = useMemo(() => {
    void uiPrefsVersion;
    return readUiPreferences().currency;
  }, [uiPrefsVersion]);

  const copyMirrorVersion = useSyncExternalStore(
    subscribeCopyMirrorRules,
    getCopyMirrorRulesVersion,
    () => 0,
  );
  const copyMirrorRules = useMemo(() => {
    void copyMirrorVersion;
    return readCopyMirrorRules().map((r) => ({
      ...r,
      preview: computeMirroredRiskPreview(r),
    }));
  }, [copyMirrorVersion]);

  // Align default workspace tab whenever the operator switches roles
  useEffect(() => {
    setActiveTab(roleProfile.defaultTab);
  }, [roleId, roleProfile.defaultTab]);

  // --- Operational Status & Incidents ---
  const incidentState = data.incidentState || { overrides: {}, acks: {} };
  const openIncidents = (data.incidents || []).filter(
    (i: { id: string; severity: string }) =>
      !["resolved"].includes(effectiveSeverity(i as never, incidentState.overrides)),
  );
  const criticalHigh = openIncidents.filter((i: { id: string; severity: string }) => {
    const sev = effectiveSeverity(i as never, incidentState.overrides);
    return sev === "critical" || sev === "high";
  });
  const hasActiveIncidents = criticalHigh.length > 0;
  const statusLabel = hasActiveIncidents
    ? `${criticalHigh.length} active ${criticalHigh.length === 1 ? "incident" : "incidents"}`
    : "All systems operational";

  // --- Fleet KPIs ---
  const tenants = data.tenants || [];
  const firmTenants = useMemo(() => tenants.filter((t) => t.id !== "platform"), [tenants]);
  const mrrValue =
    data.mrrValue ||
    firmTenants.reduce((sum, t) => {
      const plan = plans.find((p) => p.id === t.plan);
      return sum + (plan ? plan.priceMonthly : 0);
    }, 0);
  const activeCount = firmTenants.filter((t) => t.status === "active").length;
  const totalTraders = useMemo(
    () => computeFleetTraderCount(firmTenants, getTenantTraders),
    [firmTenants],
  );
  const pendingApprovalsCount =
    consoleStore.approvals?.filter((a) => a.status === "pending_approval").length ?? 0;

  const engagedCount = Object.values(consoleStore.controls || {}).filter(
    (c) => c === "engaged",
  ).length;
  const pendingCount = Object.values(consoleStore.controls || {}).filter(
    (c) => c === "pending_approval",
  ).length;

  const failedJobs24h = (
    Object.values(data.jobs || {}) as Array<{ status?: string; createdAt?: string }>
  ).filter(
    (job) =>
      job.status === "failed" &&
      Date.now() - new Date(job.createdAt || 0).getTime() <= 24 * 60 * 60 * 1000,
  ).length;

  const openTasks = listOpenTasks();
  const topTasks = openTasks.slice(0, 5);

  const liveQueues = useMemo(() => {
    const kycTimestamps: string[] = [];
    const riskTimestamps: string[] = [];
    const payoutTimestamps: string[] = [];
    const supportTimestamps: string[] = [];
    for (const f of firmTenants) {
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
    return computeLiveQueueRollup({
      kycTimestamps,
      riskTimestamps,
      payoutTimestamps,
      supportTimestamps,
    });
  }, [firmTenants]);

  const totalOpenQueues =
    liveQueues.kyc.count +
    liveQueues.risk.count +
    liveQueues.payouts.count +
    liveQueues.support.count;

  const fleetVelocitySeries = useMemo(() => {
    const full12m = [
      { month: "JUN 24", revenueK: 210, payoutsK: 72, breaches: 18 },
      { month: "JUL 24", revenueK: 228, payoutsK: 81, breaches: 21 },
      { month: "AUG 24", revenueK: 245, payoutsK: 88, breaches: 19 },
      { month: "SEP 24", revenueK: 266, payoutsK: 94, breaches: 24 },
      { month: "OCT 24", revenueK: 288, payoutsK: 103, breaches: 22 },
      { month: "NOV 24", revenueK: 306, payoutsK: 112, breaches: 27 },
      { month: "DEC 24", revenueK: 325, payoutsK: 119, breaches: 25 },
      { month: "JAN 25", revenueK: 348, payoutsK: 128, breaches: 29 },
      { month: "FEB 25", revenueK: 365, payoutsK: 134, breaches: 26 },
      { month: "MAR 25", revenueK: 389, payoutsK: 141, breaches: 23 },
      { month: "APR 25", revenueK: 410, payoutsK: 149, breaches: 20 },
      { month: "MAY 25", revenueK: 482, payoutsK: 168, breaches: 17 },
    ];
    return fleetChartRange === "6m" ? full12m.slice(-6) : full12m;
  }, [fleetChartRange]);

  const tenantHealth = useMemo(() => {
    const counts: Record<string, number> = { healthy: 0, watch: 0, critical: 0 };
    for (const t of firmTenants) {
      const h = healthOf(t);
      counts[h] = (counts[h] || 0) + 1;
    }
    return counts;
  }, [firmTenants]);

  const churnRisk = useMemo(() => {
    let high = 0;
    let medium = 0;
    for (const t of firmTenants) {
      const forecast = tenantForecast(t);
      if (forecast.churnRisk === "high") high++;
      else if (forecast.churnRisk === "medium") medium++;
    }
    return { high, medium };
  }, [firmTenants]);

  const sortedTenants = useMemo(() => {
    const bandOrder: Record<string, number> = { critical: 0, watch: 1, healthy: 2 };
    return [...firmTenants]
      .sort((a, b) => {
        const ha = healthOf(a);
        const hb = healthOf(b);
        if (bandOrder[ha] !== bandOrder[hb]) return bandOrder[ha] - bandOrder[hb];
        return tenantHealthScore(a).score - tenantHealthScore(b).score;
      })
      .slice(0, 6);
  }, [firmTenants]);

  const visibleAnnouncements = (data.announcements || listAnnouncements())
    .filter((a) => a.status === "visible")
    .slice(0, 5);

  const killSwitches = useKillSwitches();
  const moduleAdoption = useMemo(
    () => computeModuleAdoption(firmTenants, tenantModuleCatalog, killSwitches, 8),
    [firmTenants, killSwitches],
  );

  // Permission flags to avoid dead-end clicks for sub-roles
  const canManageEmergency = can("platform.emergency.manage", user);
  const canReadIncidents = can("platform.incidents.read", user);
  const canReadApprovals = can("platform.approvals.read", user);
  const canReadQueues = can("platform.queues.read", user);
  const canReadJobs = can("platform.jobs.read", user);
  const canReadAudit = can("platform.audit.read", user);

  const shortcutMetrics: Record<NonNullable<RoleShortcut["metricKey"]>, string> = {
    activeTenants: `${activeCount} active`,
    pendingApprovals: `${pendingApprovalsCount} pending`,
    openQueues: `${totalOpenQueues} open`,
    openIncidents: `${criticalHigh.length} active`,
    failedJobs: `${failedJobs24h} failed`,
    openTasks: `${openTasks.length} open`,
    payoutQueue: `${liveQueues.payouts.count} pending`,
    supportQueue: `${liveQueues.support.count} open`,
    kycQueue: `${liveQueues.kyc.count} waiting`,
    riskQueue: `${liveQueues.risk.count} flagged`,
    auditCount: `${consoleStore.audit.length} recent`,
  };

  const handleExportPlatformReport = () => {
    const rows = firmTenants.map((t) => ({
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
      `pfaas-platform-snapshot-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    recordAudit({
      actor: user.name,
      action: "platform.report.exported",
      target: "platform-report-snapshot",
      severity: "info",
      detail: `Exported platform snapshot (${rows.length} tenants) as ${roleProfile.title}.`,
    });
  };

  const fetchedAt = data.fetchedAt;

  return (
    <Page className="gap-6">
      <PageHeader
        title={roleProfile.headline}
        description={roleProfile.subtitle}
        icon={BarChart3}
        actions={
          <>
            <Button
              size="sm"
              variant="ghost"
              onClick={openRoleGuideSheet}
              className="h-8 gap-1.5 px-3 text-xs text-muted-foreground hover:text-foreground whitespace-nowrap shrink-0"
            >
              <Compass className="h-3.5 w-3.5" />
              Role Guide
            </Button>
            {roleProfile.secondaryAction.kind === "export-report" ? (
              <Button
                size="sm"
                variant="outline"
                onClick={handleExportPlatformReport}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                {roleProfile.secondaryAction.label}
              </Button>
            ) : (
              <Button
                size="sm"
                variant="outline"
                onClick={() => navigate(roleProfile.secondaryAction.viewId ?? "super-overview")}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap shrink-0"
              >
                {roleProfile.secondaryAction.label}
              </Button>
            )}
            <Button
              size="sm"
              onClick={() => navigate(roleProfile.primaryAction.viewId)}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap shrink-0"
            >
              {roleProfile.primaryAction.label}
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </>
        }
      />

      <PageContent className="gap-6">
        {/* Z0: Quiet operational context strip (unboxed inline metadata) */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-y border-border/60 py-2.5 text-xs">
          <div
            className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-muted-foreground"
            role="status"
            aria-live="polite"
          >
            <span
              className={cn(
                "font-medium",
                !hasActiveIncidents
                  ? "text-emerald-700 dark:text-emerald-400"
                  : "text-amber-700 dark:text-amber-400",
              )}
            >
              {statusLabel}
            </span>
            <span aria-hidden="true" className="text-border">·</span>
            <button
              type="button"
              onClick={openRoleGuideSheet}
              className="transition-colors hover:text-foreground"
            >
              Role: <span className="font-medium text-foreground">{roleProfile.title}</span>{" "}
              <span className="hidden sm:inline">({roleProfile.accessLevel})</span>
            </button>
            <span aria-hidden="true" className="hidden text-border md:inline">·</span>
            {canManageEmergency ? (
              <button
                type="button"
                onClick={() => navigate("emergency-controls")}
                className="hidden transition-colors hover:text-foreground md:inline"
              >
                Emergency controls:{" "}
                <span className="font-mono font-medium text-foreground tabular-nums">
                  {engagedCount}
                </span>{" "}
                engaged
                {pendingCount > 0 ? (
                  <span>
                    ,{" "}
                    <span className="font-mono font-medium text-amber-700 dark:text-amber-400 tabular-nums">
                      {pendingCount}
                    </span>{" "}
                    pending
                  </span>
                ) : null}
              </button>
            ) : (
              <span className="hidden md:inline">
                Emergency controls:{" "}
                <span className="font-mono font-medium text-foreground tabular-nums">
                  {engagedCount}
                </span>{" "}
                engaged
              </span>
            )}
          </div>

          <div className="flex items-center gap-3 text-muted-foreground">
            <span className="inline-flex items-center gap-1 tabular-nums">
              <span className="hidden sm:inline">
                Updated {fetchedAt ? formatRelativeTime(fetchedAt) : "—"}
              </span>
              <Button
                size="icon"
                variant="ghost"
                className="h-6 w-6 text-muted-foreground hover:text-foreground"
                onClick={() => data.retry()}
                aria-label="Refresh dashboard data"
                title="Refresh data"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </Button>
            </span>
            {canReadIncidents ? (
              <button
                type="button"
                onClick={() => navigate("incident-center")}
                className="inline-flex items-center gap-1 whitespace-nowrap font-medium text-primary hover:underline"
              >
                Incident Center
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
        </div>

        {/* Z1: Conditional high-priority callout */}
        {criticalHigh.length > 0 || engagedCount > 0 || pendingCount > 0 ? (
          <div className="flex flex-col gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-950 dark:text-amber-200">
            {criticalHigh.slice(0, 2).map((inc: { id: string; title: string; started?: string; owner?: string }) => (
              <div key={inc.id} className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" />
                  <span className="truncate font-medium">{inc.title}</span>
                  <span className="hidden text-muted-foreground sm:inline">
                    · {inc.started} · Owner: {inc.owner}
                  </span>
                </div>
                {canReadIncidents ? (
                  <button
                    type="button"
                    onClick={() => navigate("incident-center")}
                    className="shrink-0 font-medium text-amber-900 hover:underline dark:text-amber-300"
                  >
                    Inspect
                  </button>
                ) : null}
              </div>
            ))}
            {engagedCount > 0 || pendingCount > 0 ? (
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" />
                  <span>
                    Emergency controls active:{" "}
                    <strong className="font-semibold">{engagedCount} engaged</strong> ·{" "}
                    <strong className="font-semibold">{pendingCount} awaiting 2FA approval</strong>
                  </span>
                </div>
                {canManageEmergency ? (
                  <button
                    type="button"
                    onClick={() => navigate("emergency-controls")}
                    className="shrink-0 font-medium text-amber-900 hover:underline dark:text-amber-300"
                  >
                    Manage controls
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Z2: Role-Tailored Start Here Workspace Shortcuts */}
        <section aria-label="Role workspace shortcuts" className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Start Here · {roleProfile.title} Focus
              </h2>
              <p className="text-xs text-muted-foreground">{roleProfile.mission}</p>
            </div>
            <button
              type="button"
              onClick={openRoleGuideSheet}
              className="hidden whitespace-nowrap text-xs font-medium text-primary hover:underline sm:inline"
            >
              View role permissions
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {roleProfile.shortcuts.map((sc) => {
              const liveText = sc.metricKey ? shortcutMetrics[sc.metricKey] : undefined;
              return (
                <button
                  key={sc.viewId}
                  type="button"
                  onClick={() => navigate(sc.viewId)}
                  className="group flex flex-col justify-between rounded-lg border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-foreground group-hover:text-primary">
                        {sc.label}
                      </span>
                      {liveText ? (
                        <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
                          {liveText}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                      {sc.description}
                    </p>
                  </div>
                  <div className="mt-3 flex items-center gap-1 text-xs font-medium text-primary">
                    <span>{sc.ctaLabel}</span>
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Z3: Key Platform Metrics */}
        {firmTenants.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center">
              <Building2 className="mx-auto mb-3 h-10 w-10 text-muted-foreground" />
              <h3 className="text-base font-semibold">No tenants provisioned yet</h3>
              <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
                Provision your first prop firm tenant to populate fleet health, billing, and operational queues.
              </p>
              <Button onClick={() => navigate("create-tenant")} size="sm" className="mt-4">
                Create First Tenant
              </Button>
            </CardContent>
          </Card>
        ) : (
          <section aria-label="Key platform metrics" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <MetricCard
              label="Active Tenants"
              value={activeCount}
              icon={Building2}
              tone="positive"
              onClick={() => navigate("tenants")}
            />
            <MetricCard
              label="Fleet Traders"
              value={formatCompact(totalTraders)}
              icon={Users}
              tone="positive"
              onClick={() => navigate("tenant-health")}
            />
            <MetricCard
              label="Platform MRR"
              value={formatCurrency(mrrValue)}
              icon={DollarSign}
              tone="positive"
              onClick={() => navigate("platform-financials")}
            />
            <MetricCard
              label="Open Queues"
              value={totalOpenQueues}
              icon={Activity}
              tone={totalOpenQueues > 0 ? "warning" : "positive"}
              onClick={canReadQueues ? () => navigate("cross-tenant-queues") : undefined}
            />
            <MetricCard
              label="Pending Approvals"
              value={pendingApprovalsCount}
              icon={ShieldCheck}
              tone={pendingApprovalsCount > 0 ? "warning" : "default"}
              onClick={canReadApprovals ? () => navigate("approval-center") : undefined}
            />
            <MetricCard
              label="Failed Jobs (24h)"
              value={failedJobs24h}
              icon={TrendingDown}
              tone={failedJobs24h > 0 ? "negative" : "default"}
              onClick={canReadJobs ? () => navigate("jobs-dashboard") : undefined}
            />
          </section>
        )}

        {/* Z4: Focused Segmented Workspace Views (replaces long stacked widget wall) */}
        <section aria-label="Operational detail tabs" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-3">
            <div
              className="inline-flex items-center gap-1 rounded-lg bg-muted/70 p-1"
              role="tablist"
              aria-label="Dashboard sections"
            >
              {(
                [
                  {
                    id: "triage",
                    label: "Priority & Triage",
                    count: totalOpenQueues + openTasks.length,
                  },
                  {
                    id: "fleet",
                    label: "Fleet & Revenue",
                    count: firmTenants.length,
                  },
                  {
                    id: "governance",
                    label: "Governance & Activity",
                    count: consoleStore.audit.length,
                  },
                ] as const
              ).map((tab) => {
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setActiveTab(tab.id)}
                    className={cn(
                      "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors",
                      selected
                        ? "bg-card text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <span>{tab.label}</span>
                    <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <span className="text-xs text-muted-foreground">
              Showing{" "}
              {activeTab === "triage"
                ? "live cross-tenant backlogs and open operator tasks"
                : activeTab === "fleet"
                  ? "revenue trajectory, tenant health watchlist, and module rollout"
                  : "recent immutable audit events and fleet announcements"}
            </span>
          </div>

          {activeTab === "triage" ? (
            <div className="grid gap-5 lg:grid-cols-2">
              {/* Left: Cross-Tenant Queues */}
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-foreground">Cross-Tenant Queues</h3>
                      <p className="text-xs text-muted-foreground">
                        Unified backlog across every live firm — click a queue to triage.
                      </p>
                    </div>
                    {canReadQueues ? (
                      <button
                        type="button"
                        onClick={() => navigate("cross-tenant-queues")}
                        className="whitespace-nowrap text-xs font-medium text-primary hover:underline"
                      >
                        Open triage
                      </button>
                    ) : null}
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {[
                      { id: "kyc", label: "KYC Reviews", icon: Users, metric: liveQueues.kyc },
                      { id: "risk", label: "Risk Breaches", icon: AlertTriangle, metric: liveQueues.risk },
                      { id: "payouts", label: "Pending Payouts", icon: DollarSign, metric: liveQueues.payouts },
                      { id: "support", label: "Support Tickets", icon: Package, metric: liveQueues.support },
                    ].map((q) => {
                      const QIcon = q.icon;
                      return (
                        <button
                          key={q.id}
                          type="button"
                          disabled={!canReadQueues}
                          onClick={() =>
                            canReadQueues && navigate("cross-tenant-queues", { queue: q.id })
                          }
                          className={cn(
                            "rounded-lg border border-border/70 bg-background/60 p-3.5 text-start transition-colors",
                            canReadQueues
                              ? "hover:border-primary/40 hover:bg-muted/40"
                              : "cursor-default opacity-80",
                          )}
                        >
                          <div className="mb-2 flex items-center justify-between gap-2">
                            <span className="flex items-center gap-2 text-xs font-medium text-foreground">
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
                                  ? "text-rose-700 dark:text-rose-400"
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
                </CardContent>
              </Card>

              {/* Right: Pending Tasks */}
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-foreground">Pending Operator Tasks</h3>
                      <p className="text-xs text-muted-foreground">
                        Action items queued for review across operations and compliance.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate("pending-tasks")}
                      className="whitespace-nowrap text-xs font-medium text-primary hover:underline"
                    >
                      View all ({openTasks.length})
                    </button>
                  </div>
                </CardHeader>
                <CardContent>
                  {topTasks.length > 0 ? (
                    <div className="divide-y divide-border/60">
                      {topTasks.map((task) => (
                        <div
                          key={task.id}
                          className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <p className="truncate text-sm font-medium text-foreground">
                                {task.title}
                              </p>
                              <span
                                className={cn(
                                  "shrink-0 text-[11px] font-medium capitalize",
                                  task.priority === "urgent"
                                    ? "text-rose-700 dark:text-rose-400"
                                    : task.priority === "high"
                                      ? "text-amber-700 dark:text-amber-400"
                                      : "text-muted-foreground",
                                )}
                              >
                                · {task.priority}
                              </span>
                            </div>
                            <p className="truncate text-xs text-muted-foreground">
                              {task.description}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                              onClick={() => reviewTask(task.id)}
                              aria-label={`Mark "${task.title}" reviewed`}
                              title="Mark reviewed"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 px-2.5 text-xs"
                              onClick={() => {
                                startTask(task.id);
                                navigate(task.route);
                              }}
                            >
                              Open
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="py-8 text-center text-sm text-muted-foreground">
                      All clear — no pending operator tasks right now.
                    </p>
                  )}
                </CardContent>
              </Card>
            </div>
          ) : null}

          {activeTab === "fleet" ? (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                <Card className="lg:col-span-8">
                  <CardHeader className="pb-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-foreground">
                          Fleet Revenue vs. Payout Velocity &amp; Risk Breaches
                        </h3>
                        <p className="text-xs text-muted-foreground">
                          Interactive multi-tenant telemetry ({displayCurrency} equivalent) · hover bars &amp; lines for monthly breakdown
                        </p>
                      </div>
                      <div className="inline-flex rounded-md border bg-muted/40 p-0.5 text-[11px]">
                        {(["6m", "12m"] as const).map((rng) => (
                          <button
                            key={rng}
                            type="button"
                            onClick={() => setFleetChartRange(rng)}
                            className={cn(
                              "rounded px-2 py-0.5 font-mono uppercase transition-colors",
                              fleetChartRange === rng
                                ? "bg-background font-semibold text-foreground shadow-xs"
                                : "text-muted-foreground hover:text-foreground",
                            )}
                          >
                            {rng}
                          </button>
                        ))}
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div data-testid="fleet-velocity-recharts" className="h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <ComposedChart
                          data={fleetVelocitySeries}
                          margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                        >
                          <CartesianGrid
                            strokeDasharray="3 3"
                            stroke="hsl(var(--border))"
                            opacity={0.5}
                          />
                          <XAxis
                            dataKey="month"
                            tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                          />
                          <YAxis
                            yAxisId="usd"
                            tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                            tickFormatter={(v) => `$${v}k`}
                          />
                          <YAxis
                            yAxisId="breaches"
                            orientation="right"
                            tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                          />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: "hsl(var(--card))",
                              borderColor: "hsl(var(--border))",
                              borderRadius: "8px",
                              fontSize: "12px",
                            }}
                            formatter={(val: number, name: string) =>
                              name === "Risk Breaches"
                                ? [`${val} breaches`, name]
                                : [
                                    formatDisplayCurrency(val * 1000, displayCurrency, {
                                      compact: true,
                                    }),
                                    name,
                                  ]
                            }
                          />
                          <Legend wrapperStyle={{ fontSize: "11px" }} />
                          <Area
                            yAxisId="usd"
                            type="monotone"
                            dataKey="revenueK"
                            name="Platform MRR"
                            fill="#10b981"
                            fillOpacity={0.14}
                            stroke="#10b981"
                            strokeWidth={2}
                          />
                          <Bar
                            yAxisId="usd"
                            dataKey="payoutsK"
                            name="Settled Payouts"
                            fill="#3b82f6"
                            radius={[4, 4, 0, 0]}
                            barSize={16}
                          />
                          <Line
                            yAxisId="breaches"
                            type="monotone"
                            dataKey="breaches"
                            name="Risk Breaches"
                            stroke="#f59e0b"
                            strokeWidth={2}
                            dot={{ r: 3 }}
                          />
                        </ComposedChart>
                      </ResponsiveContainer>
                    </div>
                  </CardContent>
                </Card>

                <Card className="lg:col-span-4">
                  <CardHeader className="pb-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="text-sm font-semibold text-foreground">Tenant Health Mix</h3>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {churnRisk.high} high churn · {churnRisk.medium} watch
                      </span>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <DonutSeries
                      data={[
                        { label: "Healthy", value: tenantHealth.healthy, color: "#16a34a" },
                        { label: "Watch", value: tenantHealth.watch, color: "#ca8a04" },
                        { label: "Critical", value: tenantHealth.critical, color: "#dc2626" },
                      ]}
                      aria-label="Tenant health distribution: healthy, watch, critical"
                    />
                  </CardContent>
                </Card>
              </div>

              {/* Cross-Firm A-Book Copy-Mirroring Oversight */}
              <Card data-testid="platform-copy-mirror-oversight">
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Copy className="h-4 w-4 text-primary" />
                      <div>
                        <h3 className="text-sm font-semibold text-foreground">
                          Cross-Firm A-Book Copy-Mirroring Oversight
                        </h3>
                        <p className="text-xs text-muted-foreground">
                          Live mirrored LP exposure synced across tenant Prop Admin studios
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
                      Total Mirrored:{" "}
                      {formatDisplayCurrency(
                        copyMirrorRules.reduce(
                          (s, r) => s + r.preview.mirroredExposureUsd,
                          0,
                        ),
                        displayCurrency,
                        { compact: true },
                      )}
                    </span>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                    {copyMirrorRules.map((rule) => (
                      <div
                        key={rule.id}
                        className="flex items-center justify-between gap-2 rounded-lg border bg-background/70 px-3 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-foreground">
                            {rule.traderName}{" "}
                            <span className="font-normal text-muted-foreground">
                              · {rule.tenantName}
                            </span>
                          </p>
                          <p className="mt-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
                            {rule.lpTarget} · {rule.multiplier}x ·{" "}
                            {formatDisplayCurrency(
                              rule.preview.mirroredExposureUsd,
                              displayCurrency,
                              { compact: true },
                            )}
                          </p>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant={rule.enabled ? "outline" : "secondary"}
                          className="h-7 shrink-0 px-2 text-[11px] whitespace-nowrap"
                          onClick={() =>
                            updateCopyMirrorRule(rule.id, { enabled: !rule.enabled })
                          }
                        >
                          {rule.enabled ? "Pause" : "Resume"}
                        </Button>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                <Card>
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-foreground">Tenant Watchlist</h3>
                      <button
                        type="button"
                        onClick={() => navigate("tenants")}
                        className="text-xs font-medium text-primary hover:underline"
                      >
                        View all ({firmTenants.length})
                      </button>
                    </div>
                  </CardHeader>
                  <CardContent>
                    {sortedTenants.length > 0 ? (
                      <div className="divide-y divide-border/60">
                        {sortedTenants.map((t) => {
                          const scoreInfo = tenantHealthScore(t);
                          return (
                            <div
                              key={t.id}
                              className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0"
                            >
                              <button
                                type="button"
                                className="flex min-w-0 flex-1 items-center gap-3 text-start"
                                onClick={() => navigate("tenant-detail", { id: t.id })}
                              >
                                <div
                                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-xs font-semibold text-white"
                                  style={{ background: t.branding.primaryColor }}
                                >
                                  {t.branding.initials}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2">
                                    <p className="truncate text-sm font-medium text-foreground">
                                      {t.name}
                                    </p>
                                    <StatusBadge tone={tenantStatusTone(t.status)}>
                                      {t.status}
                                    </StatusBadge>
                                    <span className="font-mono text-xs text-muted-foreground tabular-nums">
                                      Score {scoreInfo.score}
                                    </span>
                                  </div>
                                  <p className="truncate text-xs text-muted-foreground">
                                    {scoreInfo.recommendations?.[0] || "Operating normally"}
                                  </p>
                                </div>
                              </button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 shrink-0 text-xs"
                                onClick={() => navigate("tenant-view-as", { tenantId: t.id })}
                              >
                                View As
                              </Button>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="py-6 text-center text-sm text-muted-foreground">
                        No tenants require attention right now.
                      </p>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-foreground">Module Adoption</h3>
                      <button
                        type="button"
                        onClick={() => navigate("module-catalog")}
                        className="text-xs font-medium text-primary hover:underline"
                      >
                        Service Catalog
                      </button>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {moduleAdoption.length > 0 ? (
                      <div className="space-y-2.5">
                        {moduleAdoption.map((mod) => (
                          <div key={mod.moduleId} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-medium text-foreground">
                                {mod.moduleName}
                                {mod.killSwitched ? (
                                  <span className="ms-1.5 text-rose-700 dark:text-rose-400">
                                    · Halted
                                  </span>
                                ) : null}
                              </span>
                              <span className="text-muted-foreground tabular-nums">
                                {mod.adoptionPercent}% ({mod.enabledCount}/{mod.totalTenants})
                              </span>
                            </div>
                            <Progress value={mod.adoptionPercent} className="h-1.5" />
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="py-6 text-center text-sm text-muted-foreground">
                        Provision a tenant to begin tracking module adoption.
                      </p>
                    )}
                  </CardContent>
                </Card>
              </div>
            </div>
          ) : null}

          {activeTab === "governance" ? (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <Card>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-foreground">Recent Platform Audit</h3>
                    {canReadAudit ? (
                      <button
                        type="button"
                        onClick={() => navigate("platform-audit")}
                        className="text-xs font-medium text-primary hover:underline"
                      >
                        Full audit log
                      </button>
                    ) : null}
                  </div>
                </CardHeader>
                <CardContent>
                  {consoleStore.audit.length > 0 ? (
                    <div className="divide-y divide-border/60">
                      {consoleStore.audit.slice(0, 7).map((audit) => (
                        <div
                          key={audit.id}
                          className="flex items-center gap-3 py-2 text-xs first:pt-0 last:pb-0"
                        >
                          <span className="shrink-0 font-medium text-foreground">
                            {audit.actor}
                          </span>
                          <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-muted-foreground">
                            {audit.action}
                          </span>
                          <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
                            {timeAgo(audit.at)}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="py-6 text-center text-sm text-muted-foreground">
                      No audit entries recorded yet.
                    </p>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-foreground">Active Announcements</h3>
                    <button
                      type="button"
                      onClick={() => navigate("announcements")}
                      className="text-xs font-medium text-primary hover:underline"
                    >
                      Manage
                    </button>
                  </div>
                </CardHeader>
                <CardContent>
                  {visibleAnnouncements.length > 0 ? (
                    <div className="divide-y divide-border/60">
                      {visibleAnnouncements.map((ann) => (
                        <div
                          key={ann.id}
                          className="flex items-start gap-2.5 py-2.5 first:pt-0 last:pb-0"
                        >
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-medium text-foreground">
                              {ann.title}
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              {ann.start} · {ann.scope}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="py-6 text-center text-sm text-muted-foreground">
                      No active platform announcements.
                    </p>
                  )}
                </CardContent>
              </Card>
            </div>
          ) : null}
        </section>
      </PageContent>
    </Page>
  );
}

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