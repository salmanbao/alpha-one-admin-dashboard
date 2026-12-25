"use client";

/**
 * Tenant Health Dashboard — Terra Operations Control Plane.
 *
 * Cross-tenant health overview: status distribution, module adoption,
 * operational signals (open tickets + breaches), predictive churn insights,
 * and proactive interventions synced with the Pending Tasks inbox.
 */

import { useEffect, useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary, EmptyState } from "@/components/platform/guards";
import { supportTickets, breaches } from "@/lib/platform/mock-data";
import {
  healthOf,
  tenantHealthScore,
  tenantForecast,
  forecastSummary,
  ENGAGED_MODULE_THRESHOLD,
  type ChurnRisk,
  type Health,
} from "@/lib/platform/tenant-health";
import {
  createPendingTask,
  listOpenTasks,
  usePendingTasksVersion,
  type TaskCategory,
  type TaskPriority,
} from "@/lib/platform/pending-tasks-store";
import { Page, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Gauge,
  Inbox,
  LifeBuoy,
  Lock,
  Package,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";

const INTERVENTION_STORAGE_KEY = "pfaas:platform-admin:health-interventions";

type StoredInterventionEntry =
  | boolean
  | { taskId?: string; title: string; route: string };

const healthTone: Record<Health, "destructive" | "secondary" | "default"> = {
  critical: "destructive",
  watch: "secondary",
  healthy: "default",
};

const healthLabel: Record<Health, string> = {
  critical: "Needs attention",
  watch: "Watch",
  healthy: "Healthy",
};

const VALID_FOCUS: Array<Health | "all"> = ["all", "critical", "watch", "healthy"];
const PLAN_OPTIONS = ["starter", "growth", "scale", "enterprise"] as const;

export function TenantHealthPage() {
  const { data: hydrated, loading, error, retry } = useAsyncMock(
    () => mockAsync(() => true, { delayMs: 250 }),
    [],
  );
  const { router, navigate, user, pushNotification } = usePlatform();
  const tenants = useTenants();
  const pendingTasksVersion = usePendingTasksVersion();

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnlyRole = roleProfile.accessLevel === "Read-only review";
  const canManageTenants = !isReadOnlyRole && can("platform.tenants.manage", user);

  const rawFocus = router.params.focus;
  const focus: Health | "all" =
    rawFocus && (VALID_FOCUS as string[]).includes(rawFocus)
      ? (rawFocus as Health | "all")
      : "all";
  const tenantFilterId = router.params.tenant || "";

  const [churnFilter, setChurnFilter] = useState<ChurnRisk | "all">("all");
  const [planFilter, setPlanFilter] = useState<string>("all");

  // SSR-safe hydration of intervention queue refs
  const [queuedEntries, setQueuedEntries] = useState<Record<string, StoredInterventionEntry>>({});

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(INTERVENTION_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, StoredInterventionEntry>;
        if (parsed && typeof parsed === "object") {
          setQueuedEntries(parsed);
        }
      }
    } catch {
      /* ignore corrupt storage */
    }
  }, []);

  // Reconcile queued keys against currently open Pending Tasks so reviewed tasks reset cleanly
  const queuedKeys = useMemo(() => {
    void pendingTasksVersion;
    const openTasks = listOpenTasks();
    const activeMap: Record<string, boolean> = {};
    for (const [key, entry] of Object.entries(queuedEntries)) {
      if (!entry) continue;
      if (typeof entry === "boolean") {
        // Legacy boolean fallback: keep false if no matching task exists
        activeMap[key] = false;
        continue;
      }
      const stillOpen = openTasks.some(
        (t) =>
          (entry.taskId ? t.id === entry.taskId : false) ||
          (t.title.toLowerCase() === entry.title.toLowerCase() && t.route === entry.route),
      );
      if (stillOpen) activeMap[key] = true;
    }
    return activeMap;
  }, [queuedEntries, pendingTasksVersion]);

  const setFocusParam = (nextFocus: Health | "all") => {
    const next = { ...router.params };
    if (nextFocus === "all") delete next.focus;
    else next.focus = nextFocus;
    navigate("tenant-health", next, { replace: true });
  };

  const clearAllFilters = () => {
    setChurnFilter("all");
    setPlanFilter("all");
    navigate("tenant-health", {}, { replace: true });
  };

  const triggerIntervention = (
    key: string,
    input: {
      title: string;
      description: string;
      category: TaskCategory;
      priority: TaskPriority;
      route: string;
      routeParams?: Record<string, string>;
    },
  ) => {
    if (!canManageTenants) {
      toast({
        title: "Read-only access",
        description: "Your role cannot queue operational interventions.",
        variant: "destructive",
      });
      return;
    }

    const res = createPendingTask({ ...input, actor: user.name });
    setQueuedEntries((prev) => {
      const next: Record<string, StoredInterventionEntry> = {
        ...prev,
        [key]: { taskId: res.task.id, title: res.task.title, route: res.task.route },
      };
      try {
        window.localStorage.setItem(INTERVENTION_STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
    if (res.created) {
      pushNotification({
        title: input.title,
        message: "Task queued in Pending Tasks inbox.",
        severity: "info",
        module: "super-admin",
      });
    }
    toast({
      title: res.created ? "Task created" : "Already in Pending Tasks",
      description: `${input.title} — tracked in Pending Tasks & audit log.`,
    });
  };

  const allRows = useMemo(
    () =>
      tenants
        .filter((t) => t.id !== "platform")
        .map((t) => ({
          tenant: t,
          health: healthOf(t),
          score: tenantHealthScore(t),
          forecast: tenantForecast(t),
        })),
    [tenants],
  );

  const scopedTenant = useMemo(
    () => (tenantFilterId ? allRows.find((r) => r.tenant.id === tenantFilterId) ?? null : null),
    [allRows, tenantFilterId],
  );

  const rows = useMemo(() => {
    return allRows
      .filter((r) => !tenantFilterId || r.tenant.id === tenantFilterId)
      .filter((r) => focus === "all" || r.health === focus)
      .filter((r) => churnFilter === "all" || r.forecast.churnRisk === churnFilter)
      .filter((r) => planFilter === "all" || r.tenant.plan === planFilter)
      .map((r) => {
        const openTickets = supportTickets.filter(
          (s) =>
            s.tenantId === r.tenant.id &&
            (s.status === "open" || s.status === "in-progress"),
        );
        const highTickets = openTickets.filter(
          (s) => s.priority === "high" || s.priority === "urgent",
        );
        const openBreaches = breaches.filter(
          (b) => b.tenantId === r.tenant.id && b.status === "open",
        );
        return {
          ...r,
          openTickets,
          highTickets,
          openBreaches,
        };
      })
      .sort((a, b) => {
        const rank: Record<Health, number> = { critical: 0, watch: 1, healthy: 2 };
        return rank[a.health] - rank[b.health];
      });
  }, [allRows, focus, tenantFilterId, churnFilter, planFilter]);

  const critical = allRows.filter((r) => r.health === "critical").length;
  const watch = allRows.filter((r) => r.health === "watch").length;
  const healthy = allRows.filter((r) => r.health === "healthy").length;

  const adoption = useMemo(() => {
    const counts: Record<string, number> = {};
    allRows.forEach((r) => {
      r.tenant.enabledModules.forEach((m) => {
        counts[m] = (counts[m] ?? 0) + 1;
      });
    });
    const total = Math.max(1, allRows.length);
    return Object.entries(counts)
      .map(([module, n]) => ({ module, n, pct: Math.round((n / total) * 100) }))
      .sort((a, b) => b.pct - a.pct);
  }, [allRows]);

  const openTickets = supportTickets.filter(
    (s) => s.status === "open" || s.status === "in-progress",
  );
  const highTickets = openTickets.filter(
    (s) => s.priority === "high" || s.priority === "urgent",
  );
  const openBreaches = breaches.filter((b) => b.status === "open");
  const criticalBreaches = openBreaches.filter((b) => b.severity === "critical");

  const forecastCounts = useMemo(
    () => forecastSummary(allRows.map((r) => r.forecast)),
    [allRows],
  );
  const churnRanked = useMemo(
    () =>
      allRows
        .filter((r) => r.forecast.churnScore > 0)
        .sort((a, b) => b.forecast.churnScore - a.forecast.churnScore),
    [allRows],
  );
  const nearLimitTenants = useMemo(
    () => allRows.filter((r) => r.forecast.nearLimit),
    [allRows],
  );
  const underusedTenants = useMemo(
    () => allRows.filter((r) => r.forecast.underutilized),
    [allRows],
  );

  const recommendations = useMemo(() => {
    type Rec = {
      key: string;
      icon: typeof Package;
      title: string;
      detail: string;
      tenants: { id: string; name: string }[];
      count: number;
      action: { label: string; onClick: () => void };
      outreach?: {
        label: string;
        task: {
          title: string;
          description: string;
          category: TaskCategory;
          priority: TaskPriority;
          route: string;
          routeParams?: Record<string, string>;
        };
      };
    };
    const out: Rec[] = [];
    const nameOf = (id: string) => tenants.find((t) => t.id === id)?.name ?? id;
    const link = (ids: string[]) => ids.slice(0, 3).map((id) => ({ id, name: nameOf(id) }));

    const attention = allRows.filter((r) => r.health === "critical");
    if (attention.length > 0) {
      const names = attention.slice(0, 3).map((r) => r.tenant.name).join(", ");
      out.push({
        key: "critical",
        icon: ShieldAlert,
        title: `${attention.length} tenant${attention.length === 1 ? "" : "s"} need attention`,
        detail:
          "Suspended, terminated, or failed provisioning — confirm status and reach out before the account churns.",
        tenants: link(attention.map((r) => r.tenant.id)),
        count: attention.length,
        action: { label: "Review tenants", onClick: () => setFocusParam("critical") },
        outreach: {
          label: "Schedule check-in",
          task: {
            title: `Tenant check-in (${attention.length} at-risk)`,
            description: `Reach out to suspended/failed firms: ${names}${attention.length > 3 ? ` +${attention.length - 3} more` : ""}.`,
            category: "operations",
            priority: "high",
            route: attention.length === 1 ? "tenant-detail" : "tenant-lifecycle",
            routeParams: attention.length === 1 ? { id: attention[0].tenant.id } : undefined,
          },
        },
      });
    }

    const lowAdoption = allRows.filter(
      (r) =>
        r.health === "watch" && r.tenant.enabledModules.length < ENGAGED_MODULE_THRESHOLD,
    );
    if (lowAdoption.length > 0) {
      const names = lowAdoption.slice(0, 3).map((r) => r.tenant.name).join(", ");
      out.push({
        key: "adoption",
        icon: Package,
        title: `${lowAdoption.length} tenant${lowAdoption.length === 1 ? "" : "s"} have low module adoption`,
        detail:
          "Fewer than 5 modules enabled — schedule an onboarding call to unlock more of the platform.",
        tenants: link(lowAdoption.map((r) => r.tenant.id)),
        count: lowAdoption.length,
        action: { label: "Show these tenants", onClick: () => setFocusParam("watch") },
        outreach: {
          label: "Queue onboarding outreach",
          task: {
            title: `Onboarding follow-up (${lowAdoption.length} low adoption)`,
            description: `Send module adoption check-in for ${names}${lowAdoption.length > 3 ? ` +${lowAdoption.length - 3} more` : ""}.`,
            category: "operations",
            priority: "medium",
            route: lowAdoption.length === 1 ? "tenant-detail" : "adoption-funnel",
            routeParams: lowAdoption.length === 1 ? { id: lowAdoption[0].tenant.id } : undefined,
          },
        },
      });
    }

    if (criticalBreaches.length > 0) {
      out.push({
        key: "breaches",
        icon: AlertTriangle,
        title: `${criticalBreaches.length} open critical breach${criticalBreaches.length === 1 ? "" : "es"}`,
        detail:
          "Risk events waiting on triage — resolve before they escalate to payout or compliance issues.",
        tenants: link([...new Set(criticalBreaches.map((b) => b.tenantId))]),
        count: criticalBreaches.length,
        action: { label: "Open queues", onClick: () => navigate("cross-tenant-queues") },
      });
    }

    if (highTickets.length > 0) {
      out.push({
        key: "tickets",
        icon: LifeBuoy,
        title: `${highTickets.length} high-priority support ticket${highTickets.length === 1 ? "" : "s"} open`,
        detail: "Slow first responses are the top churn signal for at-risk tenants.",
        tenants: link([...new Set(highTickets.map((s) => s.tenantId))]),
        count: highTickets.length,
        action: { label: "Open queues", onClick: () => navigate("cross-tenant-queues") },
        outreach: {
          label: "Queue SLA triage",
          task: {
            title: `Triage ${highTickets.length} high-priority support ticket(s)`,
            description: "Coordinate first responses across affected tenants.",
            category: "operations",
            priority: "urgent",
            route: "cross-tenant-queues",
          },
        },
      });
    }

    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allRows, criticalBreaches, highTickets, navigate, tenants]);

  const hasFilters =
    focus !== "all" || churnFilter !== "all" || planFilter !== "all" || Boolean(tenantFilterId);

  const postureTone: "success" | "warning" | "danger" =
    critical > 0 ? "danger" : watch > 0 ? "warning" : "success";
  const postureLabel =
    critical > 0
      ? `${critical} critical tenant${critical === 1 ? "" : "s"}`
      : watch > 0
        ? `${watch} on watch`
        : "Fleet healthy";

  const columns: Column<(typeof rows)[number]>[] = [
    {
      key: "tenant",
      header: "Tenant",
      cell: (r) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            navigate("tenant-detail", { id: r.tenant.id });
          }}
          className="text-start font-medium text-foreground underline-offset-2 hover:underline"
        >
          {r.tenant.name}
        </button>
      ),
      sortValue: (r) => r.tenant.name,
    },
    {
      key: "score",
      header: "Score",
      numeric: true,
      cell: (r) => (
        <span
          className="text-xs font-semibold tabular-nums"
          title={r.score.recommendations.join(" ")}
        >
          {r.score.score}
          <span className="ms-0.5 font-normal text-muted-foreground">/100</span>
        </span>
      ),
      sortValue: (r) => r.score.score,
    },
    {
      key: "health",
      header: "Health",
      cell: (r) => <Badge variant={healthTone[r.health]}>{healthLabel[r.health]}</Badge>,
      sortValue: (r) => (r.health === "critical" ? 0 : r.health === "watch" ? 1 : 2),
    },
    {
      key: "churn",
      header: "Churn risk",
      cell: (r) => (
        <span
          className="text-xs font-semibold tabular-nums"
          title={r.forecast.churnDrivers.join(" ") || "No churn signals."}
        >
          <span
            className={cn(
              "me-1.5 text-[11px] font-semibold uppercase tracking-wide",
              r.forecast.churnRisk === "high"
                ? "text-destructive"
                : r.forecast.churnRisk === "medium"
                  ? "text-amber-600 dark:text-amber-400"
                  : "text-emerald-600 dark:text-emerald-400",
            )}
          >
            {r.forecast.churnRisk}
          </span>
          {r.forecast.churnScore}/100
        </span>
      ),
      sortValue: (r) => r.forecast.churnScore,
    },
    {
      key: "status",
      header: "Status",
      cell: (r) => (
        <Badge variant="outline" className="capitalize">
          {r.tenant.status.replace(/_/g, " ")}
        </Badge>
      ),
      sortValue: (r) => r.tenant.status,
    },
    {
      key: "plan",
      header: "Plan",
      cell: (r) => <span className="text-xs capitalize">{r.tenant.plan}</span>,
      sortValue: (r) => r.tenant.plan,
    },
    {
      key: "modules",
      header: "Modules",
      numeric: true,
      cell: (r) => (
        <span className="text-xs tabular-nums">{r.tenant.enabledModules.length}</span>
      ),
      sortValue: (r) => r.tenant.enabledModules.length,
    },
    {
      key: "tickets",
      header: "Open tickets",
      numeric: true,
      cell: (r) => (
        <span className="text-xs tabular-nums">
          {r.openTickets.length}
          {r.highTickets.length > 0 ? ` (${r.highTickets.length} high)` : ""}
        </span>
      ),
      sortValue: (r) => r.openTickets.length,
    },
    {
      key: "breaches",
      header: "Open breaches",
      numeric: true,
      cell: (r) => <span className="text-xs tabular-nums">{r.openBreaches.length}</span>,
      sortValue: (r) => r.openBreaches.length,
    },
    {
      key: "actions",
      header: "Actions",
      cell: (r) => (
        <div className="flex items-center gap-1 whitespace-nowrap">
          <Button
            size="sm"
            variant="ghost"
            title="Open the full tenant profile"
            onClick={(e) => {
              e.stopPropagation();
              navigate("tenant-detail", { id: r.tenant.id });
            }}
          >
            Open tenant
          </Button>
          {r.health !== "healthy" && (
            <Button
              size="sm"
              variant="ghost"
              title="Review this tenant's usage, limits, and overage risk"
              onClick={(e) => {
                e.stopPropagation();
                navigate("usage-metering", { tenant: r.tenant.id });
              }}
            >
              Check usage
            </Button>
          )}
        </div>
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
                {allRows.length} tenants monitored
              </span>
              {!canManageTenants ? (
                <Badge variant="outline" className="gap-1 text-[11px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Tenant Health
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Health distribution, module adoption, and operational signals across every tenant — spot systemic risk before issues escalate.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("pending-tasks")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              Pending Tasks
            </Button>
          </div>
        </header>

        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading tenant health…"
        >
          {/* Scoped tenant banner when ?tenant= is active */}
          {tenantFilterId ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/5 px-4 py-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <Building2 className="h-4 w-4 text-primary" />
                <span className="font-medium text-foreground">
                  Scoped to tenant:{" "}
                  {scopedTenant ? scopedTenant.tenant.name : tenantFilterId}
                </span>
                <Badge variant="outline" className="font-mono text-[11px]">
                  {tenantFilterId}
                </Badge>
                {scopedTenant ? (
                  <Badge variant={healthTone[scopedTenant.health]}>
                    {healthLabel[scopedTenant.health]}
                  </Badge>
                ) : null}
              </div>
              <Button
                size="sm"
                variant="outline"
                className="h-7 gap-1 text-xs"
                onClick={() => {
                  const next = { ...router.params };
                  delete next.tenant;
                  navigate("tenant-health", next, { replace: true });
                }}
              >
                <X className="h-3 w-3" /> Show all tenants
              </Button>
            </div>
          ) : null}

          {/* 4-col Interactive KPI Strip */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard
              label="Tenants tracked"
              value={allRows.length}
              icon={Building2}
              deltaLabel="Click to view all"
              onClick={() => setFocusParam("all")}
            />
            <MetricCard
              label="Needs attention"
              value={critical}
              icon={AlertTriangle}
              tone={critical > 0 ? "negative" : "positive"}
              deltaLabel="suspended, terminated, or failed"
              onClick={() => setFocusParam(focus === "critical" ? "all" : "critical")}
            />
            <MetricCard
              label="On watch"
              value={watch}
              icon={Activity}
              tone={watch > 0 ? "warning" : "positive"}
              deltaLabel="trial / onboarding / low adoption"
              onClick={() => setFocusParam(focus === "watch" ? "all" : "watch")}
            />
            <MetricCard
              label="Healthy"
              value={healthy}
              icon={CheckCircle2}
              tone="positive"
              deltaLabel="active with full module footprint"
              onClick={() => setFocusParam(focus === "healthy" ? "all" : "healthy")}
            />
          </div>

          {/* Recommended Actions */}
          <Card>
            <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
              <div>
                <h2 className="font-serif text-sm font-semibold">Recommended Actions</h2>
                <p className="text-xs text-muted-foreground">
                  Suggested interventions, derived from live health signals.
                </p>
              </div>
              {recommendations.length > 0 && (
                <Badge variant="secondary" className="text-[11px]">
                  {recommendations.length} pending
                </Badge>
              )}
            </div>
            {recommendations.length === 0 ? (
              <p className="px-4 py-3 text-xs text-muted-foreground">
                Nothing needs intervention — all tenants are healthy.
              </p>
            ) : (
              <ul className="divide-y">
                {recommendations.map((rec) => {
                  const RecIcon = rec.icon;
                  return (
                    <li key={rec.key} className="flex flex-wrap items-center gap-3 px-4 py-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                        <RecIcon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">{rec.title}</p>
                        <p className="text-xs text-muted-foreground">{rec.detail}</p>
                        {rec.tenants.length > 0 && (
                          <p className="mt-0.5 text-[11px] text-muted-foreground">
                            Affects:{" "}
                            {rec.tenants.map((tn, i) => (
                              <span key={tn.id}>
                                {i > 0 && " · "}
                                <button
                                  type="button"
                                  className="font-medium text-primary underline-offset-2 hover:underline"
                                  title={`Open ${tn.name}`}
                                  onClick={() => navigate("tenant-detail", { id: tn.id })}
                                >
                                  {tn.name}
                                </button>
                              </span>
                            ))}
                            {rec.count > rec.tenants.length
                              ? ` +${rec.count - rec.tenants.length} more`
                              : ""}
                          </p>
                        )}
                      </div>
                      {rec.outreach && canManageTenants ? (
                        <Button
                          size="sm"
                          variant={queuedKeys[rec.key] ? "secondary" : "outline"}
                          className="h-8 text-xs whitespace-nowrap"
                          onClick={() => triggerIntervention(rec.key, rec.outreach!.task)}
                        >
                          {queuedKeys[rec.key] ? "Queued in Pending Tasks" : rec.outreach.label}
                        </Button>
                      ) : null}
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs whitespace-nowrap"
                        onClick={rec.action.onClick}
                      >
                        {rec.action.label} <ArrowRight className="ms-1 h-3.5 w-3.5" />
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          {/* Predictive insights */}
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
              <div>
                <h2 className="font-serif text-sm font-semibold">Predictive insights</h2>
                <p className="text-xs text-muted-foreground">
                  90-day churn risk and growth opportunities, derived from health, support, and plan usage.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-1.5">
                <Badge
                  variant={forecastCounts.high > 0 ? "destructive" : "secondary"}
                  className="text-[11px]"
                >
                  {forecastCounts.high} high churn risk
                </Badge>
                <Badge
                  variant={forecastCounts.nearLimit > 0 ? "default" : "secondary"}
                  className="text-[11px]"
                >
                  {forecastCounts.nearLimit} near plan limit
                </Badge>
                <Badge
                  variant={forecastCounts.underutilized > 0 ? "secondary" : "outline"}
                  className="text-[11px]"
                >
                  {forecastCounts.underutilized} underutilized
                </Badge>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-4 p-4 lg:grid-cols-2">
              <div className="space-y-3">
                <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <TrendingUp className="h-3.5 w-3.5" aria-hidden /> Highest churn risk
                </p>
                {churnRanked.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No tenant shows churn signals right now.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {churnRanked.slice(0, 4).map((r) => (
                      <li key={r.tenant.id} className="rounded-md border p-3">
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            className="text-start text-sm font-medium text-foreground underline-offset-2 hover:underline"
                            onClick={() => navigate("tenant-detail", { id: r.tenant.id })}
                          >
                            {r.tenant.name}
                          </button>
                          <span
                            className="flex items-center gap-2"
                            title={r.forecast.churnDrivers.join(" ")}
                          >
                            <span
                              className={cn(
                                "text-[11px] font-semibold uppercase tracking-wide",
                                r.forecast.churnRisk === "high"
                                  ? "text-destructive"
                                  : r.forecast.churnRisk === "medium"
                                    ? "text-amber-600 dark:text-amber-400"
                                    : "text-emerald-600 dark:text-emerald-400",
                              )}
                            >
                              {r.forecast.churnRisk} risk
                            </span>
                            <span className="text-xs font-semibold tabular-nums">
                              {r.forecast.churnScore}
                              <span className="font-normal text-muted-foreground">/100</span>
                            </span>
                          </span>
                        </div>
                        <div
                          className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted"
                          role="progressbar"
                          aria-valuenow={r.forecast.churnScore}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-label={`${r.tenant.name} churn risk: ${r.forecast.churnScore} of 100 (${r.forecast.churnRisk})`}
                        >
                          <div
                            className={cn(
                              "h-full rounded-full",
                              r.forecast.churnRisk === "high"
                                ? "bg-destructive"
                                : r.forecast.churnRisk === "medium"
                                  ? "bg-amber-500"
                                  : "bg-emerald-500",
                            )}
                            style={{ width: `${r.forecast.churnScore}%` }}
                          />
                        </div>
                        {r.forecast.churnDrivers.length > 0 && (
                          <p className="mt-1.5 text-[11px] text-muted-foreground">
                            {r.forecast.churnDrivers[0]}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-3">
                <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <Gauge className="h-3.5 w-3.5" aria-hidden /> Growth suggestions
                </p>
                {nearLimitTenants.length === 0 && underusedTenants.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    All tenants sit comfortably inside their plan — no expansion or adoption plays.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {nearLimitTenants.map((r) => (
                      <li key={`limit-${r.tenant.id}`} className="rounded-md border p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium">
                            {r.tenant.name} — at {r.forecast.peakUtilization}% of {r.tenant.plan}
                          </span>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs whitespace-nowrap"
                            onClick={() => navigate("usage-metering", { tenant: r.tenant.id })}
                          >
                            Usage <ArrowRight className="ms-1 h-3 w-3" />
                          </Button>
                        </div>
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          {r.forecast.suggestions[0]}
                        </p>
                      </li>
                    ))}
                    {underusedTenants.map((r) => (
                      <li key={`under-${r.tenant.id}`} className="rounded-md border p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium">
                            {r.tenant.name} — underusing the {r.tenant.plan} plan
                          </span>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs whitespace-nowrap"
                            onClick={() => navigate("tenant-detail", { id: r.tenant.id })}
                          >
                            Tenant <ArrowRight className="ms-1 h-3 w-3" />
                          </Button>
                        </div>
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          {r.forecast.suggestions[0]}
                        </p>
                        {canManageTenants ? (
                          <Button
                            size="sm"
                            variant={queuedKeys[`under-${r.tenant.id}`] ? "secondary" : "ghost"}
                            className="mt-1 h-7 text-xs"
                            onClick={() =>
                              triggerIntervention(`under-${r.tenant.id}`, {
                                title: `Adoption review: ${r.tenant.name}`,
                                description: `Underusing ${r.tenant.plan} plan (${r.tenant.enabledModules.length} modules enabled). Review adoption blockers.`,
                                category: "operations",
                                priority: "medium",
                                route: "tenant-detail",
                                routeParams: { id: r.tenant.id },
                              })
                            }
                          >
                            {queuedKeys[`under-${r.tenant.id}`]
                              ? "Adoption review queued"
                              : "Queue adoption review"}
                          </Button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </Card>

          {/* Module adoption + operational signals */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card>
              <CardContent className="space-y-3 p-4">
                <div className="flex items-center gap-2">
                  <Package className="h-4 w-4 text-primary" />
                  <p className="text-sm font-medium">Module adoption</p>
                  <Badge variant="secondary" className="ms-auto">
                    {adoption.length} modules
                  </Badge>
                </div>
                {adoption.length === 0 ? (
                  <EmptyState
                    title="No module data"
                    description="No tenants have enabled modules yet."
                    icon={Inbox}
                  />
                ) : (
                  <div className="space-y-2">
                    {adoption.slice(0, 6).map((a) => (
                      <div key={a.module} className="space-y-1">
                        <div className="flex items-baseline justify-between text-xs">
                          <span className="capitalize text-muted-foreground">
                            {a.module.replace(/-/g, " ")}
                          </span>
                          <span className="font-semibold tabular-nums">
                            {a.pct}% of tenants
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-primary"
                            style={{ width: `${a.pct}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardContent className="space-y-3 p-4">
                <div className="flex items-center gap-2">
                  <LifeBuoy className="h-4 w-4 text-primary" />
                  <p className="text-sm font-medium">Risk alerts &amp; support load</p>
                </div>
                <div className="space-y-2 text-sm">
                  <div className="flex items-center justify-between rounded-md bg-muted/50 px-3 py-2">
                    <span className="flex items-center gap-2 text-muted-foreground">
                      <Users className="h-3.5 w-3.5" /> Open support tickets
                    </span>
                    <span className="font-semibold tabular-nums">{openTickets.length}</span>
                  </div>
                  <div className="flex items-center justify-between rounded-md bg-muted/50 px-3 py-2">
                    <span className="flex items-center gap-2 text-muted-foreground">
                      <AlertTriangle className="h-3.5 w-3.5" /> High / urgent tickets
                    </span>
                    <span
                      className={cn(
                        "font-semibold tabular-nums",
                        highTickets.length > 0 && "text-amber-600 dark:text-amber-400",
                      )}
                    >
                      {highTickets.length}
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded-md bg-muted/50 px-3 py-2">
                    <span className="flex items-center gap-2 text-muted-foreground">
                      <ShieldAlert className="h-3.5 w-3.5" /> Open breaches (all tenants)
                    </span>
                    <span className="font-semibold tabular-nums">{openBreaches.length}</span>
                  </div>
                  <div className="flex items-center justify-between rounded-md bg-muted/50 px-3 py-2">
                    <span className="flex items-center gap-2 text-muted-foreground">
                      <Activity className="h-3.5 w-3.5" /> Critical breaches
                    </span>
                    <span
                      className={cn(
                        "font-semibold tabular-nums",
                        criticalBreaches.length > 0 && "text-destructive",
                      )}
                    >
                      {criticalBreaches.length}
                    </span>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full"
                  onClick={() => navigate("cross-tenant-queues")}
                >
                  Open cross-tenant queues <ArrowRight className="ms-1 h-3.5 w-3.5" />
                </Button>
              </CardContent>
            </Card>
          </div>

          {/* Health Focus + Churn Risk + Plan Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {VALID_FOCUS.map((f) => (
                <Button
                  key={f}
                  size="sm"
                  variant={focus === f ? "default" : "outline"}
                  className="h-8 text-xs"
                  onClick={() => setFocusParam(f)}
                >
                  {f === "all" ? "All tenants" : healthLabel[f]}
                  {f !== "all"
                    ? ` (${f === "critical" ? critical : f === "watch" ? watch : healthy})`
                    : ""}
                </Button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={churnFilter}
                onValueChange={(v) => setChurnFilter(v as ChurnRisk | "all")}
              >
                <SelectTrigger className="h-8 w-36 text-xs" aria-label="Filter by churn risk">
                  <SelectValue placeholder="Churn risk" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All churn risk</SelectItem>
                  <SelectItem value="high">High risk</SelectItem>
                  <SelectItem value="medium">Medium risk</SelectItem>
                  <SelectItem value="low">Low risk</SelectItem>
                </SelectContent>
              </Select>

              <Select value={planFilter} onValueChange={setPlanFilter}>
                <SelectTrigger className="h-8 w-36 text-xs" aria-label="Filter by plan">
                  <SelectValue placeholder="Plan" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All plans</SelectItem>
                  {PLAN_OPTIONS.map((p) => (
                    <SelectItem key={p} value={p} className="capitalize">
                      {p}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {hasFilters ? (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 gap-1 text-xs"
                  onClick={clearAllFilters}
                >
                  <RotateCcw className="h-3 w-3" /> Reset
                </Button>
              ) : null}

              <Button
                size="sm"
                variant="ghost"
                className="h-8 text-xs"
                onClick={() => navigate("tenants")}
              >
                All tenants view <ArrowRight className="ms-1 h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          {/* Tenant list with health indicators */}
          <DataTable
            columns={columns}
            data={rows}
            rowKey={(r) => r.tenant.id}
            searchableText={(r) =>
              `${r.tenant.name} ${r.tenant.plan} ${r.tenant.status} ${r.forecast.churnRisk}`
            }
            searchPlaceholder="Search tenants…"
            onRowClick={(r) => navigate("tenant-detail", { id: r.tenant.id })}
            emptyTitle="No tenants in this view"
            emptyDescription="Switch the health focus, churn risk, or plan filter to see other tenants."
            emptyAction={
              hasFilters ? (
                <Button size="sm" variant="outline" onClick={clearAllFilters}>
                  Reset filters
                </Button>
              ) : undefined
            }
            exportCsv={{
              filename: "tenant-health",
              headers: [
                "Tenant",
                "Score",
                "Health",
                "Churn Risk",
                "Churn Score",
                "Status",
                "Plan",
                "Modules",
                "Open Tickets",
                "Open Breaches",
              ],
              toRow: (r) => [
                r.tenant.name,
                String(r.score.score),
                healthLabel[r.health],
                r.forecast.churnRisk,
                String(r.forecast.churnScore),
                r.tenant.status,
                r.tenant.plan,
                String(r.tenant.enabledModules.length),
                String(r.openTickets.length),
                String(r.openBreaches.length),
              ],
            }}
          />
        </PageAsyncBoundary>
      </PageContent>
    </Page>
  );
}
