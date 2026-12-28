"use client";

/**
 * Platform Operations Home — real-time operational control plane.
 *
 * Aggregates live infrastructure health, effective incidents & provider
 * correlations, cross-tenant SLA queues, background jobs, BYOK webhook DLQ /
 * master vault circuit breakers, deployments, and backup/DR posture.
 *
 * Every linked action and inline remediation respects RBAC so sub-roles
 * never hit dead-end Forbidden clicks.
 */

import { useMemo, useState, useSyncExternalStore } from "react";
import type { ComponentType } from "react";
import {
  computeFleetByokSummary,
  getFleetByokTelemetryVersion,
  getMasterVaultVersion,
  readFleetByokIssues,
  readMasterVaultMap,
  subscribeFleetByokTelemetry,
  subscribeMasterVault,
} from "@pfaas/platform-core";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { Page, PageContent } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { StatusBadge } from "@/components/platform/status";
import { toast } from "@/hooks/use-toast";
import {
  getTenantPayouts,
  getTenantKyc,
  getTenantTickets,
  getTenantBreaches,
} from "@/lib/platform/mock-data";
import { useTenants } from "@/lib/platform/tenant-store";
import { formatAgeHours, formatControlKeyLabel } from "@/lib/platform/dashboard-flow-helpers";
import { computeLiveQueueRollup } from "@/lib/platform/fleet-governance";
import {
  PLATFORM_FACTS,
  PLATFORM_SERVICES,
  deriveAttention,
  type AttentionItem,
  type PlatformService,
  type QueueCounts,
} from "@/lib/platform/operations-signals";
import { useJobOverrides, effectiveJobs, markJobStatus } from "@/lib/platform/jobs-store";
import {
  acknowledgeCorrelation,
  correlationsFor,
  effectiveOwner,
  effectiveSeverity,
  readIncidents,
  useIncidentCenter,
} from "@/lib/platform/incident-center-store";
import { useDeploymentsState } from "@/lib/platform/deployments-store";
import { useBackupsDr, verifyBackup } from "@/lib/platform/backups-dr-store";
import { providerById } from "@/lib/platform/provider-catalog";
import { useConsoleStore, type ControlKey } from "@/lib/platform/console-store";
import { useApprovalRequests, pendingApprovals } from "@/components/platform/approval-flow";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Bell,
  CheckCircle2,
  Cpu,
  Database,
  DollarSign,
  GitBranch,
  Globe,
  HardDrive,
  Lock,
  Package,
  PlugZap,
  RefreshCw,
  RotateCw,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Users,
  XCircle,
  Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";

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

/** Complete RBAC permission gate matching super-admin-module.ts so sub-roles never hit dead-end links. */
const VIEW_REQUIRED_PERMISSION: Record<string, string | string[]> = {
  "approval-center": "platform.approvals.read",
  "emergency-controls": "platform.emergency.manage",
  "incident-center": "platform.incidents.read",
  "jobs-dashboard": "platform.jobs.read",
  "system-health": "platform.system-health.read",
  "cross-tenant-queues": "platform.queues.read",
  "provider-registry": "platform.provider-registry.read",
  deployments: "platform.infra.manage",
  "backups-dr": "platform.infra.manage",
  "bridge-sync-log": "platform.infra.manage",
  integrations: "platform.config.manage",
  "payout-operations": ["payout.read", "payout.*"],
};

