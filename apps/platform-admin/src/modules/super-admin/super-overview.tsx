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
  BYOK_PROVIDER_CATALOG,
  INTEGRATION_CATEGORIES,
  computeFleetByokSummary,
  computeMirroredRiskPreview,
  formatDisplayCurrency,
  getCopyMirrorRulesVersion,
  getFleetByokTelemetryVersion,
  getMasterVaultVersion,
  getTenantDelegatedConnectorsVersion,
  getUiPreferencesVersion,
  readCopyMirrorRules,
  readFleetByokIssues,
  readMasterVaultMap,
  readTenantDelegatedConnectors,
  readUiPreferences,
  subscribeCopyMirrorRules,
  subscribeFleetByokTelemetry,
  subscribeMasterVault,
  subscribeTenantDelegatedConnectors,
  subscribeUiPreferences,
  updateCopyMirrorRule,
} from "@pfaas/platform-core";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Compass,
  Copy,
  DollarSign,
  Download,
  FileText,
  Layers,
  Megaphone,
  Package,
  PlugZap,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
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
import { Page, PageContent } from "@/components/platform/page";
import { openRoleGuideSheet } from "@/components/shell/role-guide-sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { DonutSeries } from "@/components/platform/charts";
import { StatusBadge, formatCompact } from "@/components/platform/status";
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

