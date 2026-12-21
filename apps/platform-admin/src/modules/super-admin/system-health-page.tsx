"use client";

/**
 * System Health — research item #4.
 *
 * Renders the one shared service catalog from
 * `lib/platform/operations-signals.ts` (Operations Home renders the
 * aggregated summary of the same catalog). The page keeps its status
 * filter chip row and shows per-service latency / uptime / region.
 *
 * The `?service=<id>` query param (set by deep links from Operations
 * Home attention items) pre-selects a service tile — the tile is
 * highlighted on arrival.
 */

import { useMemo, useState, useEffect } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { useEscapeKey } from "@/hooks/use-escape-key";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/platform/status";
import { PLATFORM_SERVICES, serviceIcon, statusTones } from "@/lib/platform/operations-signals";
import { readIncidents, effectiveSeverity } from "@/lib/platform/incident-center-store";
import { can } from "@/lib/platform/permission-engine";
import {
  Server,
  Zap,
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
} from "lucide-react";

const STATUS_SORT_RANK: Record<string, number> = {
  down: 0,
  degraded: 1,
  operational: 2,
};

export function SystemHealthPage() {
  const { navigate, router, user } = usePlatform();
  const canOpenIncidents = can("platform.incidents.read", user);
  const canOpenBridgeSync = can("*", user);
  const [statusFilter, setStatusFilter] = useState<string>(router.params.status ?? "all");
  const [highlightService, setHighlightService] = useState<string | null>(router.params.service ?? null);
  const [selectedService, setSelectedService] = useState<string | null>(router.params.service ?? null);

  // Sync deep-link target from URL params (`?service=<id>` and `?status=`).
  useEffect(() => {
    if (router.params.service) {
      setHighlightService(router.params.service);
      setSelectedService(router.params.service);
      setStatusFilter("all");
    }
    if (router.params.status) {
      setStatusFilter(router.params.status);
    }
  }, [router.params.service, router.params.status]);

  const handleStatusChange = (nextStatus: string) => {
    setStatusFilter(nextStatus);
    const params: Record<string, string> = {};
    if (nextStatus !== "all") params.status = nextStatus;
    if (highlightService) params.service = highlightService;
    navigate("system-health", params, { replace: true });
  };

  // Escape key closes detail sheet
  useEscapeKey(selectedService !== null, () => setSelectedService(null));

  // Async seam (frontend-first): service status resolves via the mock layer.
  const {
    data: loadedServices,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => PLATFORM_SERVICES, { delayMs: 400 }), []);
  const services = loadedServices ?? [];

  const filtered = useMemo(() => {
    const base = statusFilter === "all" ? services : services.filter((s) => s.status === statusFilter);
    return [...base].sort(
      (a, b) => (STATUS_SORT_RANK[a.status] ?? 9) - (STATUS_SORT_RANK[b.status] ?? 9),
    );
  }, [services, statusFilter]);

  const stats = useMemo(() => {
    const totalLatency = services.reduce((s, svc) => s + (svc.latencyMs ?? 0), 0);
    const totalUptime = services.reduce((s, svc) => s + (svc.uptimePct ?? 0), 0);
    const totalCount = services.filter((s) => s.latencyMs !== null).length;
    return {
      operational: services.filter((s) => s.status === "operational").length,
      degraded: services.filter((s) => s.status === "degraded").length,
      down: services.filter((s) => s.status === "down").length,
      avgLatency: totalCount > 0 ? totalLatency / totalCount : 0,
      avgUptime: totalCount > 0 ? totalUptime / totalCount : 0,
    };
  }, [services]);

  const activeIncidentsCount = readIncidents().filter(
    (i) => effectiveSeverity(i, {}) !== "resolved",
  ).length;

  const filterCounts: Record<string, number> = {
    all: services.length,
    down: stats.down,
    degraded: stats.degraded,
    operational: stats.operational,
  };

  return (
    <Page>
      <PageHeader
        title="System Health"
        description="Live service availability, latency snapshots, and incident posture across all platform regions."
        icon={Server}
        actions={
          canOpenBridgeSync || canOpenIncidents ? (
            <>
              {canOpenBridgeSync ? (
                <Button variant="outline" size="sm" onClick={() => navigate("bridge-sync-log")}>
                  <Activity className="me-1.5 h-4 w-4" /> Bridge Sync
                </Button>
              ) : null}
              {canOpenIncidents ? (
                <Button variant="outline" size="sm" onClick={() => navigate("incident-center")}>
                  <Clock className="me-1.5 h-4 w-4" /> Incident Center
                </Button>
              ) : null}
            </>
          ) : undefined
        }
      />
      <PageContent>
        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={loadedServices !== undefined}
          loadingLabel="Loading system health…"
        >
        {/* KPI Row */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Operational Services"
            value={`${stats.operational}/${services.length}`}
            icon={CheckCircle2}
            tone={stats.down > 0 ? "negative" : stats.degraded > 0 ? "warning" : "positive"}
            onClick={() => handleStatusChange(stats.degraded > 0 ? "degraded" : "all")}
          />
          <MetricCard
            label="Avg Uptime (30d)"
            value={`${stats.avgUptime.toFixed(2)}%`}
            icon={Server}
            tone="positive"
          />
          <MetricCard
            label="Avg Latency"
            value={`${Math.round(stats.avgLatency)}ms`}
            icon={Zap}
          />
          <MetricCard
            label="Active Incidents"
            value={activeIncidentsCount}
            icon={AlertTriangle}
            tone={activeIncidentsCount > 0 ? "warning" : "positive"}
            onClick={canOpenIncidents ? () => navigate("incident-center") : undefined}
          />
        </div>

        {/* Service status grid */}
        <Card>
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold">Service Status</h2>
                <p className="text-xs text-muted-foreground">
                  Degraded and offline services are pinned to the top. Click any service to inspect latency and incidents.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(["all", "down", "degraded", "operational"] as const).map((s) => (
                  <Button
                    key={s}
                    size="sm"
                    variant={statusFilter === s ? "default" : "outline"}
                    onClick={() => handleStatusChange(s)}
                    className="h-7 px-2.5 text-xs capitalize"
                  >
                    {s}
                    <span className="ms-1 text-[11px] tabular-nums opacity-75">
                      ({filterCounts[s] ?? 0})
                    </span>
                  </Button>
                ))}
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filtered.map((svc) => {
                const Icon = serviceIcon[svc.id] ?? Server;
                return (
                  <button
                    type="button"
                    key={svc.id}
                    onClick={() => setSelectedService(svc.id)}
                    className={`text-left rounded-lg border p-4 transition-colors hover:bg-muted/40 ${
                      highlightService === svc.id
                        ? "ring-2 ring-blue-500 ring-offset-1"
                        : svc.status === "degraded"
                          ? "border-amber-500/30 bg-amber-50/50 dark:bg-amber-950/10"
                          : svc.status === "operational"
                            ? "border-border bg-card"
                            : "border-rose-500/30 bg-rose-50/50 dark:bg-rose-950/10"
                    }`}
                  >
                    <div className="flex items-start justify-between">
                      <div
                        className={`rounded-md p-2 ${
                          svc.status === "operational"
                            ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400"
                            : svc.status === "degraded"
                              ? "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-400"
                              : "bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-400"
                        }`}
                      >
                        <Icon className="h-5 w-5" />
                      </div>
                      <StatusBadge tone={statusTones[svc.status]}>{svc.status}</StatusBadge>
                    </div>
                    <div className="mt-3">
                      <p className="font-medium text-sm">{svc.name}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">{svc.region}</p>
                    </div>
                    <div className="mt-3 flex items-center gap-4 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Zap className="h-3 w-3" /> {svc.latencyMs !== null ? `${svc.latencyMs}ms` : "—"}
                      </span>
                      {svc.uptimePct !== undefined ? (
                        <span className="flex items-center gap-1">
                          <CheckCircle2 className="h-3 w-3" /> {svc.uptimePct}%
                        </span>
                      ) : null}
                    </div>
                    {/* Uptime bar */}
                    {svc.uptimePct !== undefined ? (
                      <div className="mt-2 h-1.5 w-full rounded-full bg-muted overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            svc.uptimePct >= 99.9
                              ? "bg-emerald-500"
                              : svc.uptimePct >= 99.5
                                ? "bg-amber-500"
                                : "bg-rose-500"
                          }`}
                          style={{ width: `${Math.min(svc.uptimePct, 100)}%` }}
                        />
                      </div>
                    ) : null}
                  </button>
                );
              })}
            </div>
            {filtered.length === 0 && (
              <div className="flex flex-col items-center justify-center p-8 text-center">
                <Server className="h-8 w-8 text-muted-foreground mx-auto" />
                <p className="mt-2 font-medium">No services match filter</p>
              </div>
            )}
          </CardContent>
        </Card>
        </PageAsyncBoundary>
      </PageContent>

      <Sheet
        open={selectedService !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedService(null);
        }}
      >
        <SheetContent className="sm:max-w-md">
          {(() => {
            const svc = services.find((s) => s.id === selectedService);
            if (!svc) return null;
            const relatedIncidents = readIncidents().filter((i) =>
              i.affectedServices.some((s) => s.toLowerCase().includes(svc.id) || s.toLowerCase().includes(svc.id.replace("-", " "))) ||
              i.title.toLowerCase().includes(svc.name.toLowerCase().split(" ")[0]),
            );
            return (
              <>
                <SheetHeader>
                  <SheetTitle className="flex items-center gap-2">
                    {svc.name}
                    <StatusBadge tone={statusTones[svc.status]}>{svc.status}</StatusBadge>
                  </SheetTitle>
                  <SheetDescription>Region: {svc.region}</SheetDescription>
                </SheetHeader>
                <div className="mt-6 space-y-4 text-sm">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-lg border p-3">
                      <p className="text-xs text-muted-foreground">P50 Latency</p>
                      <p className="text-lg font-bold tabular-nums">{svc.latencyMs !== null ? `${svc.latencyMs}ms` : "—"}</p>
                    </div>
                    <div className="rounded-lg border p-3">
                      <p className="text-xs text-muted-foreground">30d Uptime</p>
                      <p className="text-lg font-bold tabular-nums">{svc.uptimePct !== undefined ? `${svc.uptimePct}%` : "—"}</p>
                    </div>
                  </div>
                  <div className="rounded-lg border p-3 space-y-1.5">
                    <p className="text-xs font-medium text-muted-foreground">Related incidents ({relatedIncidents.length})</p>
                    {relatedIncidents.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No active or recent incidents targeting this service.</p>
                    ) : (
                      relatedIncidents.slice(0, 4).map((inc) => (
                        <div key={inc.id} className="flex items-center justify-between text-xs border-b last:border-b-0 py-1">
                          <span className="truncate font-medium">{inc.title}</span>
                          <Badge variant="outline" className="text-[10px]">{inc.severity}</Badge>
                        </div>
                      ))
                    )}
                  </div>
                  {canOpenBridgeSync || canOpenIncidents ? (
                    <div className="flex gap-2">
                      {canOpenBridgeSync ? (
                        <Button size="sm" variant="outline" className="flex-1" onClick={() => { setSelectedService(null); navigate("bridge-sync-log"); }}>
                          Bridge Sync Log
                        </Button>
                      ) : null}
                      {canOpenIncidents ? (
                        <Button size="sm" variant="outline" className="flex-1" onClick={() => { setSelectedService(null); navigate("incident-center"); }}>
                          Open Incident Center
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </>
            );
          })()}
        </SheetContent>
      </Sheet>
    </Page>
  );
}