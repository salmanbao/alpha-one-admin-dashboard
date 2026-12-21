"use client";

/**
 * Platform Operations Home — real-time operational console.
 *
 * Focuses on live infrastructure health, operational signals, cross-tenant
 * queues, and severity-ranked attention items — cleanly tailored so both
 * Super Admin and Tenant Operator only see interactive actions they are
 * permitted to open (zero dead-end Forbidden clicks).
 */

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { StatusBadge } from "@/components/platform/status";
import {
  getTenantPayouts,
  getTenantKyc,
  getTenantTickets,
  getTenantBreaches,
} from "@/lib/platform/mock-data";
import { useTenants } from "@/lib/platform/tenant-store";
import { formatControlKeyLabel } from "@/lib/platform/dashboard-flow-helpers";
import {
  PLATFORM_FACTS,
  PLATFORM_SERVICES,
  deriveAttention,
  type AttentionItem,
  type PlatformService,
  type QueueCounts,
} from "@/lib/platform/operations-signals";
import { useJobOverrides, effectiveJobs } from "@/lib/platform/jobs-store";
import { readIncidents } from "@/lib/platform/incident-center-store";
import { useConsoleStore, type ControlKey } from "@/lib/platform/console-store";
import { useApprovalRequests, pendingApprovals } from "@/components/platform/approval-flow";
import {
  Activity,
  Server,
  Database,
  Zap,
  Globe,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Cpu,
  HardDrive,
  GitBranch,
  ArrowRight,
  Bell,
  RefreshCw,
  Lock,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { ComponentType } from "react";

const serviceIcon: Record<string, ComponentType<{ className?: string }>> = {
  "api-gateway": Globe,
  database: Database,
  "database-replica": Database,
  "mt5-bridge": Zap,
  "ctrader-gateway": Zap,
  "payment-processor": Globe,
  "kyc-provider": ShieldCheck,
  "ai-engine": Cpu,
  "notification-service": Bell,
  cache: Zap,
  "event-bus": Activity,
  "worker-pool": Cpu,
  "identity-provider": ShieldCheck,
  "document-generator": HardDrive,
  queue: Server,
  cdn: Globe,
};

const statusLabel: Record<PlatformService["status"], string> = {
  operational: "Operational",
  degraded: "Degraded",
  down: "Down",
};

const statusTone: Record<PlatformService["status"], "success" | "warning" | "danger"> = {
  operational: "success",
  degraded: "warning",
  down: "danger",
};

const severityTone = (s: AttentionItem["severity"]) =>
  s === "critical" ? "danger" : s === "warning" ? "warning" : "info";

const severityIcon: Record<AttentionItem["severity"], ComponentType<{ className?: string }>> = {
  critical: XCircle,
  warning: AlertTriangle,
  info: Bell,
};

const HOUR_MS = 3_600_000;

/** Route permission gate matching super-admin-module.ts so sub-roles never hit dead-end links. */
const VIEW_REQUIRED_PERMISSION: Record<string, string | string[]> = {
  "approval-center": "platform.approvals.read",
  "emergency-controls": "platform.emergency.manage",
  "incident-center": "platform.incidents.read",
  "jobs-dashboard": "platform.jobs.read",
  "system-health": "platform.system-health.read",
  "payout-operations": ["payout.read", "payout.*"],
};

export function PlatformOperationsPage() {
  const {
    data: hydrated,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => true, { delayMs: 400 }), []);
  const { navigate, user } = usePlatform();
  const firmTenants = useTenants().filter((t) => t.id !== "platform");

  const canOpenView = (viewId: string): boolean => {
    const req = VIEW_REQUIRED_PERMISSION[viewId];
    if (!req) return true;
    return can(req, user);
  };

  const canEmergency = can("platform.emergency.manage", user);
  const canSystemHealth = can("platform.system-health.read", user);
  const canIncidents = can("platform.incidents.read", user);
  const canFullInfra = can("*", user);

  const activeTenants = firmTenants.filter((t) => t.status === "active").length;
  const suspendedTenants = firmTenants.filter((t) => t.status === "suspended").length;
  const pendingPayoutsAll = firmTenants.reduce(
    (s, t) => s + getTenantPayouts(t.id).filter((p) => p.status === "pending").length,
    0,
  );
  const pendingKycAll = firmTenants.reduce(
    (s, t) => s + getTenantKyc(t.id).filter((k) => k.status === "pending" || k.status === "review").length,
    0,
  );
  const openBreachesAll = firmTenants.reduce(
    (s, t) => s + getTenantBreaches(t.id).filter((b) => b.status === "open").length,
    0,
  );
  const openTicketsAll = firmTenants.reduce(
    (s, t) => s + getTenantTickets(t.id).filter((tk) => tk.status === "open").length,
    0,
  );

  const operationalCount = PLATFORM_SERVICES.filter((s) => s.status === "operational").length;
  const degradedCount = PLATFORM_SERVICES.filter((s) => s.status === "degraded").length;
  const downCount = PLATFORM_SERVICES.filter((s) => s.status === "down").length;
  const issueServiceCount = degradedCount + downCount;

  const [serviceFilter, setServiceFilter] = useState<"all" | "issues" | "operational">("all");

  const sortedServices = useMemo(
    () =>
      [...PLATFORM_SERVICES].sort((a, b) => {
        const rank = (s: PlatformService["status"]) =>
          s === "down" ? 0 : s === "degraded" ? 1 : 2;
        return rank(a.status) - rank(b.status) || a.name.localeCompare(b.name);
      }),
    [],
  );

  const visibleServices = useMemo(() => {
    if (serviceFilter === "issues") {
      return sortedServices.filter((s) => s.status !== "operational");
    }
    if (serviceFilter === "operational") {
      return sortedServices.filter((s) => s.status === "operational");
    }
    return sortedServices;
  }, [sortedServices, serviceFilter]);

  const jobOverrides = useJobOverrides();
  const jobs = effectiveJobs(jobOverrides);
  const incidents = readIncidents();
  const approvals = useApprovalRequests();
  const pendingApprovalCount = pendingApprovals(approvals).length;

  const queueCounts: QueueCounts = {
    payouts: pendingPayoutsAll,
    kyc: pendingKycAll,
    breaches: openBreachesAll,
    support: openTicketsAll,
  };

  const consoleStore = useConsoleStore();
  const emergencyControls: ControlKey[] = [
    "platform_halt",
    "relay_pause",
    "maintenance_mode",
    "flag_kill_switches",
  ];
  const activeEmergencyControlKeys = emergencyControls.filter((controlKey) => {
    const state = consoleStore.controls[controlKey];
    return state === "pending_approval" || state === "engaged";
  });

  const attentionItems: AttentionItem[] = useMemo(() => {
    const derived = deriveAttention({
      services: PLATFORM_SERVICES,
      incidents,
      jobs,
      queueCounts,
      facts: PLATFORM_FACTS,
    });
    if (pendingApprovalCount > 0) {
      derived.unshift({
        id: "pending-approvals",
        severity: "warning",
        title: `${pendingApprovalCount} approval${pendingApprovalCount > 1 ? "s" : ""} awaiting a second operator`,
        detail: "Two-operator actions expire after the 10-minute review window.",
        cta: "Open approval center",
        navigateTo: "approval-center",
        navigateParams: {},
      });
    }
    activeEmergencyControlKeys.forEach((controlKey) => {
      const controlState = consoleStore.controls[controlKey];
      const controlName = formatControlKeyLabel(controlKey);

      derived.unshift({
        id: `emergency-${controlKey}`,
        severity: controlState === "pending_approval" ? "warning" : "critical",
        title: `${controlName} ${controlState === "pending_approval" ? "pending approval" : "engaged"}`,
        detail: `Emergency guardrail "${controlName}" is ${
          controlState === "pending_approval" ? "pending two-operator approval" : "currently active"
        }.`,
        cta: "Manage control",
        navigateTo: "emergency-controls",
        navigateParams: {},
      });
    });

    const rank = { critical: 0, warning: 1, info: 2 } as const;
    return derived.sort((a, b) => rank[a.severity] - rank[b.severity]);
  }, [
    incidents,
    jobs,
    pendingPayoutsAll,
    pendingKycAll,
    openBreachesAll,
    openTicketsAll,
    pendingApprovalCount,
    consoleStore.controls,
    activeEmergencyControlKeys,
  ]);

  const failedJobs = jobs.filter((j) => j.status === "failed");
  const failedJobFailures = failedJobs.reduce((s, j) => s + j.failureCount, 0);

  const signals: {
    label: string;
    detail: string;
    value: string;
    tone: "success" | "warning" | "danger";
    navigateTo: string;
    navigateParams?: Record<string, string>;
  }[] = [
    {
      label: "Failed background jobs",
      detail: failedJobs.length > 0 ? "Requires retry or dead-letter inspection" : "All queues processing normally",
      value: failedJobs.length > 0 ? `${failedJobs.length} job (${failedJobFailures} failures)` : "Healthy",
      tone: failedJobs.length > 0 ? "warning" : "success",
      navigateTo: "jobs-dashboard",
      navigateParams: failedJobs.length > 0 ? { status: "failed" } : undefined,
    },
    {
      label: "Degraded services",
      detail: issueServiceCount > 0 ? "Services above latency or error thresholds" : "All core services nominal",
      value: `${issueServiceCount} of ${PLATFORM_SERVICES.length}`,
      tone: downCount > 0 ? "danger" : issueServiceCount > 0 ? "warning" : "success",
      navigateTo: "system-health",
    },
    {
      label: "Pending dual-control approvals",
      detail: pendingApprovalCount > 0 ? "Awaiting second-operator 2FA confirmation" : "No queued escalations",
      value: String(pendingApprovalCount),
      tone: pendingApprovalCount > 0 ? "warning" : "success",
      navigateTo: "approval-center",
    },
  ];

  const queueRows = [
    {
      label: "Pending KYC reviews",
      count: pendingKycAll,
      queue: "kyc",
    },
    {
      label: "Pending payouts",
      count: pendingPayoutsAll,
      queue: "payouts",
    },
    {
      label: "Open risk breaches",
      count: openBreachesAll,
      queue: "risk",
    },
    {
      label: "Open support tickets",
      count: openTicketsAll,
      queue: "support",
    },
  ];

  const deployAgeH = Math.floor((Date.now() - Date.parse(PLATFORM_FACTS.lastDeploymentAt)) / HOUR_MS);
  const backupAgeH = Math.floor((Date.now() - Date.parse(PLATFORM_FACTS.lastBackupAt)) / HOUR_MS);
  const rpoOk = backupAgeH <= PLATFORM_FACTS.rpoWindowHours;

  const [platformTime, setPlatformTime] = useState(new Date());
  const [selectedService, setSelectedService] = useState<PlatformService | null>(null);

  return (
    <Page>
      <PageHeader
        title="Operations Home"
        description="Live service availability, operational alerts, and cross-tenant backlog status."
        icon={Activity}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground tabular-nums">
              Snapshot {platformTime.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            </span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setPlatformTime(new Date())}
              aria-label="Refresh operational snapshot"
            >
              <RefreshCw className="me-1.5 h-3.5 w-3.5" />
              Refresh
            </Button>
            {canFullInfra ? (
              <Button size="sm" variant="outline" onClick={() => navigate("bridge-sync-log")}>
                <GitBranch className="me-1.5 h-3.5 w-3.5" /> Bridge Sync
              </Button>
            ) : null}
            {canEmergency ? (
              <Button size="sm" variant="outline" onClick={() => navigate("emergency-controls")}>
                <ShieldCheck className="me-1.5 h-3.5 w-3.5" /> Emergency Controls
              </Button>
            ) : null}
          </div>
        }
      />
      <PageContent>
        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading operations…"
        >
          {/* Attention Center — derived items, or explicit all-clear */}
          {attentionItems.length > 0 && attentionItems[0].id !== "all-clear" ? (
            <Card className="border-amber-500/30 bg-amber-50/40 dark:bg-amber-950/15">
              <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                  <h2 className="text-sm font-semibold text-foreground">
                    {attentionItems.length} item{attentionItems.length === 1 ? "" : "s"} need attention
                  </h2>
                </div>
                <span className="text-xs text-muted-foreground">
                  Ranked by severity
                </span>
              </CardHeader>
              <CardContent className="p-0">
                <div className="divide-y divide-border/70 border-t border-border/70">
                  {attentionItems.map((item) => {
                    const Icon = severityIcon[item.severity];
                    const tone = severityTone(item.severity);
                    const accessible = canOpenView(item.navigateTo);

                    const content = (
                      <>
                        <Icon
                          className={cn(
                            "h-4 w-4 shrink-0",
                            tone === "danger"
                              ? "text-rose-600 dark:text-rose-400"
                              : tone === "warning"
                                ? "text-amber-600 dark:text-amber-400"
                                : "text-muted-foreground",
                          )}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-foreground">{item.title}</p>
                          <p className="truncate text-xs text-muted-foreground">{item.detail}</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2.5">
                          <StatusBadge tone={tone} className="capitalize">
                            {item.severity}
                          </StatusBadge>
                          {accessible ? (
                            <span className="hidden sm:inline-flex items-center gap-1 text-xs font-medium text-foreground">
                              {item.cta}
                              <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                              <Lock className="h-3 w-3" />
                              Super Admin / Security
                            </span>
                          )}
                        </div>
                      </>
                    );

                    if (!accessible) {
                      return (
                        <div
                          key={item.id}
                          className="flex w-full items-center gap-3 px-4 py-3 text-start opacity-85"
                        >
                          {content}
                        </div>
                      );
                    }

                    return (
                      <button
                        type="button"
                        key={item.id}
                        onClick={() => navigate(item.navigateTo, item.navigateParams)}
                        className="flex w-full items-center gap-3 px-4 py-3 text-start transition-colors hover:bg-background/70"
                      >
                        {content}
                      </button>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card className="border-emerald-500/30 bg-emerald-50/40 dark:bg-emerald-950/15">
              <CardHeader className="flex flex-row items-center gap-2 pb-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <h2 className="text-sm font-semibold">All clear</h2>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground">
                  No services, queues, approvals, or backups have breached operational thresholds right now.
                </p>
              </CardContent>
            </Card>
          )}

          {/* Platform health KPIs */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <MetricCard
              label="Services Operational"
              value={`${operationalCount}/${PLATFORM_SERVICES.length}`}
              icon={CheckCircle2}
              tone={downCount > 0 ? "negative" : degradedCount > 0 ? "warning" : "positive"}
              onClick={canSystemHealth ? () => navigate("system-health") : undefined}
            />
            <MetricCard
              label="Services With Issues"
              value={issueServiceCount}
              icon={AlertTriangle}
              tone={downCount > 0 ? "negative" : issueServiceCount > 0 ? "warning" : "positive"}
              onClick={() => setServiceFilter(issueServiceCount > 0 ? "issues" : "all")}
            />
            <MetricCard
              label="Active Tenants"
              value={activeTenants}
              icon={Activity}
              tone="positive"
              onClick={() => navigate("tenants", { status: "active" })}
            />
            <MetricCard
              label="Suspended Tenants"
              value={suspendedTenants}
              icon={XCircle}
              tone={suspendedTenants > 0 ? "negative" : "positive"}
              onClick={() => navigate("tenants", { status: "suspended" })}
            />
          </div>

          {/* Service health grid with filter */}
          <Card>
            <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-semibold text-foreground">Platform Service Health</h2>
                <p className="text-xs text-muted-foreground">
                  Degraded services are pinned first. Select any service to inspect heartbeat and latency.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 rounded-md border bg-muted/40 p-0.5 text-xs">
                  {(
                    [
                      { id: "all", label: `All (${PLATFORM_SERVICES.length})` },
                      { id: "issues", label: `Issues (${issueServiceCount})` },
                      { id: "operational", label: `Healthy (${operationalCount})` },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setServiceFilter(tab.id)}
                      className={cn(
                        "rounded px-2.5 py-1 transition-colors",
                        serviceFilter === tab.id
                          ? "bg-background font-medium text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                {canSystemHealth ? (
                  <Button size="sm" variant="ghost" onClick={() => navigate("system-health")}>
                    System Health <ArrowRight className="ms-1 h-3.5 w-3.5" />
                  </Button>
                ) : null}
              </div>
            </CardHeader>
            <CardContent>
              {visibleServices.length === 0 ? (
                <div className="rounded-md border border-dashed py-8 text-center text-xs text-muted-foreground">
                  All {PLATFORM_SERVICES.length} platform services are currently operational.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {visibleServices.map((s) => {
                    const Icon = serviceIcon[s.id] ?? Server;
                    return (
                      <button
                        type="button"
                        key={s.id}
                        onClick={() => setSelectedService(s)}
                        className={cn(
                          "flex w-full items-center gap-2.5 rounded-md border px-3 py-2.5 text-start transition-colors hover:bg-muted/40",
                          s.status !== "operational" && "border-amber-500/40 bg-amber-50/30 dark:bg-amber-950/10",
                        )}
                        aria-label={`Inspect ${s.name}`}
                      >
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-medium text-foreground">{s.name}</p>
                          <p className="text-[11px] text-muted-foreground tabular-nums">
                            {s.latencyMs !== null ? `${s.latencyMs}ms` : "—"} · {s.lastHeartbeatAt}
                          </p>
                        </div>
                        <StatusBadge tone={statusTone[s.status]} className="shrink-0">
                          {statusLabel[s.status]}
                        </StatusBadge>
                      </button>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Operational signals & Cross-tenant queues */}
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="pb-2">
                <h2 className="text-sm font-semibold text-foreground">Operational Signals</h2>
                <p className="text-xs text-muted-foreground">
                  Live indicators derived from platform jobs, telemetry, and approvals.
                </p>
              </CardHeader>
              <CardContent className="p-0">
                <div className="divide-y divide-border/70 border-t border-border/70">
                  {signals.map((s) => {
                    const accessible = canOpenView(s.navigateTo);
                    const inner = (
                      <>
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-foreground">{s.label}</p>
                          <p className="truncate text-[11px] text-muted-foreground">{s.detail}</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <StatusBadge tone={s.tone} className="tabular-nums">
                            {s.value}
                          </StatusBadge>
                          {accessible ? (
                            <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                          ) : (
                            <Lock className="h-3 w-3 text-muted-foreground/70" />
                          )}
                        </div>
                      </>
                    );

                    if (!accessible) {
                      return (
                        <div
                          key={s.label}
                          className="flex w-full items-center justify-between gap-3 px-4 py-3 text-start"
                          title="Restricted to Super Admin / Security Officer"
                        >
                          {inner}
                        </div>
                      );
                    }

                    return (
                      <button
                        type="button"
                        key={s.label}
                        onClick={() => navigate(s.navigateTo, s.navigateParams)}
                        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-start transition-colors hover:bg-muted/40"
                      >
                        {inner}
                      </button>
                    );
                  })}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <div>
                  <h2 className="text-sm font-semibold text-foreground">Cross-Tenant Queues</h2>
                  <p className="text-xs text-muted-foreground">
                    Open operational workload across all active prop firms.
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => navigate("cross-tenant-queues")}
                >
                  View all <ArrowRight className="ms-1 h-3.5 w-3.5" />
                </Button>
              </CardHeader>
              <CardContent className="p-0">
                <div className="divide-y divide-border/70 border-t border-border/70">
                  {queueRows.map((row) => (
                    <button
                      type="button"
                      key={row.queue}
                      onClick={() => navigate("cross-tenant-queues", { queue: row.queue })}
                      className="flex w-full items-center justify-between px-4 py-3 text-start text-xs transition-colors hover:bg-muted/40"
                    >
                      <span className="font-medium text-foreground">{row.label}</span>
                      <span className="inline-flex items-center gap-2 font-mono text-xs font-semibold tabular-nums text-foreground">
                        {row.count}
                        <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                      </span>
                    </button>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Infrastructure facts — hairline divided strip instead of nested boxes */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-3">
              <div>
                <h2 className="text-sm font-semibold text-foreground">Release &amp; Recovery Posture</h2>
                <p className="text-xs text-muted-foreground">
                  Active platform build version and latest verified backup checkpoint.
                </p>
              </div>
              {canFullInfra ? (
                <div className="flex items-center gap-1.5">
                  <Button size="sm" variant="ghost" onClick={() => navigate("deployments")}>
                    <GitBranch className="me-1.5 h-3.5 w-3.5" /> Deployments
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => navigate("backups-dr")}>
                    <Database className="me-1.5 h-3.5 w-3.5" /> Backups
                  </Button>
                </div>
              ) : null}
            </CardHeader>
            <CardContent className="p-0">
              <div className="grid grid-cols-2 divide-y border-t border-border/70 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                <div className="px-4 py-3.5">
                  <p className="text-xs text-muted-foreground">Current Version</p>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-foreground">
                    {PLATFORM_FACTS.platformVersion}
                  </p>
                </div>
                <div className="px-4 py-3.5">
                  <p className="text-xs text-muted-foreground">Last Deployment</p>
                  <p className="mt-1 text-sm font-semibold tabular-nums text-foreground">
                    {deployAgeH}h ago
                  </p>
                </div>
                <div className="px-4 py-3.5">
                  <p className="text-xs text-muted-foreground">Last Backup</p>
                  <p className="mt-1 text-sm font-semibold tabular-nums text-foreground">
                    {backupAgeH}h ago
                  </p>
                </div>
                <div className="px-4 py-3.5">
                  <p className="text-xs text-muted-foreground">Recovery Target (RPO)</p>
                  <div className="mt-1">
                    <StatusBadge tone={rpoOk ? "success" : "warning"}>
                      {rpoOk ? "Within target" : "Overdue"}
                    </StatusBadge>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </PageAsyncBoundary>
      </PageContent>

      <Sheet
        open={selectedService !== null}
        onOpenChange={(open) => !open && setSelectedService(null)}
      >
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          {selectedService && (
            <>
              <SheetHeader>
                <SheetTitle>{selectedService.name}</SheetTitle>
                <SheetDescription>Service identifier: {selectedService.id}</SheetDescription>
              </SheetHeader>
              <div className="mt-4 space-y-4 text-xs">
                <div className="divide-y rounded-md border">
                  <div className="flex items-center justify-between px-3 py-2.5">
                    <span className="text-muted-foreground">Status</span>
                    <StatusBadge tone={statusTone[selectedService.status]}>
                      {statusLabel[selectedService.status]}
                    </StatusBadge>
                  </div>
                  <div className="flex items-center justify-between px-3 py-2.5">
                    <span className="text-muted-foreground">Response Latency</span>
                    <span className="font-mono font-semibold tabular-nums">
                      {selectedService.latencyMs !== null ? `${selectedService.latencyMs}ms` : "—"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between px-3 py-2.5">
                    <span className="text-muted-foreground">Last Heartbeat</span>
                    <span className="font-medium tabular-nums">{selectedService.lastHeartbeatAt}</span>
                  </div>
                </div>
                <div className="flex flex-col gap-2 pt-1">
                  {canSystemHealth ? (
                    <Button
                      onClick={() => {
                        setSelectedService(null);
                        navigate("system-health");
                      }}
                    >
                      Open System Health
                      <ArrowRight className="ms-1.5 h-3.5 w-3.5" />
                    </Button>
                  ) : null}
                  {canIncidents ? (
                    <Button
                      variant="outline"
                      onClick={() => {
                        setSelectedService(null);
                        navigate("incident-center");
                      }}
                    >
                      Open Incident Center
                    </Button>
                  ) : null}
                  {!canSystemHealth && !canIncidents ? (
                    <p className="rounded-md border bg-muted/40 p-3 text-xs text-muted-foreground">
                      Deep service diagnostics and incident timelines are managed by Super Admin and Security Officer roles.
                    </p>
                  ) : null}
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </Page>
  );
}