function issueStatusTone(
  status: string,
): "default" | "success" | "warning" | "danger" | "info" | "muted" {
  if (status === "down" || status === "auth_failed" || status === "revoked") return "danger";
  if (status === "degraded" || status === "rate_limited") return "warning";
  return "info";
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
  const [dockTab, setDockTab] = useState<"queues" | "tasks">("queues");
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

  const byokTelemetryVersion = useSyncExternalStore(
    subscribeFleetByokTelemetry,
    getFleetByokTelemetryVersion,
    () => 0,
  );
  const masterVaultVersion = useSyncExternalStore(
    subscribeMasterVault,
    getMasterVaultVersion,
    () => 0,
  );
  const delegatedVersion = useSyncExternalStore(
    subscribeTenantDelegatedConnectors,
    getTenantDelegatedConnectorsVersion,
    () => 0,
  );

  const byokIssues = useMemo(() => {
    void byokTelemetryVersion;
    return readFleetByokIssues();
  }, [byokTelemetryVersion]);

  const byokSummary = useMemo(() => computeFleetByokSummary(byokIssues), [byokIssues]);

  const delegatedConnectors = useMemo(() => {
    void delegatedVersion;
    return readTenantDelegatedConnectors();
  }, [delegatedVersion]);

  const vaultRecords = useMemo(() => {
    void masterVaultVersion;
    return Object.values(readMasterVaultMap());
  }, [masterVaultVersion]);

  const trippedBreakers = useMemo(
    () => vaultRecords.filter((v) => v.circuitBreakerTripped).length,
    [vaultRecords],
  );
  const degradedProviders = useMemo(
    () => vaultRecords.filter((v) => v.status === "degraded" || v.status === "down").length,
    [vaultRecords],
  );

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

  const anyQueueBreached =
    liveQueues.kyc.slaBreached ||
    liveQueues.risk.slaBreached ||
    liveQueues.payouts.slaBreached ||
    liveQueues.support.slaBreached;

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

  const latestPoint = fleetVelocitySeries[fleetVelocitySeries.length - 1];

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

  const totalMirroredExposure = useMemo(
    () => copyMirrorRules.reduce((s, r) => s + r.preview.mirroredExposureUsd, 0),
    [copyMirrorRules],
  );

  // Permission flags to avoid dead-end clicks for sub-roles
  const canManageEmergency = can("platform.emergency.manage", user);
  const canReadIncidents = can("platform.incidents.read", user);
  const canReadApprovals = can("platform.approvals.read", user);
  const canReadQueues = can("platform.queues.read", user);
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
  const hasAlertBanner =
    criticalHigh.length > 0 || engagedCount > 0 || pendingCount > 0 || trippedBreakers > 0;
  const poolSharePct = Math.max(0, 100 - byokSummary.byokSharePct);

  return (
    <Page className="gap-5">
      <PageContent className="gap-5">
        {/* ══ ZONE 1: Editorial Command Header + Single Live Alert Ribbon ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  !hasActiveIncidents
                    ? "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
                    : "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    !hasActiveIncidents
                      ? "bg-emerald-600 dark:bg-emerald-400"
                      : "bg-amber-600 dark:bg-amber-400",
                  )}
                />
                {statusLabel}
              </span>

              <button
                type="button"
                onClick={openRoleGuideSheet}
                className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-card px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
              >
                <Compass className="h-3 w-3 text-primary" />
                <span className="text-foreground">{roleProfile.title}</span>
                <span aria-hidden="true" className="text-border">·</span>
                <span className="hidden sm:inline">{roleProfile.accessLevel}</span>
                <span className="sm:hidden">Guide</span>
              </button>
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                {roleProfile.headline}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">{roleProfile.subtitle}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <div className="me-1 inline-flex items-center gap-1 text-xs text-muted-foreground">
              <span className="hidden tabular-nums xl:inline">
                Updated {fetchedAt ? formatRelativeTime(fetchedAt) : "—"}
              </span>
              <Button
                size="icon"
                variant="ghost"
                className="h-8 w-8 text-muted-foreground hover:text-foreground"
                onClick={() => data.retry()}
                aria-label="Refresh dashboard data"
                title="Refresh data"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </Button>
            </div>

            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>

            {roleProfile.secondaryAction.kind === "export-report" ? (
              <Button
                size="sm"
                variant="outline"
                onClick={handleExportPlatformReport}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                {roleProfile.secondaryAction.label}
              </Button>
            ) : (
              <Button
                size="sm"
                variant="outline"
                onClick={() => navigate(roleProfile.secondaryAction.viewId ?? "super-overview")}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                {roleProfile.secondaryAction.label}
              </Button>
            )}

            <Button
              size="sm"
              onClick={() => navigate(roleProfile.primaryAction.viewId)}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              {roleProfile.primaryAction.label}
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </header>

        {/* Conditional Unified Alert Ribbon */}
        {hasAlertBanner ? (
          <div className="flex flex-col gap-2 rounded-lg border border-amber-500/30 border-s-4 border-s-amber-600 bg-amber-500/[0.08] px-4 py-2.5 text-xs text-amber-950 dark:border-s-amber-400 dark:text-amber-100">
            <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                {criticalHigh
                  .slice(0, 2)
                  .map(
                    (inc: { id: string; title: string; started?: string; owner?: string }) => (
                      <div key={inc.id} className="flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-2">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" />
                          <span className="truncate font-medium">{inc.title}</span>
                          <span className="hidden shrink-0 text-muted-foreground sm:inline">
                            · {inc.started}
                            {inc.owner ? ` · Owner: ${inc.owner}` : ""}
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
                    ),
                  )}
              </div>

              {engagedCount > 0 || pendingCount > 0 || trippedBreakers > 0 ? (
                <div className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:border-s lg:border-amber-500/25 lg:ps-3">
                  {engagedCount > 0 || pendingCount > 0 ? (
                    <button
                      type="button"
                      disabled={!canManageEmergency}
                      onClick={() => canManageEmergency && navigate("emergency-controls")}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-md border border-amber-500/35 bg-background/70 px-2 py-1 text-[11px] font-medium text-amber-950 dark:text-amber-200",
                        canManageEmergency && "transition-colors hover:bg-background",
                      )}
                    >
                      <ShieldAlert className="h-3 w-3 text-amber-700 dark:text-amber-400" />
                      <span className="tabular-nums">
                        {engagedCount} engaged · {pendingCount} pending 2FA
                      </span>
                    </button>
                  ) : null}
                  {trippedBreakers > 0 ? (
                    <button
                      type="button"
                      onClick={() => navigate("provider-registry")}
                      className="inline-flex items-center gap-1.5 rounded-md border border-rose-500/35 bg-background/70 px-2 py-1 text-[11px] font-medium text-rose-800 transition-colors hover:bg-background dark:text-rose-300"
                    >
                      <PlugZap className="h-3 w-3" />
                      <span className="tabular-nums">{trippedBreakers} breakers tripped</span>
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* ══ ZONE 2: 4-Column Executive KPI Strip (Zero Truncation) ══ */}
        {firmTenants.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center">
              <Building2 className="mx-auto mb-3 h-10 w-10 text-muted-foreground" />
              <h3 className="font-serif text-lg font-semibold text-foreground">
                No tenants provisioned yet
              </h3>
              <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
                Provision your first prop firm tenant to populate fleet health, billing, and operational queues.
              </p>
              <Button onClick={() => navigate("create-tenant")} size="sm" className="mt-4">
                Create First Tenant
              </Button>
            </CardContent>
          </Card>
        ) : (
          <section
            aria-label="Key platform metrics"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            {/* Card 1: Platform MRR */}
            <button
              type="button"
              onClick={() => navigate("platform-financials")}
              className="group flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/50"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Platform MRR</span>
                <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary tabular-nums">
                  {activeCount} active firms
                </span>
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-foreground tabular-nums">
                {formatDisplayCurrency(mrrValue, displayCurrency, { decimals: 0 })}
              </p>
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/50 pt-2.5 text-[11px] text-muted-foreground">
                <span className="tabular-nums">
                  {formatCompact(totalTraders)} fleet traders · {firmTenants.length} total tenants
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-60 transition-opacity group-hover:text-primary group-hover:opacity-100" />
              </div>
            </button>

            {/* Card 2: Cross-Tenant Queues */}
            <button
              type="button"
              disabled={!canReadQueues}
              onClick={() => canReadQueues && navigate("cross-tenant-queues")}
              className={cn(
                "group flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors",
                canReadQueues && "hover:border-primary/40 hover:bg-sfc-low/50",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Cross-Tenant Queues
                </span>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium",
                    anyQueueBreached
                      ? "bg-rose-500/12 text-rose-700 dark:text-rose-300"
                      : "bg-emerald-600/12 text-emerald-800 dark:text-emerald-300",
                  )}
                >
                  {anyQueueBreached ? "SLA breach" : "Within SLA"}
                </span>
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-foreground tabular-nums">
                {totalOpenQueues}
              </p>
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/50 pt-2.5 text-[11px] text-muted-foreground">
                <span className="tabular-nums">
                  {liveQueues.kyc.count} KYC · {liveQueues.risk.count} Risk ·{" "}
                  {liveQueues.payouts.count} Payouts · {liveQueues.support.count} Support
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-60 transition-opacity group-hover:text-primary group-hover:opacity-100" />
              </div>
            </button>

            {/* Card 3: Governance & Operations */}
            <button
              type="button"
              disabled={!canReadApprovals}
              onClick={() => canReadApprovals && navigate("approval-center")}
              className={cn(
                "group flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors",
                canReadApprovals && "hover:border-primary/40 hover:bg-sfc-low/50",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Pending Approvals
                </span>
                <span className="shrink-0 rounded-full bg-amber-500/12 px-2 py-0.5 text-[11px] font-medium text-amber-800 tabular-nums dark:text-amber-300">
                  {openTasks.length} open tasks
                </span>
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-foreground tabular-nums">
                {pendingApprovalsCount}
              </p>
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/50 pt-2.5 text-[11px] text-muted-foreground">
                <span className="tabular-nums">
                  {failedJobs24h} failed jobs (24h) · {engagedCount} kill-switches
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-60 transition-opacity group-hover:text-primary group-hover:opacity-100" />
              </div>
            </button>

            {/* Card 4: Integrations Ecosystem */}
            <button
              type="button"
              onClick={() => navigate("integrations")}
              className="group flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/50"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Webhook SLA
                </span>
                <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground tabular-nums">
                  {byokSummary.byokSharePct}% BYOK
                </span>
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-foreground tabular-nums">
                {byokSummary.webhookSuccessRatePct}%
              </p>
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/50 pt-2.5 text-[11px] text-muted-foreground">
                <span className="tabular-nums">
                  {BYOK_PROVIDER_CATALOG.length} providers · {byokSummary.openDlqItems} DLQ ·{" "}
                  {delegatedConnectors.length} delegated
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-60 transition-opacity group-hover:text-primary group-hover:opacity-100" />
              </div>
            </button>
          </section>
        )}

        {/* ══ ZONE 3: Above-the-Fold 12-Col Primary Bento Command Canvas ══ */}
        <section
          aria-label="Fleet telemetry and triage dock"
          className="grid grid-cols-1 gap-5 lg:grid-cols-12"
        >
          {/* Left (8 cols): Fleet Revenue vs. Payout Velocity & Risk Breaches */}
          <Card className="flex flex-col border-border/80 lg:col-span-8">
            <CardHeader className="pb-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <h2 className="font-serif text-base font-semibold text-foreground">
                    Fleet Revenue vs. Payout Velocity &amp; Risk Breaches
                  </h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Multi-tenant performance ({displayCurrency} equivalent) · hover chart for monthly breakdown
                  </p>
                </div>
                <div className="inline-flex shrink-0 items-center self-start rounded-lg border border-border/80 bg-muted/60 p-0.5 text-[11px]">
                  {(["6m", "12m"] as const).map((rng) => (
                    <button
                      key={rng}
                      type="button"
                      onClick={() => setFleetChartRange(rng)}
                      className={cn(
                        "rounded-md px-2.5 py-1 font-mono uppercase transition-colors",
                        fleetChartRange === rng
                          ? "bg-card font-semibold text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {rng}
                    </button>
                  ))}
                </div>
              </div>

              {latestPoint ? (
                <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-border/70 bg-sfc-low/70 px-2.5 py-1 font-mono tabular-nums text-foreground">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: "#4a7c59" }} />
                    MRR{" "}
                    {formatDisplayCurrency(latestPoint.revenueK * 1000, displayCurrency, {
                      compact: true,
                    })}
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-border/70 bg-sfc-low/70 px-2.5 py-1 font-mono tabular-nums text-foreground">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: "#5c7a89" }} />
                    Payouts{" "}
                    {formatDisplayCurrency(latestPoint.payoutsK * 1000, displayCurrency, {
                      compact: true,
                    })}
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-border/70 bg-sfc-low/70 px-2.5 py-1 font-mono tabular-nums text-foreground">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: "#b4691e" }} />
                    {latestPoint.breaches} breaches ({latestPoint.month})
                  </span>
                </div>
              ) : null}
            </CardHeader>

            <CardContent className="flex flex-1 flex-col justify-between gap-4 pt-1">
              <div data-testid="fleet-velocity-recharts" className="h-[270px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={fleetVelocitySeries}
                    margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.7} />
                    <XAxis
                      dataKey="month"
                      tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
                      axisLine={{ stroke: "var(--border)" }}
                      tickLine={false}
                    />
                    <YAxis
                      yAxisId="usd"
                      tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => `$${v}k`}
                    />
                    <YAxis
                      yAxisId="breaches"
                      orientation="right"
                      tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "var(--popover)",
                        borderColor: "var(--border)",
                        borderRadius: "var(--radius)",
                        color: "var(--popover-foreground)",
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
                      fill="#4a7c59"
                      fillOpacity={0.16}
                      stroke="#4a7c59"
                      strokeWidth={2}
                    />
                    <Bar
                      yAxisId="usd"
                      dataKey="payoutsK"
                      name="Settled Payouts"
                      fill="#5c7a89"
                      radius={[4, 4, 0, 0]}
                      barSize={16}
                    />
                    <Line
                      yAxisId="breaches"
                      type="monotone"
                      dataKey="breaches"
                      name="Risk Breaches"
                      stroke="#b4691e"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-border/60 pt-3 text-xs">
                <button
                  type="button"
                  onClick={() => navigate("platform-financials")}
                  className="inline-flex items-center gap-1 font-medium text-muted-foreground transition-colors hover:text-primary"
                >
                  <DollarSign className="h-3.5 w-3.5" />
                  Platform Financials
                </button>
                <button
                  type="button"
                  onClick={() => navigate("payout-operations")}
                  className="inline-flex items-center gap-1 font-medium text-muted-foreground transition-colors hover:text-primary"
                >
                  <Activity className="h-3.5 w-3.5" />
                  Payout Operations
                </button>
                <button
                  type="button"
                  onClick={() => navigate("fleet-risk-exposure")}
                  className="inline-flex items-center gap-1 font-medium text-muted-foreground transition-colors hover:text-primary"
                >
                  <ShieldAlert className="h-3.5 w-3.5" />
                  Fleet Risk Exposure
                </button>
              </div>
            </CardContent>
          </Card>

          {/* Right (4 cols): Live Attention & Triage Dock */}
          <Card className="flex flex-col border-border/80 lg:col-span-4">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-serif text-base font-semibold text-foreground">
                  Attention &amp; Triage
                </h2>
                <div
                  role="tablist"
                  aria-label="Attention dock view"
                  className="inline-flex shrink-0 items-center rounded-lg border border-border/80 bg-muted/60 p-0.5 text-[11px]"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={dockTab === "queues"}
                    onClick={() => setDockTab("queues")}
                    className={cn(
                      "rounded-md px-2 py-1 font-medium whitespace-nowrap transition-colors",
                      dockTab === "queues"
                        ? "bg-card text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    Queues ({totalOpenQueues})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={dockTab === "tasks"}
                    onClick={() => setDockTab("tasks")}
                    className={cn(
                      "rounded-md px-2 py-1 font-medium whitespace-nowrap transition-colors",
                      dockTab === "tasks"
                        ? "bg-card text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    Tasks ({openTasks.length})
                  </button>
                </div>
              </div>
            </CardHeader>

            <CardContent className="flex flex-1 flex-col justify-between gap-3 pt-0">
              <div className="space-y-2.5">
                {pendingApprovalsCount > 0 && canReadApprovals ? (
                  <button
                    type="button"
                    onClick={() => navigate("approval-center")}
                    className="flex w-full items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/[0.08] px-3 py-2 text-start text-xs transition-colors hover:bg-amber-500/[0.14]"
                  >
                    <span className="flex min-w-0 items-center gap-2 font-medium text-amber-950 dark:text-amber-200">
                      <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" />
                      <span className="truncate tabular-nums">
                        {pendingApprovalsCount} approvals awaiting sign-off
                      </span>
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-amber-800 dark:text-amber-300" />
                  </button>
                ) : null}

                {dockTab === "queues" ? (
                  <div className="space-y-2">
                    {[
                      { id: "kyc", label: "KYC Reviews", icon: Users, metric: liveQueues.kyc },
                      {
                        id: "risk",
                        label: "Risk Breaches",
                        icon: AlertTriangle,
                        metric: liveQueues.risk,
                      },
                      {
                        id: "payouts",
                        label: "Pending Payouts",
                        icon: DollarSign,
                        metric: liveQueues.payouts,
                      },
                      {
                        id: "support",
                        label: "Support Tickets",
                        icon: Package,
                        metric: liveQueues.support,
                      },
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
                            "flex w-full items-center justify-between gap-3 rounded-lg border border-border/70 bg-background/60 px-3 py-2.5 text-start transition-colors",
                            canReadQueues
                              ? "hover:border-primary/40 hover:bg-sfc-low/60"
                              : "cursor-default opacity-80",
                          )}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-muted/80 text-muted-foreground">
                              <QIcon className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold text-foreground">
                                {q.label}
                              </p>
                              <p className="text-[11px] text-muted-foreground tabular-nums">
                                Oldest {formatAgeHours(q.metric.oldestHours)}
                              </p>
                            </div>
                          </div>
                          <div className="flex shrink-0 flex-col items-end gap-0.5">
                            <span className="font-mono text-sm font-semibold text-foreground tabular-nums">
                              {q.metric.count}
                            </span>
                            <span
                              className={cn(
                                "text-[10px] font-medium",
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
                ) : topTasks.length > 0 ? (
                  <div className="divide-y divide-border/60">
                    {topTasks.map((task) => (
                      <div
                        key={task.id}
                        className="flex items-center gap-2.5 py-2.5 first:pt-0 last:pb-0"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-xs font-semibold text-foreground">
                              {task.title}
                            </p>
                            <span
                              className={cn(
                                "shrink-0 text-[10px] font-medium capitalize",
                                task.priority === "urgent"
                                  ? "text-rose-700 dark:text-rose-400"
                                  : task.priority === "high"
                                    ? "text-amber-700 dark:text-amber-400"
                                    : "text-muted-foreground",
                              )}
                            >
                              {task.priority}
                            </span>
                          </div>
                          <p className="truncate text-[11px] text-muted-foreground">
                            {task.description}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-muted-foreground hover:text-foreground"
                            onClick={() => reviewTask(task.id)}
                            aria-label={`Mark "${task.title}" reviewed`}
                            title="Mark reviewed"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-[11px]"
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
                  <p className="py-8 text-center text-xs text-muted-foreground">
                    All clear — no pending operator tasks right now.
                  </p>
                )}
              </div>

              <div className="border-t border-border/60 pt-3">
                {dockTab === "queues" ? (
                  canReadQueues ? (
                    <button
                      type="button"
                      onClick={() => navigate("cross-tenant-queues")}
                      className="inline-flex w-full items-center justify-between text-xs font-medium text-primary hover:underline"
                    >
                      <span>Open full triage queue</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  ) : (
                    <span className="text-xs text-muted-foreground">Queue triage is read-only for this role</span>
                  )
                ) : (
                  <button
                    type="button"
                    onClick={() => navigate("pending-tasks")}
                    className="inline-flex w-full items-center justify-between text-xs font-medium text-primary hover:underline"
                  >
                    <span>View all ({openTasks.length}) tasks</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </CardContent>
          </Card>
        </section>

        {/* ══ ZONE 4: Slim Role-Tailored Quick Actions Command Rail ══ */}
        <section aria-label="Role workspace shortcuts" className="space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="flex flex-wrap items-baseline gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-foreground">
                Start Here · {roleProfile.title} Focus
              </h2>
              <span className="hidden text-xs text-muted-foreground md:inline">
                {roleProfile.mission}
              </span>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
            {roleProfile.shortcuts.map((sc) => {
              const liveText = sc.metricKey ? shortcutMetrics[sc.metricKey] : undefined;
              return (
                <button
                  key={sc.viewId}
                  type="button"
                  onClick={() => navigate(sc.viewId)}
                  className="group flex flex-col justify-between gap-1.5 rounded-lg border border-border/80 bg-card px-3.5 py-2.5 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/60"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold leading-snug text-foreground group-hover:text-primary">
                      {sc.label}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                  </div>
                  <div className="flex items-center gap-2">
                    {liveText ? (
                      <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] font-medium text-foreground tabular-nums">
                        {liveText}
                      </span>
                    ) : null}
                    <p className="min-w-0 truncate text-[11px] text-muted-foreground">
                      {sc.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* ══ ZONE 5: Deep-Dive Operational Workspace (Underline Tabs) ══ */}
        <section aria-label="Operational detail tabs" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70">
            <div
              className="-mb-px flex items-center gap-5 overflow-x-auto"
              role="tablist"
              aria-label="Dashboard sections"
            >
              {(
                [
                  {
                    id: "triage",
                    label: "Tenant Fleet & Risk",
                    count: firmTenants.length,
                  },
                  {
                    id: "fleet",
                    label: "Ecosystem & Modules",
                    count: BYOK_PROVIDER_CATALOG.length,
                  },
                  {
                    id: "governance",
                    label: "Governance & Audit",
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
                      "flex shrink-0 items-center gap-1.5 border-b-2 pb-2.5 text-xs font-medium whitespace-nowrap transition-colors",
                      selected
                        ? "border-primary text-foreground"
                        : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
                    )}
                  >
                    <span>{tab.label}</span>
                    <span className="rounded-full bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground tabular-nums">
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <span className="pb-2.5 text-[11px] text-muted-foreground">
              {activeTab === "triage"
                ? "Health-ranked firms, churn mix, and A-Book copy-mirroring oversight"
                : activeTab === "fleet"
                  ? "35-category BYOK & pool adoption, DLQ alerts, and module rollout"
                  : "Immutable audit trail, active notices, and governance controls"}
            </span>
          </div>

          {/* TAB 1: Tenant Fleet & Risk */}
          {activeTab === "triage" ? (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <Card className="border-border/80 lg:col-span-7">
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="font-serif text-sm font-semibold text-foreground">
                        Tenant Fleet Watchlist
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        Sorted lowest health score first for rapid intervention.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate("tenants")}
                      className="shrink-0 text-xs font-medium text-primary hover:underline"
                    >
                      All tenants ({firmTenants.length})
                    </button>
                  </div>
                </CardHeader>
                <CardContent>
                  {sortedTenants.length > 0 ? (
                    <div className="divide-y divide-border/60">
                      {sortedTenants.map((t) => {
                        const scoreInfo = tenantHealthScore(t);
                        const traderCount = getTenantTraders(t.id).length;
                        return (
                          <div
                            key={t.id}
                            className="flex flex-col gap-3 py-3 first:pt-1 last:pb-1 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="flex min-w-0 flex-1 items-center gap-3">
                              <div
                                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-xs font-semibold text-white"
                                style={{ background: t.branding.primaryColor }}
                              >
                                {t.branding.initials}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="truncate text-sm font-semibold text-foreground">
                                    {t.name}
                                  </span>
                                  <StatusBadge tone={tenantStatusTone(t.status)}>
                                    {t.status}
                                  </StatusBadge>
                                  <Badge variant="outline" className="h-5 px-1.5 text-[10px] capitalize">
                                    {t.plan}
                                  </Badge>
                                </div>
                                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                                  <span className="tabular-nums">{traderCount} traders</span>
                                  <span aria-hidden="true" className="mx-1.5">·</span>
                                  {scoreInfo.recommendations?.[0] || "Operating normally"}
                                </p>
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-end">
                              <div className="w-24">
                                <div className="mb-1 flex items-center justify-between text-[10px] font-medium">
                                  <span className="text-muted-foreground">Health</span>
                                  <span className="font-mono text-foreground tabular-nums">
                                    {scoreInfo.score}
                                  </span>
                                </div>
                                <Progress value={scoreInfo.score} className="h-1.5" />
                              </div>
                              <div className="flex items-center gap-1">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 px-2.5 text-[11px]"
                                  onClick={() => navigate("tenant-detail", { id: t.id })}
                                >
                                  Inspect
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 px-2 text-[11px]"
                                  onClick={() => navigate("tenant-view-as", { tenantId: t.id })}
                                >
                                  View As
                                </Button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="py-8 text-center text-xs text-muted-foreground">
                      No tenants require attention right now.
                    </p>
                  )}
                </CardContent>
              </Card>

              <div className="flex flex-col gap-5 lg:col-span-5">
                <Card className="border-border/80">
                  <CardHeader className="pb-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="font-serif text-sm font-semibold text-foreground">
                        Tenant Health Mix
                      </h3>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {churnRisk.high} high churn · {churnRisk.medium} watch
                      </span>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <DonutSeries
                      data={[
                        { label: "Healthy", value: tenantHealth.healthy, color: "#4a7c59" },
                        { label: "Watch", value: tenantHealth.watch, color: "#b4691e" },
                        { label: "Critical", value: tenantHealth.critical, color: "#b83230" },
                      ]}
                      aria-label="Tenant health distribution: healthy, watch, critical"
                    />
                  </CardContent>
                </Card>

                <Card data-testid="platform-copy-mirror-oversight" className="border-border/80">
                  <CardHeader className="pb-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Copy className="h-4 w-4 text-primary" />
                        <h3 className="font-serif text-sm font-semibold text-foreground">
                          A-Book Copy-Mirroring Oversight
                        </h3>
                      </div>
                      <span className="font-mono text-[11px] font-semibold text-foreground tabular-nums">
                        {formatDisplayCurrency(totalMirroredExposure, displayCurrency, {
                          compact: true,
                        })}
                      </span>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {copyMirrorRules.map((rule) => (
                      <div
                        key={rule.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-background/60 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-foreground">
                            {rule.traderName}{" "}
                            <span className="font-normal text-muted-foreground">
                              · {rule.tenantName}
                            </span>
                          </p>
                          <p className="mt-0.5 font-mono text-[11px] text-muted-foreground tabular-nums">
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
                          className="h-7 shrink-0 px-2.5 text-[11px] whitespace-nowrap"
                          onClick={() =>
                            updateCopyMirrorRule(rule.id, { enabled: !rule.enabled })
                          }
                        >
                          {rule.enabled ? "Pause" : "Resume"}
                        </Button>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              </div>
            </div>
          ) : null}

          {/* TAB 2: Ecosystem & Modules */}
          {activeTab === "fleet" ? (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <Card className="border-border/80 lg:col-span-7">
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="font-serif text-sm font-semibold text-foreground">
                        External Integrations Ecosystem
                      </h3>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {BYOK_PROVIDER_CATALOG.length}+ providers across {INTEGRATION_CATEGORIES.length}{" "}
                        categories · {byokSummary.totalActiveConnectors} active connections
                      </p>
                    </div>
                    <Badge variant="outline" className="font-mono text-[10px] tabular-nums">
                      {delegatedConnectors.length} delegated configs
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* Stacked Pool vs BYOK proportion bar */}
                  <div className="space-y-2 rounded-lg border border-border/70 bg-sfc-low/50 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-foreground">Pool vs. Tenant BYOK Split</span>
                      <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                        {byokSummary.poolCount} Pool ({poolSharePct}%) · {byokSummary.byokCount} BYOK (
                        {byokSummary.byokSharePct}%)
                      </span>
                    </div>
                    <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full transition-all"
                        style={{ width: `${poolSharePct}%`, backgroundColor: "#4a7c59" }}
                      />
                      <div
                        className="h-full transition-all"
                        style={{
                          width: `${byokSummary.byokSharePct}%`,
                          backgroundColor: "#705c30",
                        }}
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-2 pt-1 text-[11px]">
                      <div>
                        <p className="text-muted-foreground">Categories</p>
                        <p className="font-mono font-semibold text-foreground tabular-nums">
                          {INTEGRATION_CATEGORIES.length}
                        </p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Open DLQ Items</p>
                        <p className="font-mono font-semibold text-foreground tabular-nums">
                          {byokSummary.openDlqItems}
                        </p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Degraded Pool</p>
                        <p
                          className={cn(
                            "font-mono font-semibold tabular-nums",
                            degradedProviders > 0
                              ? "text-amber-700 dark:text-amber-400"
                              : "text-foreground",
                          )}
                        >
                          {degradedProviders}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Top live BYOK issues */}
                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-foreground">
                      Recent Integration &amp; DLQ Alerts
                    </p>
                    <div className="divide-y divide-border/60 rounded-lg border border-border/70">
                      {byokIssues.slice(0, 4).map((issue) => (
                        <button
                          key={issue.id}
                          type="button"
                          onClick={() => navigate("integrations")}
                          className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-start transition-colors hover:bg-sfc-low/60"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="truncate text-xs font-semibold text-foreground">
                                {issue.providerName}
                              </span>
                              <span className="text-[11px] text-muted-foreground">
                                · {issue.tenantName}
                              </span>
                            </div>
                            <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                              {issue.errorSummary}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                              {issue.dlqCount} DLQ
                            </span>
                            <StatusBadge tone={issueStatusTone(issue.status)}>
                              {issue.status.replace("_", " ")}
                            </StatusBadge>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-border/60 pt-3 text-xs">
                    <button
                      type="button"
                      onClick={() => navigate("integrations")}
                      className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                    >
                      Integrations Hub
                      <ArrowRight className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate("provider-pool")}
                      className="inline-flex items-center gap-1 font-medium text-muted-foreground hover:text-primary"
                    >
                      <Layers className="h-3.5 w-3.5" />
                      BYOK Tier Matrix
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate("provider-registry")}
                      className="inline-flex items-center gap-1 font-medium text-muted-foreground hover:text-primary"
                    >
                      <PlugZap className="h-3.5 w-3.5" />
                      Master Vault
                    </button>
                  </div>
                </CardContent>
              </Card>

              <Card className="border-border/80 lg:col-span-5">
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="font-serif text-sm font-semibold text-foreground">
                        Module Adoption &amp; Kill-Switches
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        Tenant enablement across top platform modules.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate("module-catalog")}
                      className="shrink-0 text-xs font-medium text-primary hover:underline"
                    >
                      Service Catalog
                    </button>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  {moduleAdoption.length > 0 ? (
                    <div className="space-y-3">
                      {moduleAdoption.map((mod) => (
                        <div key={mod.moduleId} className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="truncate font-medium text-foreground">
                              {mod.moduleName}
                              {mod.killSwitched ? (
                                <span className="ms-1.5 text-rose-700 dark:text-rose-400">
                                  · Halted
                                </span>
                              ) : null}
                            </span>
                            <span className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
                              {mod.adoptionPercent}% ({mod.enabledCount}/{mod.totalTenants})
                            </span>
                          </div>
                          <Progress value={mod.adoptionPercent} className="h-1.5" />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="py-8 text-center text-xs text-muted-foreground">
                      Provision a tenant to begin tracking module adoption.
                    </p>
                  )}
                </CardContent>
              </Card>
            </div>
          ) : null}

          {/* TAB 3: Governance & Audit */}
          {activeTab === "governance" ? (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <Card className="border-border/80 lg:col-span-7">
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="font-serif text-sm font-semibold text-foreground">
                        Recent Platform Audit
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        Immutable operator actions recorded across all tenants.
                      </p>
                    </div>
                    {canReadAudit ? (
                      <button
                        type="button"
                        onClick={() => navigate("platform-audit")}
                        className="shrink-0 text-xs font-medium text-primary hover:underline"
                      >
                        Full audit log
                      </button>
                    ) : null}
                  </div>
                </CardHeader>
                <CardContent>
                  {consoleStore.audit.length > 0 ? (
                    <div className="divide-y divide-border/60">
                      {consoleStore.audit.slice(0, 8).map((audit) => (
                        <div
                          key={audit.id}
                          className="flex items-start justify-between gap-3 py-2.5 text-xs first:pt-1 last:pb-1"
                        >
                          <div className="flex min-w-0 flex-1 items-start gap-2.5">
                            <span
                              aria-hidden="true"
                              className={cn(
                                "mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full",
                                audit.severity === "critical"
                                  ? "bg-rose-600 dark:bg-rose-400"
                                  : audit.severity === "warning"
                                    ? "bg-amber-600 dark:bg-amber-400"
                                    : "bg-emerald-600 dark:bg-emerald-400",
                              )}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span className="font-semibold text-foreground">{audit.actor}</span>
                                <span className="truncate font-mono text-[11px] text-primary">
                                  {audit.action}
                                </span>
                              </div>
                              <p className="truncate text-[11px] text-muted-foreground">
                                Target: {audit.target}
                              </p>
                            </div>
                          </div>
                          <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
                            {timeAgo(audit.at)}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="py-8 text-center text-xs text-muted-foreground">
                      No audit entries recorded yet.
                    </p>
                  )}
                </CardContent>
              </Card>

              <div className="flex flex-col gap-5 lg:col-span-5">
                <Card className="border-border/80">
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Megaphone className="h-4 w-4 text-primary" />
                        <h3 className="font-serif text-sm font-semibold text-foreground">
                          Active Announcements
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigate("announcements")}
                        className="shrink-0 text-xs font-medium text-primary hover:underline"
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
                            className="flex items-start gap-2.5 py-2.5 first:pt-1 last:pb-1"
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
                      <p className="py-6 text-center text-xs text-muted-foreground">
                        No active platform announcements.
                      </p>
                    )}
                  </CardContent>
                </Card>

                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    {
                      label: "Approval Center",
                      sub: `${pendingApprovalsCount} pending`,
                      viewId: "approval-center",
                      icon: ShieldCheck,
                    },
                    {
                      label: "Emergency Controls",
                      sub: `${engagedCount} engaged`,
                      viewId: "emergency-controls",
                      icon: ShieldAlert,
                    },
                    {
                      label: "Compliance Reports",
                      sub: "Audit packs",
                      viewId: "compliance-reports",
                      icon: FileText,
                    },
                    {
                      label: "AI Task Copilot",
                      sub: "31 tasks",
                      viewId: "ai-copilot",
                      icon: Sparkles,
                    },
                  ].map((item) => {
                    const ItemIcon = item.icon;
                    return (
                      <button
                        key={item.viewId}
                        type="button"
                        onClick={() => navigate(item.viewId)}
                        className="group flex flex-col items-start gap-1.5 rounded-xl border border-border/80 bg-card p-3.5 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/60"
                      >
                        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-muted/80 text-primary">
                          <ItemIcon className="h-4 w-4" />
                        </div>
                        <div>
                          <p className="text-xs font-semibold text-foreground group-hover:text-primary">
                            {item.label}
                          </p>
                          <p className="text-[11px] text-muted-foreground tabular-nums">
                            {item.sub}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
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