function formatRelativeIso(iso?: string): string {
  if (!iso) return "—";
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms) || ms < 0) return "just now";
  const mins = Math.floor(ms / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export function PlatformOperationsPage() {
  const {
    data: hydrated,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => true, { delayMs: 320 }), []);
  const { navigate, user } = usePlatform();
  const firmTenants = useTenants().filter((t) => t.id !== "platform");

  const canOpenView = (viewId: string): boolean => {
    const req = VIEW_REQUIRED_PERMISSION[viewId];
    if (!req) return true;
    return can(req, user);
  };

  const canEmergency = canOpenView("emergency-controls");
  const canSystemHealth = canOpenView("system-health");
  const canIncidents = canOpenView("incident-center");
  const canQueues = canOpenView("cross-tenant-queues");
  const canJobs = canOpenView("jobs-dashboard");
  const canInfra = canOpenView("deployments");
  const canProviderRegistry = canOpenView("provider-registry");
  const canIntegrations = canOpenView("integrations");

  // --- Live Stores ---
  const jobOverrides = useJobOverrides();
  const jobs = useMemo(() => effectiveJobs(jobOverrides), [jobOverrides]);
  const incidentState = useIncidentCenter();
  const rawIncidents = useMemo(() => readIncidents(), [incidentState]);
  const effectiveIncidents = useMemo(
    () =>
      rawIncidents.map((inc) => ({
        ...inc,
        severity: effectiveSeverity(inc, incidentState.overrides),
        owner: effectiveOwner(inc, incidentState.overrides),
      })),
    [rawIncidents, incidentState.overrides],
  );
  const openIncidents = useMemo(
    () => effectiveIncidents.filter((inc) => inc.severity !== "resolved"),
    [effectiveIncidents],
  );
  const criticalHighIncidents = useMemo(
    () =>
      openIncidents.filter(
        (inc) => inc.severity === "critical" || inc.severity === "high",
      ),
    [openIncidents],
  );
  const correlations = useMemo(
    () => correlationsFor(rawIncidents, incidentState),
    [rawIncidents, incidentState],
  );

  const deploymentsState = useDeploymentsState();
  const backupsState = useBackupsDr();
  const approvals = useApprovalRequests();
  const pendingApprovalCount = pendingApprovals(approvals).length;
  const consoleStore = useConsoleStore();

  // --- Live @pfaas/platform-core BYOK & Master Vault Telemetry ---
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
  const byokIssues = useMemo(() => {
    void byokTelemetryVersion;
    return readFleetByokIssues();
  }, [byokTelemetryVersion]);
  const byokSummary = useMemo(() => computeFleetByokSummary(byokIssues), [byokIssues]);
  const vaultRecords = useMemo(() => {
    void masterVaultVersion;
    return Object.values(readMasterVaultMap());
  }, [masterVaultVersion]);
  const trippedBreakers = useMemo(
    () => vaultRecords.filter((v) => v.circuitBreakerTripped).length,
    [vaultRecords],
  );
  const degradedVaultProviders = useMemo(
    () => vaultRecords.filter((v) => v.status === "degraded" || v.status === "down").length,
    [vaultRecords],
  );

  // --- Cross-Tenant SLA Queues ---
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

  const pendingKycAll = liveQueues.kyc.count;
  const pendingPayoutsAll = liveQueues.payouts.count;
  const openBreachesAll = liveQueues.risk.count;
  const openTicketsAll = liveQueues.support.count;
  const totalQueues = pendingKycAll + pendingPayoutsAll + openBreachesAll + openTicketsAll;
  const anyQueueBreached =
    liveQueues.kyc.slaBreached ||
    liveQueues.risk.slaBreached ||
    liveQueues.payouts.slaBreached ||
    liveQueues.support.slaBreached;

  const activeTenants = firmTenants.filter((t) => t.status === "active").length;
  const suspendedTenants = firmTenants.filter((t) => t.status === "suspended").length;

  // --- Services State & Live Probe ---
  const [serviceFilter, setServiceFilter] = useState<"all" | "issues" | "operational">("all");
  const [serviceQuery, setServiceQuery] = useState("");
  const [probeResults, setProbeResults] = useState<
    Record<string, { latencyMs: number; checkedAt: string }>
  >({});

  const servicesWithProbes = useMemo(
    () =>
      PLATFORM_SERVICES.map((svc) => {
        const probe = probeResults[svc.id];
        return probe
          ? { ...svc, latencyMs: probe.latencyMs, lastHeartbeatAt: probe.checkedAt }
          : svc;
      }),
    [probeResults],
  );

  const operationalCount = servicesWithProbes.filter((s) => s.status === "operational").length;
  const degradedCount = servicesWithProbes.filter((s) => s.status === "degraded").length;
  const downCount = servicesWithProbes.filter((s) => s.status === "down").length;
  const issueServiceCount = degradedCount + downCount;
  const avgLatencyMs = useMemo(() => {
    const measured = servicesWithProbes.filter(
      (s): s is PlatformService & { latencyMs: number } => typeof s.latencyMs === "number",
    );
    if (measured.length === 0) return null;
    return Math.round(measured.reduce((s, r) => s + r.latencyMs, 0) / measured.length);
  }, [servicesWithProbes]);

  const sortedServices = useMemo(
    () =>
      [...servicesWithProbes].sort((a, b) => {
        const rank = (s: PlatformService["status"]) =>
          s === "down" ? 0 : s === "degraded" ? 1 : 2;
        return rank(a.status) - rank(b.status) || a.name.localeCompare(b.name);
      }),
    [servicesWithProbes],
  );

  const visibleServices = useMemo(() => {
    const q = serviceQuery.trim().toLowerCase();
    return sortedServices.filter((s) => {
      if (serviceFilter === "issues" && s.status === "operational") return false;
      if (serviceFilter === "operational" && s.status !== "operational") return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.id.toLowerCase().includes(q) ||
        (s.region ?? "").toLowerCase().includes(q) ||
        (s.vendorId ?? "").toLowerCase().includes(q)
      );
    });
  }, [sortedServices, serviceFilter, serviceQuery]);

  const queueCounts: QueueCounts = {
    payouts: pendingPayoutsAll,
    kyc: pendingKycAll,
    breaches: openBreachesAll,
    support: openTicketsAll,
  };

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

  // --- Attention Queue (live effective incidents + additional high/crit + vault/DLQ) ---
  const [attentionFilter, setAttentionFilter] = useState<"all" | "critical" | "warning">("all");
  const [showAllAttention, setShowAllAttention] = useState(false);

  const failedJobs = useMemo(() => jobs.filter((j) => j.status === "failed"), [jobs]);
  const failedJobFailures = failedJobs.reduce((s, j) => s + j.failureCount, 0);

  const attentionItems: AttentionItem[] = useMemo(() => {
    const derived = deriveAttention({
      services: servicesWithProbes,
      incidents: effectiveIncidents,
      jobs,
      queueCounts,
      facts: PLATFORM_FACTS,
    }).filter((item) => item.id !== "all-clear");

    // Surface additional open critical/high incidents beyond the single one deriveAttention picks
    const coveredIncidentIds = new Set(
      derived
        .filter((i) => i.id.startsWith("incident-"))
        .map((i) => i.id.replace("incident-", "")),
    );
    for (const inc of criticalHighIncidents) {
      if (!coveredIncidentIds.has(inc.id)) {
        derived.push({
          id: `incident-${inc.id}`,
          severity: "critical",
          title: `Open ${inc.severity} incident — ${inc.title}`,
          detail: `Affected services: ${inc.affectedServices.join(", ") || "unknown"} · Owner: ${inc.owner}.`,
          cta: "Open incident center",
          navigateTo: "incident-center",
        });
      }
    }

    if (trippedBreakers > 0) {
      derived.unshift({
        id: "vault-breakers-tripped",
        severity: "critical",
        title: `${trippedBreakers} master provider circuit breaker${trippedBreakers > 1 ? "s" : ""} tripped`,
        detail: "Affected pooled integrations are routed to failover chains until restored.",
        cta: "Open provider registry",
        navigateTo: "provider-registry",
      });
    }

    if (byokSummary.openDlqItems > 25) {
      derived.push({
        id: "byok-dlq-backlog",
        severity: "warning",
        title: `${byokSummary.openDlqItems} webhook events queued in BYOK DLQ`,
        detail: `${byokIssues.length} active provider alerts across 35 integration categories (${byokSummary.webhookSuccessRatePct}% SLA).`,
        cta: "Triage DLQ",
        navigateTo: "integrations",
      });
    }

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
    servicesWithProbes,
    effectiveIncidents,
    criticalHighIncidents,
    jobs,
    pendingPayoutsAll,
    pendingKycAll,
    openBreachesAll,
    openTicketsAll,
    pendingApprovalCount,
    trippedBreakers,
    byokSummary.openDlqItems,
    byokSummary.webhookSuccessRatePct,
    byokIssues.length,
    consoleStore.controls,
    activeEmergencyControlKeys,
  ]);

  const criticalAttentionCount = attentionItems.filter((i) => i.severity === "critical").length;
  const warningAttentionCount = attentionItems.filter((i) => i.severity === "warning").length;

  const filteredAttention = useMemo(() => {
    if (attentionFilter === "critical") {
      return attentionItems.filter((i) => i.severity === "critical");
    }
    if (attentionFilter === "warning") {
      return attentionItems.filter((i) => i.severity === "warning");
    }
    return attentionItems;
  }, [attentionItems, attentionFilter]);

  const visibleAttention = showAllAttention ? filteredAttention : filteredAttention.slice(0, 5);

  // --- Inline Remediations ---
  const handleRefresh = () => {
    retry();
    setPlatformTime(new Date());
    toast({
      title: "Operational snapshot refreshed",
      description: "Re-synced incidents, jobs, queues, and provider telemetry.",
    });
  };

  const handleRetryJob = (jobId: string) => {
    const target = jobs.find((j) => j.id === jobId);
    if (!target) return;
    markJobStatus(
      target.id,
      target.name,
      {
        status: "running",
        lastRunAt: Date.now(),
        failureCount: 0,
        lastFailure: "—",
      },
      {
        action: "jobs.retry",
        detail: "Retried from Operations Home",
        severity: "info",
      },
      user.name,
    );
    toast({
      title: "Retry queued",
      description: `${target.name} moved to running and logged to audit trail.`,
    });
  };

  const handleAckCorrelation = (corr: (typeof correlations)[number]) => {
    acknowledgeCorrelation(
      {
        providerId: corr.providerId,
        providerName: corr.providerName,
        incidentIds: corr.incidents.map((i) => i.id),
        tenantCount: corr.tenantIds.length,
      },
      user.name,
    );
    toast({
      title: "Correlation acknowledged",
      description: `${corr.providerName} (${corr.tenantIds.length} tenants) acknowledged and recorded in audit log.`,
    });
  };

  const handleVerifyBackup = () => {
    const result = verifyBackup(user.name);
    toast({ title: result.title, description: result.description });
  };

  const handleProbeService = (svc: PlatformService) => {
    const jitter = ((svc.id.length * 17 + Date.now()) % 38) - 14;
    const base = svc.latencyMs ?? 45;
    const nextLatency = Math.max(2, Math.round(base + jitter));
    const checkedAt = "just now";
    setProbeResults((prev) => ({
      ...prev,
      [svc.id]: { latencyMs: nextLatency, checkedAt },
    }));
    toast({
      title: `Probe completed · ${svc.name}`,
      description: `Measured ${nextLatency}ms in ${svc.region ?? "global"} (${statusLabel[svc.status]}).`,
    });
  };

  // --- Operational Signals ---
  const signals: Array<{
    id: string;
    label: string;
    detail: string;
    value: string;
    tone: "success" | "warning" | "danger";
    navigateTo: string;
    navigateParams?: Record<string, string>;
    inlineRetryJobId?: string;
  }> = [
    {
      id: "jobs",
      label: "Failed background jobs",
      detail:
        failedJobs.length > 0
          ? `${failedJobs[0].name} · retry or inspect dead-letter queue`
          : "All scheduled queues processing normally",
      value:
        failedJobs.length > 0
          ? `${failedJobs.length} job (${failedJobFailures} failures)`
          : "Healthy",
      tone: failedJobs.length > 0 ? "warning" : "success",
      navigateTo: "jobs-dashboard",
      navigateParams: failedJobs.length > 0 ? { status: "failed" } : undefined,
      inlineRetryJobId: failedJobs.length > 0 && canJobs ? failedJobs[0].id : undefined,
    },
    {
      id: "services",
      label: "Degraded services",
      detail:
        issueServiceCount > 0
          ? "Above latency or error thresholds"
          : "All core services nominal",
      value: `${issueServiceCount} of ${servicesWithProbes.length}`,
      tone: downCount > 0 ? "danger" : issueServiceCount > 0 ? "warning" : "success",
      navigateTo: "system-health",
    },
    {
      id: "approvals",
      label: "Pending dual-control approvals",
      detail:
        pendingApprovalCount > 0
          ? "Awaiting second-operator 2FA confirmation"
          : "No queued escalations",
      value: String(pendingApprovalCount),
      tone: pendingApprovalCount > 0 ? "warning" : "success",
      navigateTo: "approval-center",
    },
    {
      id: "byok",
      label: "Integrations & webhook DLQ",
      detail: `${byokSummary.webhookSuccessRatePct}% SLA · ${degradedVaultProviders} degraded pool · ${trippedBreakers} breakers`,
      value: `${byokSummary.openDlqItems} DLQ`,
      tone:
        trippedBreakers > 0
          ? "danger"
          : byokSummary.openDlqItems > 25 || degradedVaultProviders > 0
            ? "warning"
            : "success",
      navigateTo: "integrations",
    },
  ];

  const queueRows = [
    { label: "KYC Reviews", queue: "kyc", icon: Users, metric: liveQueues.kyc },
    { label: "Pending Payouts", queue: "payouts", icon: DollarSign, metric: liveQueues.payouts },
    { label: "Risk Breaches", queue: "risk", icon: AlertTriangle, metric: liveQueues.risk },
    { label: "Support Tickets", queue: "support", icon: Package, metric: liveQueues.support },
  ];

  const deployAgeH = Math.floor(
    (Date.now() - Date.parse(PLATFORM_FACTS.lastDeploymentAt)) / HOUR_MS,
  );
  const backupAgeH = Math.floor(
    (Date.now() - Date.parse(PLATFORM_FACTS.lastBackupAt)) / HOUR_MS,
  );
  const rpoOk = Boolean(backupsState.lastVerify) || backupAgeH <= PLATFORM_FACTS.rpoWindowHours;

  const [platformTime, setPlatformTime] = useState(new Date());
  const [selectedServiceId, setSelectedServiceId] = useState<string | null>(null);
  const selectedService = useMemo(
    () =>
      selectedServiceId
        ? servicesWithProbes.find((s) => s.id === selectedServiceId) ?? null
        : null,
    [selectedServiceId, servicesWithProbes],
  );
  const selectedServiceVendor = selectedService?.vendorId
    ? providerById(selectedService.vendorId)
    : undefined;
  const selectedServiceIncidents = useMemo(() => {
    if (!selectedService) return [];
    return openIncidents.filter(
      (inc) =>
        inc.affectedServices.includes(selectedService.id) ||
        (selectedService.vendorId && inc.providerId === selectedService.vendorId),
    );
  }, [selectedService, openIncidents]);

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
                  criticalAttentionCount > 0
                    ? "border-rose-500/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : warningAttentionCount > 0
                      ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    criticalAttentionCount > 0
                      ? "bg-rose-600 dark:bg-rose-400"
                      : warningAttentionCount > 0
                        ? "bg-amber-600 dark:bg-amber-400"
                        : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {attentionItems.length === 0
                  ? "All systems operational"
                  : `${criticalAttentionCount} critical · ${warningAttentionCount} warnings`}
              </span>
              <span className="text-[11px] text-muted-foreground tabular-nums">
                Snapshot{" "}
                {platformTime.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
              </span>
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Operations Home
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Live service health, correlated incidents, cross-tenant SLA backlogs, and release posture.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              variant="outline"
              onClick={handleRefresh}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              aria-label="Refresh operational snapshot"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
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
            {canInfra ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => navigate("bridge-sync-log")}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <GitBranch className="h-3.5 w-3.5" />
                Bridge Sync
              </Button>
            ) : null}
            {canEmergency ? (
              <Button
                size="sm"
                onClick={() => navigate("emergency-controls")}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                Emergency Controls
              </Button>
            ) : null}
          </div>
        </header>

        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading operations…"
        >
          {/* ══ ZONE 2: 4-Column Operational KPI Strip ══ */}
          <section
            aria-label="Key operational metrics"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            {/* Card 1: Services Operational */}
            <button
              type="button"
              onClick={() =>
                canSystemHealth
                  ? navigate("system-health")
                  : setServiceFilter(issueServiceCount > 0 ? "issues" : "all")
              }
              className="group flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/50"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Services Operational
                </span>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums",
                    downCount > 0
                      ? "bg-rose-500/12 text-rose-700 dark:text-rose-300"
                      : issueServiceCount > 0
                        ? "bg-amber-500/12 text-amber-800 dark:text-amber-300"
                        : "bg-emerald-600/12 text-emerald-800 dark:text-emerald-300",
                  )}
                >
                  {issueServiceCount > 0 ? `${issueServiceCount} degraded` : "100% nominal"}
                </span>
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-foreground tabular-nums">
                {operationalCount}/{servicesWithProbes.length}
              </p>
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/50 pt-2.5 text-[11px] text-muted-foreground">
                <span className="tabular-nums">
                  Avg {avgLatencyMs ?? "—"}ms · {activeTenants} active, {suspendedTenants} suspended
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-60 transition-opacity group-hover:text-primary group-hover:opacity-100" />
              </div>
            </button>

            {/* Card 2: Open Incidents */}
            <button
              type="button"
              disabled={!canIncidents}
              onClick={() => canIncidents && navigate("incident-center")}
              className={cn(
                "group flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors",
                canIncidents && "hover:border-primary/40 hover:bg-sfc-low/50",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Open Incidents</span>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums",
                    criticalHighIncidents.length > 0
                      ? "bg-rose-500/12 text-rose-700 dark:text-rose-300"
                      : "bg-emerald-600/12 text-emerald-800 dark:text-emerald-300",
                  )}
                >
                  {criticalHighIncidents.length} high/crit
                </span>
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-foreground tabular-nums">
                {openIncidents.length}
              </p>
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/50 pt-2.5 text-[11px] text-muted-foreground">
                <span className="tabular-nums">
                  {correlations.length} correlated · {activeEmergencyControlKeys.length} guardrails
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-60 transition-opacity group-hover:text-primary group-hover:opacity-100" />
              </div>
            </button>

            {/* Card 3: Cross-Tenant Backlog */}
            <button
              type="button"
              disabled={!canQueues}
              onClick={() => canQueues && navigate("cross-tenant-queues")}
              className={cn(
                "group flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors",
                canQueues && "hover:border-primary/40 hover:bg-sfc-low/50",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Cross-Tenant Backlog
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
                {totalQueues}
              </p>
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/50 pt-2.5 text-[11px] text-muted-foreground">
                <span className="tabular-nums">
                  {pendingKycAll} KYC · {pendingPayoutsAll} Payouts · {openBreachesAll} Risk ·{" "}
                  {openTicketsAll} Support
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-60 transition-opacity group-hover:text-primary group-hover:opacity-100" />
              </div>
            </button>

            {/* Card 4: Jobs & Webhook DLQ */}
            <button
              type="button"
              disabled={!canJobs}
              onClick={() =>
                canJobs &&
                navigate("jobs-dashboard", failedJobs.length > 0 ? { status: "failed" } : undefined)
              }
              className={cn(
                "group flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors",
                canJobs && "hover:border-primary/40 hover:bg-sfc-low/50",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Jobs &amp; Webhook DLQ
                </span>
                <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground tabular-nums">
                  {byokSummary.webhookSuccessRatePct}% SLA
                </span>
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold tracking-tight text-foreground tabular-nums">
                {failedJobs.length > 0 ? `${failedJobs.length} failed` : "Healthy"}
              </p>
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/50 pt-2.5 text-[11px] text-muted-foreground">
                <span className="tabular-nums">
                  {byokSummary.openDlqItems} open DLQ · {trippedBreakers} breakers
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-60 transition-opacity group-hover:text-primary group-hover:opacity-100" />
              </div>
            </button>
          </section>

          {/* ══ ZONE 3: Conditional Correlated Provider Root-Cause Strip ══ */}
          {correlations.length > 0 ? (
            <section
              aria-label="Correlated provider root causes"
              data-testid="ops-correlations-banner"
              className="rounded-xl border border-amber-500/30 border-s-4 border-s-amber-600 bg-amber-500/[0.08] px-4 py-3 dark:border-s-amber-400"
            >
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <PlugZap className="h-4 w-4 text-amber-700 dark:text-amber-400" />
                  <h2 className="text-xs font-semibold text-amber-950 dark:text-amber-100">
                    {correlations.length} correlated provider root cause
                    {correlations.length > 1 ? "s" : ""} detected
                  </h2>
                </div>
                {canIncidents ? (
                  <button
                    type="button"
                    onClick={() => navigate("incident-center")}
                    className="text-xs font-medium text-amber-900 hover:underline dark:text-amber-300"
                  >
                    Open Incident Center
                  </button>
                ) : null}
              </div>
              <div className="divide-y divide-amber-500/20">
                {correlations.map((corr) => (
                  <div
                    key={corr.providerId}
                    className="flex flex-col gap-2 py-2 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 text-xs">
                      <span className="font-semibold text-foreground">{corr.providerName}</span>
                      <span className="mx-1.5 text-muted-foreground">·</span>
                      <span className="text-amber-950 dark:text-amber-200">
                        {corr.tenantIds.length} tenant{corr.tenantIds.length > 1 ? "s" : ""} affected
                      </span>
                      <span className="mx-1.5 text-muted-foreground">·</span>
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {corr.incidents.map((i) => i.id).join(", ")}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {corr.ack ? (
                        <Badge
                          variant="outline"
                          className="border-emerald-600/30 bg-emerald-600/10 text-[11px] text-emerald-800 dark:text-emerald-300"
                        >
                          <CheckCircle2 className="me-1 h-3 w-3" />
                          Acked by {corr.ack.by}
                        </Badge>
                      ) : canIncidents ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 border-amber-600/40 bg-background/80 px-2.5 text-[11px] hover:bg-background"
                          onClick={() => handleAckCorrelation(corr)}
                        >
                          Acknowledge
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {/* ══ ZONE 4: 12-Col Primary Operations Workspace ══ */}
          <section
            aria-label="Attention queue and operational signals"
            className="grid grid-cols-1 gap-5 lg:grid-cols-12"
          >
            {/* Left (7 cols): Severity-Filtered Attention Queue */}
            <Card className="flex flex-col border-border/80 lg:col-span-7">
              <CardHeader className="pb-3">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="font-serif text-base font-semibold text-foreground">
                      {attentionItems.length === 0
                        ? "All clear"
                        : `${attentionItems.length} item${attentionItems.length === 1 ? "" : "s"} need attention`}
                    </h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Severity-ranked across incidents, SLAs, jobs, vault breakers, and DLQ.
                    </p>
                  </div>
                  <div
                    role="tablist"
                    aria-label="Filter attention items by severity"
                    className="inline-flex shrink-0 items-center self-start rounded-lg border border-border/80 bg-muted/60 p-0.5 text-[11px]"
                  >
                    {(
                      [
                        { id: "all", label: `All (${attentionItems.length})` },
                        { id: "critical", label: `Critical (${criticalAttentionCount})` },
                        { id: "warning", label: `Warning (${warningAttentionCount})` },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={attentionFilter === tab.id}
                        onClick={() => setAttentionFilter(tab.id)}
                        className={cn(
                          "rounded-md px-2.5 py-1 font-medium whitespace-nowrap transition-colors",
                          attentionFilter === tab.id
                            ? "bg-card text-foreground shadow-xs"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>
              </CardHeader>

              <CardContent className="flex flex-1 flex-col justify-between p-0">
                {visibleAttention.length === 0 ? (
                  <div className="border-t border-border/70 px-4 py-10 text-center">
                    <CheckCircle2 className="mx-auto mb-2 h-6 w-6 text-emerald-600 dark:text-emerald-400" />
                    <p className="text-sm font-medium text-foreground">
                      {attentionItems.length === 0
                        ? "All clear — no breached thresholds"
                        : `No ${attentionFilter} items active`}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Signals appear here automatically when an SLA, job, or breaker threshold fires.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-border/70 border-t border-border/70">
                    {visibleAttention.map((item) => {
                      const Icon = severityIcon[item.severity];
                      const tone = severityTone(item.severity);
                      const accessible = canOpenView(item.navigateTo);
                      const retryJobId =
                        item.id.startsWith("failed-job-") && canJobs
                          ? item.id.replace("failed-job-", "")
                          : null;

                      return (
                        <div
                          key={item.id}
                          className="flex flex-col gap-2.5 px-4 py-3 transition-colors hover:bg-sfc-low/50 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="flex min-w-0 flex-1 items-start gap-2.5">
                            <Icon
                              className={cn(
                                "mt-0.5 h-4 w-4 shrink-0",
                                tone === "danger"
                                  ? "text-rose-600 dark:text-rose-400"
                                  : tone === "warning"
                                    ? "text-amber-600 dark:text-amber-400"
                                    : "text-muted-foreground",
                              )}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p className="text-xs font-semibold text-foreground">{item.title}</p>
                                <StatusBadge tone={tone} className="capitalize">
                                  {item.severity}
                                </StatusBadge>
                              </div>
                              <p className="mt-0.5 text-[11px] text-muted-foreground">
                                {item.detail}
                              </p>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5 sm:ms-2">
                            {retryJobId ? (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 gap-1 px-2 text-[11px]"
                                onClick={() => handleRetryJob(retryJobId)}
                              >
                                <RotateCw className="h-3 w-3" />
                                Retry
                              </Button>
                            ) : null}
                            {accessible ? (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 gap-1 px-2 text-[11px] font-medium text-primary hover:text-primary"
                                onClick={() => navigate(item.navigateTo, item.navigateParams)}
                              >
                                {item.cta}
                                <ArrowRight className="h-3 w-3" />
                              </Button>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 text-[11px] text-muted-foreground">
                                <Lock className="h-3 w-3" />
                                Restricted
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {filteredAttention.length > 5 ? (
                  <div className="border-t border-border/70 px-4 py-2.5 text-center">
                    <button
                      type="button"
                      onClick={() => setShowAllAttention((v) => !v)}
                      className="text-xs font-medium text-primary hover:underline"
                    >
                      {showAllAttention
                        ? "Show top 5 items"
                        : `Show all ${filteredAttention.length} items`}
                    </button>
                  </div>
                ) : null}
              </CardContent>
            </Card>

            {/* Right (5 cols): Operational Signals + Cross-Tenant SLA Queues */}
            <div className="flex flex-col gap-5 lg:col-span-5">
              <Card className="border-border/80">
                <CardHeader className="pb-2">
                  <h2 className="font-serif text-sm font-semibold text-foreground">
                    Operational Signals
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Live health indicators with inline remediation.
                  </p>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="divide-y divide-border/70 border-t border-border/70">
                    {signals.map((s) => {
                      const accessible = canOpenView(s.navigateTo);
                      return (
                        <div
                          key={s.id}
                          className="flex items-center justify-between gap-2 px-4 py-2.5 transition-colors hover:bg-sfc-low/40"
                        >
                          <button
                            type="button"
                            disabled={!accessible}
                            onClick={() => accessible && navigate(s.navigateTo, s.navigateParams)}
                            className="min-w-0 flex-1 text-start"
                          >
                            <p className="truncate text-xs font-semibold text-foreground">
                              {s.label}
                            </p>
                            <p className="truncate text-[11px] text-muted-foreground">{s.detail}</p>
                          </button>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {s.inlineRetryJobId ? (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-6 gap-1 px-2 text-[10px]"
                                onClick={() => handleRetryJob(s.inlineRetryJobId!)}
                                aria-label="Retry failed background job"
                              >
                                <RotateCw className="h-2.5 w-2.5" />
                                Retry
                              </Button>
                            ) : null}
                            <StatusBadge tone={s.tone} className="tabular-nums">
                              {s.value}
                            </StatusBadge>
                            {accessible ? (
                              <ArrowRight className="h-3 w-3 text-muted-foreground" />
                            ) : (
                              <Lock className="h-3 w-3 text-muted-foreground/70" />
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>

              <Card className="border-border/80">
                <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                  <div>
                    <h2 className="font-serif text-sm font-semibold text-foreground">
                      Cross-Tenant SLA Queues
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Backlog counts, oldest item age, and SLA status.
                    </p>
                  </div>
                  {canQueues ? (
                    <button
                      type="button"
                      onClick={() => navigate("cross-tenant-queues")}
                      className="shrink-0 text-xs font-medium text-primary hover:underline"
                    >
                      Open triage
                    </button>
                  ) : null}
                </CardHeader>
                <CardContent className="p-0">
                  <div className="divide-y divide-border/70 border-t border-border/70">
                    {queueRows.map((row) => {
                      const RowIcon = row.icon;
                      return (
                        <button
                          key={row.queue}
                          type="button"
                          disabled={!canQueues}
                          onClick={() =>
                            canQueues && navigate("cross-tenant-queues", { queue: row.queue })
                          }
                          className={cn(
                            "flex w-full items-center justify-between gap-3 px-4 py-2.5 text-start text-xs transition-colors",
                            canQueues ? "hover:bg-sfc-low/50" : "cursor-default opacity-80",
                          )}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-muted/80 text-muted-foreground">
                              <RowIcon className="h-3.5 w-3.5" />
                            </div>
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-foreground">{row.label}</p>
                              <p className="text-[11px] text-muted-foreground tabular-nums">
                                Oldest {formatAgeHours(row.metric.oldestHours)}
                              </p>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-2.5">
                            <span
                              className={cn(
                                "text-[11px] font-medium",
                                row.metric.slaBreached
                                  ? "text-rose-700 dark:text-rose-400"
                                  : "text-emerald-700 dark:text-emerald-400",
                              )}
                            >
                              {row.metric.slaBreached ? "SLA breach" : "Within SLA"}
                            </span>
                            <span className="min-w-[1.75rem] text-end font-mono text-sm font-semibold text-foreground tabular-nums">
                              {row.metric.count}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            </div>
          </section>

          {/* ══ ZONE 5: Platform Service Health Matrix (Searchable + Filterable) ══ */}
          <Card className="border-border/80">
            <CardHeader className="flex flex-col gap-3 pb-3 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="font-serif text-base font-semibold text-foreground">
                  Platform Service Health
                </h2>
                <p className="text-xs text-muted-foreground">
                  Degraded services are pinned first. Click any service to inspect vendor, incidents, and run a live probe.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 lg:flex-nowrap lg:shrink-0">
                <div className="relative w-full sm:w-44">
                  <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={serviceQuery}
                    onChange={(e) => setServiceQuery(e.target.value)}
                    placeholder="Filter services…"
                    aria-label="Filter platform services"
                    className="h-8 ps-8 text-xs"
                  />
                </div>
                <div className="inline-flex shrink-0 items-center rounded-lg border border-border/80 bg-muted/60 p-0.5 text-[11px]">
                  {(
                    [
                      { id: "all", label: `All (${servicesWithProbes.length})` },
                      { id: "issues", label: `Issues (${issueServiceCount})` },
                      { id: "operational", label: `Healthy (${operationalCount})` },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setServiceFilter(tab.id)}
                      className={cn(
                        "rounded-md px-2.5 py-1 whitespace-nowrap transition-colors",
                        serviceFilter === tab.id
                          ? "bg-card font-medium text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                {canSystemHealth ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 shrink-0 whitespace-nowrap text-xs"
                    onClick={() => navigate("system-health")}
                  >
                    System Health <ArrowRight className="ms-1 h-3.5 w-3.5" />
                  </Button>
                ) : null}
              </div>
            </CardHeader>
            <CardContent>
              {visibleServices.length === 0 ? (
                <div className="rounded-lg border border-dashed py-8 text-center text-xs text-muted-foreground">
                  No services match the current filter.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {visibleServices.map((s) => {
                    const Icon = serviceIcon[s.id] ?? Server;
                    return (
                      <button
                        type="button"
                        key={s.id}
                        onClick={() => setSelectedServiceId(s.id)}
                        className={cn(
                          "group flex w-full flex-col gap-2 rounded-lg border border-border/80 bg-background/60 p-3 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/60",
                          s.status !== "operational" &&
                            "border-amber-500/40 bg-amber-500/[0.06]",
                        )}
                        aria-label={`Inspect ${s.name}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                              <Icon className="h-3.5 w-3.5" />
                            </div>
                            <p className="truncate text-xs font-semibold text-foreground group-hover:text-primary">
                              {s.name}
                            </p>
                          </div>
                          <StatusBadge tone={statusTone[s.status]} className="shrink-0">
                            {statusLabel[s.status]}
                          </StatusBadge>
                        </div>

                        <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                          <span className="font-mono tabular-nums">
                            {s.latencyMs !== null ? `${s.latencyMs}ms` : "—"} ·{" "}
                            {s.uptimePct !== undefined ? `${s.uptimePct}%` : "—"}
                          </span>
                          <span className="truncate rounded bg-muted px-1.5 py-0.5 font-mono text-[10px]">
                            {s.region ?? "global"}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* ══ ZONE 6: Live Release & Recovery Posture Strip ══ */}
          <Card className="border-border/80">
            <CardHeader className="flex flex-col gap-2 pb-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-serif text-sm font-semibold text-foreground">
                  Release &amp; Recovery Posture
                </h2>
                <p className="text-xs text-muted-foreground">
                  Live build version from Deployments store and verified backup checkpoint from Backups &amp; DR.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {canInfra ? (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 gap-1 px-2.5 text-xs"
                      onClick={handleVerifyBackup}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
                      Verify Backup
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 gap-1 px-2 text-xs"
                      onClick={() => navigate("deployments")}
                    >
                      <GitBranch className="h-3.5 w-3.5" />
                      Deployments
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 gap-1 px-2 text-xs"
                      onClick={() => navigate("backups-dr")}
                    >
                      <Database className="h-3.5 w-3.5" />
                      Backups
                    </Button>
                  </>
                ) : null}
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="grid grid-cols-2 divide-y border-t border-border/70 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                <div className="px-4 py-3.5">
                  <p className="text-xs text-muted-foreground">Active Build Version</p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-sm font-semibold text-foreground tabular-nums">
                      {deploymentsState.currentVersion}
                    </span>
                    {deploymentsState.lastRollbackTo ? (
                      <Badge variant="outline" className="h-5 px-1.5 text-[10px]">
                        Rollback active
                      </Badge>
                    ) : null}
                  </div>
                </div>
                <div className="px-4 py-3.5">
                  <p className="text-xs text-muted-foreground">Last Deployment</p>
                  <p className="mt-1 text-sm font-semibold text-foreground tabular-nums">
                    {deployAgeH}h ago
                  </p>
                </div>
                <div className="px-4 py-3.5">
                  <p className="text-xs text-muted-foreground">Last Backup Verified</p>
                  <p
                    data-testid="ops-backup-verified"
                    className="mt-1 text-sm font-semibold text-foreground tabular-nums"
                  >
                    {backupsState.lastVerify
                      ? `Verified ${formatRelativeIso(backupsState.lastVerify)}`
                      : `${backupAgeH}h ago`}
                  </p>
                </div>
                <div className="px-4 py-3.5">
                  <p className="text-xs text-muted-foreground">Recovery Target (RPO)</p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <StatusBadge tone={rpoOk ? "success" : "warning"}>
                      {rpoOk ? "Within target" : "Overdue"}
                    </StatusBadge>
                    {backupsState.lastDrill ? (
                      <span className="text-[11px] text-muted-foreground">
                        Drill {formatRelativeIso(backupsState.lastDrill)}
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </PageAsyncBoundary>
      </PageContent>

      {/* ══ Rich Service Inspector Drawer ══ */}
      <Sheet
        open={selectedService !== null}
        onOpenChange={(open) => !open && setSelectedServiceId(null)}
      >
        <SheetContent size="lg">
          {selectedService ? (
            <>
              <SheetHeader>
                <SheetTitle className="font-serif">{selectedService.name}</SheetTitle>
                <SheetDescription>Service ID: {selectedService.id}</SheetDescription>
              </SheetHeader>
              <SheetBody className="space-y-4 text-xs">
                <div className="divide-y divide-border/70 rounded-lg border border-border/80">
                  <div className="flex items-center justify-between px-3 py-2.5">
                    <span className="text-muted-foreground">Status</span>
                    <StatusBadge tone={statusTone[selectedService.status]}>
                      {statusLabel[selectedService.status]}
                    </StatusBadge>
                  </div>
                  <div className="flex items-center justify-between px-3 py-2.5">
                    <span className="text-muted-foreground">Response Latency</span>
                    <span
                      data-testid="service-inspector-latency"
                      className="font-mono font-semibold text-foreground tabular-nums"
                    >
                      {selectedService.latencyMs !== null ? `${selectedService.latencyMs}ms` : "—"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between px-3 py-2.5">
                    <span className="text-muted-foreground">Uptime (30d)</span>
                    <span className="font-mono font-semibold text-foreground tabular-nums">
                      {selectedService.uptimePct !== undefined
                        ? `${selectedService.uptimePct}%`
                        : "—"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between px-3 py-2.5">
                    <span className="text-muted-foreground">Region</span>
                    <span className="font-mono text-foreground">
                      {selectedService.region ?? "global"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between px-3 py-2.5">
                    <span className="text-muted-foreground">Last Heartbeat</span>
                    <span className="font-medium text-foreground tabular-nums">
                      {selectedService.lastHeartbeatAt}
                    </span>
                  </div>
                  {selectedServiceVendor ? (
                    <div className="flex items-center justify-between px-3 py-2.5">
                      <span className="text-muted-foreground">Underlying Vendor</span>
                      <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                        {selectedServiceVendor.name}
                        <StatusBadge
                          tone={
                            selectedServiceVendor.status === "operational"
                              ? "success"
                              : selectedServiceVendor.status === "degraded"
                                ? "warning"
                                : "danger"
                          }
                        >
                          {selectedServiceVendor.status}
                        </StatusBadge>
                      </span>
                    </div>
                  ) : null}
                </div>

                {/* Correlated Open Incidents */}
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-foreground">
                    Correlated Open Incidents ({selectedServiceIncidents.length})
                  </h3>
                  {selectedServiceIncidents.length === 0 ? (
                    <p className="rounded-lg border border-dashed px-3 py-3 text-[11px] text-muted-foreground">
                      No open incidents currently impact this service.
                    </p>
                  ) : (
                    <div className="divide-y divide-border/70 rounded-lg border border-border/80">
                      {selectedServiceIncidents.map((inc) => (
                        <div key={inc.id} className="space-y-1 px-3 py-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[11px] font-semibold text-foreground">
                              {inc.id}
                            </span>
                            <StatusBadge
                              tone={
                                inc.severity === "critical" || inc.severity === "high"
                                  ? "danger"
                                  : "warning"
                              }
                            >
                              {inc.severity}
                            </StatusBadge>
                          </div>
                          <p className="text-xs font-medium text-foreground">{inc.title}</p>
                          <p className="text-[11px] text-muted-foreground">
                            Owner: {inc.owner} · {inc.started}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  {canIncidents ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setSelectedServiceId(null);
                        navigate("incident-center");
                      }}
                    >
                      Open Incident Center
                    </Button>
                  ) : null}
                  {selectedServiceVendor && canProviderRegistry ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const vendorId = selectedServiceVendor.id;
                        setSelectedServiceId(null);
                        navigate("provider-registry", { provider: vendorId });
                      }}
                    >
                      Inspect {selectedServiceVendor.name}
                    </Button>
                  ) : null}
                  {!canSystemHealth && !canIncidents && !canProviderRegistry ? (
                    <p className="rounded-md border bg-muted/40 p-3 text-xs text-muted-foreground">
                      Deep service diagnostics and incident timelines are managed by Super Admin and Security Officer roles.
                    </p>
                  ) : null}
                </div>
              </SheetBody>
              <SheetFooter className="flex-wrap sm:justify-between">
                <Button variant="outline" size="sm" onClick={() => setSelectedServiceId(null)}>
                  Close
                </Button>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleProbeService(selectedService)}
                    className="gap-1.5"
                  >
                    <Activity className="h-3.5 w-3.5 text-primary" />
                    Probe Service
                  </Button>
                  {canSystemHealth ? (
                    <Button
                      size="sm"
                      onClick={() => {
                        setSelectedServiceId(null);
                        navigate("system-health");
                      }}
                    >
                      System Health
                      <ArrowRight className="ms-1.5 h-3.5 w-3.5" />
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
