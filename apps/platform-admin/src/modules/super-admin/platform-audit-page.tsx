"use client";

/**
 * Platform Audit Log — cross-tenant audit trail (spec §6, §61).
 *
 * Super-admin only. Surfaces the entire `auditLog` (all tenants + the
 * platform-scoped stream) with a tenant filter, severity KPIs, free-text
 * search, and CSV export. Mirrors the per-tenant `AuditPage` pattern
 * (audit-page.tsx) but operates across every tenant in the platform.
 *
 * UX notes:
 *   - §22 Contextual Actions: the Export CSV action lives in the
 *     PageHeader next to the title (where the operator decides to export).
 *   - §24 Destructive Actions: read-only surface, so no AlertDialog
 *     friction is needed; the Export action is non-destructive.
 *   - §41 visual hierarchy: KPI row → filter bar → DataTable.
 */

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import { useConsoleStore } from "@/lib/platform/console-store";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  ScrollText,
  Activity,
  ShieldAlert,
  ShieldQuestion,
  Clock,
  Download,
  Building2,
  Rocket,
  CreditCard,
  Shield,
  Plug,
  Gauge,
} from "lucide-react";
import { getPlatformAudit } from "@/lib/platform/mock-data";
import { exportToCsv } from "@/lib/platform/export-utils";
import { can } from "@/lib/platform/permission-engine";
import type { AuditEntry } from "@/lib/platform/types";
import type { AuditRecord } from "@/lib/platform/console-store";

/* ------------------------------------------------------------------ */
/* Helpers                                                            */
/* ------------------------------------------------------------------ */

const severityTone = (sev: string): "danger" | "warning" | "info" =>
  sev === "critical" ? "danger" : sev === "warning" ? "warning" : "info";

const severityIcon = (sev: string) =>
  sev === "critical" ? ShieldAlert : sev === "warning" ? ShieldQuestion : Activity;

/* Go-live wizard trail (go-live report, P2-b) — the seven `go_live.*`
 * actions get a per-step glyph and a tint so a firm's run reads as one
 * story in a mixed audit stream instead of seven identical strings. */
const goLiveActionIcon = (action: string) => {
  switch (action) {
    case "go_live.tenant_registered":
      return Building2;
    case "go_live.plan_set":
      return CreditCard;
    case "go_live.kyc_selected":
      return Shield;
    case "go_live.connectors_set":
      return Plug;
    case "go_live.risk_defaults_set":
      return Gauge;
    default:
      // run_started + completed — the run's bookends.
      return Rocket;
  }
};

/** Completed is business-significant (amber); the in-between steps read
 *  as the same teal used for informational platform events. */
const goLiveActionClass = (action: string) =>
  action === "go_live.completed"
    ? "text-amber-700 dark:text-amber-400"
    : "text-teal-700 dark:text-teal-400";

/** Resolve a tenant id to a display name, including runtime-created tenants. */
const makeTenantName = (roster: { id: string; name: string }[]) => {
  return (tid?: string): string | null => {
    if (!tid) return null;
    if (tid === "platform") return "Platform";
    return roster.find((t) => t.id === tid)?.name ?? null;
  };
};

/** Human-readable entity category for a raw `target` string. */
const entityLabel = (target?: string): string => {
  if (!target) return "Console";
  if (target.startsWith("INC")) return "Incident";
  if (target.startsWith("tenant-")) return "Tenant"; // bare tenant id
  if (target.includes(".")) {
    const [head, tail] = target.split(".");
    if (head === "control") return "Emergency control";
    if (head === "tenant") return `Tenant status → ${tail}`;
    if (head === "provisioning") return "Provisioning saga";
    return head;
  }
  return "Platform setting"; // e.g. `global_defaults`
};

/** Map a live console-store record onto the shared AuditEntry shape. */
const consoleEntry = (r: AuditRecord): AuditEntry => ({
  id: r.id,
  timestamp: new Date(r.at).toISOString(),
  actor: r.actor,
  action: r.action,
  entity: entityLabel(r.target),
  entityId: r.target,
  summary: r.detail ?? r.action,
  severity: r.severity,
  module: "console",
  tenantId: r.tenantId,
});

const formatTimestamp = (iso: string): string => {
  const d = new Date(iso);
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

/* ------------------------------------------------------------------ */
/* Page                                                               */
/* ------------------------------------------------------------------ */

export function PlatformAuditPage() {
  const { navigate, user } = usePlatform();
  const tenants = useTenants();
  const consoleStore = useConsoleStore();
  const [tenantFilter, setTenantFilter] = useState<string>("all");
  const [severityFilter, setSeverityFilter] = useState<"all" | "critical" | "warning" | "info">("all");
  const [selectedEvent, setSelectedEvent] = useState<AuditEntry | null>(null);

  const canOpenTenantDetail = can("platform.tenants.read", user);
  const canOpenModelAudit = can("*", user);

  const tenantName = useMemo(
    () => makeTenantName(tenants),
    [tenants],
  );

  // Seed stream loads through the mock layer (loading/error/retry states);
  // live console-store records merge in reactively on top of it.
  const {
    data: seeded,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => getPlatformAudit(), { delayMs: 450 }), []);

  const allEvents = useMemo<AuditEntry[]>(() => {
    // Live console-store events (lifecycle changes, escalations, provisioning,
    // support assist…) merge with the seeded cross-tenant trail, newest first.
    const live = consoleStore.audit.map(consoleEntry);
    return [...live, ...(seeded ?? [])].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
    );
  }, [consoleStore.audit, seeded]);

  const filtered = useMemo(() => {
    return allEvents.filter((e) => {
      if (tenantFilter === "platform") {
        if (e.tenantId !== "platform" && e.tenantId !== undefined) return false;
      } else if (tenantFilter !== "all" && e.tenantId !== tenantFilter) {
        return false;
      }
      if (severityFilter !== "all" && e.severity !== severityFilter) {
        return false;
      }
      return true;
    });
  }, [allEvents, tenantFilter, severityFilter]);

  // KPI counts derived from the UNFILTERED stream so the headline numbers
  // stay stable regardless of the operator's current tenant filter / search.
  const totalEvents = allEvents.length;
  const criticalCount = allEvents.filter((e) => e.severity === "critical").length;
  const warningCount = allEvents.filter((e) => e.severity === "warning").length;
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  const last24h = allEvents.filter(
    (e) => new Date(e.timestamp).getTime() >= cutoff,
  ).length;

  const columns: Column<AuditEntry>[] = [
    {
      key: "timestamp",
      header: "Timestamp",
      cell: (e) => (
        <span className="text-xs text-muted-foreground tabular-nums">
          {formatTimestamp(e.timestamp)}
        </span>
      ),
      sortValue: (e) => e.timestamp,
      width: "180px",
    },
    {
      key: "actor",
      header: "Actor",
      cell: (e) => <span className="font-medium text-foreground">{e.actor}</span>,
      sortValue: (e) => e.actor,
    },
    {
      key: "action",
      header: "Action",
      cell: (e) => {
        // go_live.* rows carry a per-step glyph + tint (P2-b).
        if (e.action.startsWith("go_live.")) {
          const Icon = goLiveActionIcon(e.action);
          return (
            <span
              className={`inline-flex items-center gap-1.5 text-sm ${goLiveActionClass(e.action)}`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span className="font-mono">{e.action}</span>
            </span>
          );
        }
        return <span className="text-sm">{e.action}</span>;
      },
      sortValue: (e) => e.action,
    },
    {
      key: "entity",
      header: "Entity",
      cell: (e) => (
        <div className="flex flex-col">
          <span className="text-sm">{e.entity}</span>
          {e.entityId ? (
            <span className="text-[10px] text-muted-foreground">{e.entityId}</span>
          ) : null}
        </div>
      ),
      sortValue: (e) => e.entity,
    },
    {
      key: "tenantId",
      header: "Tenant",
      cell: (e) => {
        const name = tenantName(e.tenantId);
        if (!name) {
          return <span className="text-xs text-muted-foreground">—</span>;
        }
        const isPlatform = e.tenantId === "platform";
        return (
          <Badge
            variant="outline"
            className="gap-1 text-[10px]"
            title={isPlatform ? "Platform-wide event" : `Tenant: ${name}`}
          >
            <Building2 className="h-3 w-3" />
            {name}
          </Badge>
        );
      },
      sortValue: (e) => e.tenantId ?? "—",
    },
    {
      key: "severity",
      header: "Severity",
      cell: (e) => {
        const Icon = severityIcon(e.severity);
        return (
          <StatusBadge tone={severityTone(e.severity)}>
            <span className="inline-flex items-center gap-1">
              <Icon className="h-3 w-3" />
              <span className="capitalize">{e.severity}</span>
            </span>
          </StatusBadge>
        );
      },
      sortValue: (e) => e.severity,
    },
    {
      key: "module",
      header: "Module",
      cell: (e) =>
        e.module ? (
          <Badge variant="secondary" className="text-[10px]">
            {e.module}
          </Badge>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        ),
      sortValue: (e) => e.module ?? "—",
    },
    {
      key: "summary",
      header: "Summary",
      cell: (e) => (
        // Clamp to two lines instead of clipping mid-word at the table edge
        <span className="line-clamp-2 max-w-[260px] text-sm text-muted-foreground">{e.summary}</span>
      ),
      sortValue: (e) => e.summary,
    },
  ];

  const handleExport = () => {
    exportToCsv<AuditEntry>(
      filtered,
      [
        { key: "id", header: "ID", value: (e) => e.id },
        { key: "timestamp", header: "Timestamp", value: (e) => e.timestamp },
        { key: "actor", header: "Actor", value: (e) => e.actor },
        { key: "action", header: "Action", value: (e) => e.action },
        { key: "entity", header: "Entity", value: (e) => e.entity },
        { key: "entityId", header: "Entity ID", value: (e) => e.entityId ?? "" },
        {
          key: "tenant",
          header: "Tenant",
          value: (e) => tenantName(e.tenantId) ?? "—",
        },
        { key: "severity", header: "Severity", value: (e) => e.severity },
        { key: "module", header: "Module", value: (e) => e.module ?? "" },
        { key: "summary", header: "Summary", value: (e) => e.summary },
      ],
      `platform-audit-${Date.now()}.csv`,
    );
  };

  return (
    <Page>
      <PageHeader
        title="Platform Audit Log"
        description="Cross-tenant audit trail of all admin, user, and system actions across the entire platform."
        icon={ScrollText}
        actions={
          <>
            <Button size="sm" variant="ghost" onClick={() => navigate("audit-log")}>
              Event log
            </Button>
            {canOpenModelAudit ? (
              <Button size="sm" variant="ghost" onClick={() => navigate("model-audit-log")}>
                Model audit
              </Button>
            ) : null}
            <Button size="sm" variant="outline" onClick={handleExport}>
              <Download className="me-1.5 h-4 w-4" /> Export CSV
            </Button>
          </>
        }
      />
      <PageContent>
        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={seeded !== undefined}
          loadingLabel="Loading audit trail…"
        >
        {/* KPI row — click to filter by severity */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard
            label="Total Events"
            value={totalEvents}
            icon={Activity}
            tone="default"
            onClick={() => setSeverityFilter("all")}
          />
          <MetricCard
            label="Critical"
            value={criticalCount}
            icon={ShieldAlert}
            tone={criticalCount > 0 ? "negative" : "positive"}
            onClick={() => setSeverityFilter((prev) => (prev === "critical" ? "all" : "critical"))}
          />
          <MetricCard
            label="Warnings"
            value={warningCount}
            icon={ShieldQuestion}
            tone={warningCount > 0 ? "warning" : "positive"}
            onClick={() => setSeverityFilter((prev) => (prev === "warning" ? "all" : "warning"))}
          />
          <MetricCard label="Last 24h" value={last24h} icon={Clock} tone="default" />
        </div>

        {/* Scope & severity bar — DataTable owns the single search input below */}
        <div className="flex flex-wrap items-center gap-2">
          <Select value={tenantFilter} onValueChange={setTenantFilter}>
            <SelectTrigger className="h-9 w-full sm:w-[220px] text-sm">
              <SelectValue placeholder="All firms" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All firms & platform</SelectItem>
              <SelectItem value="platform">Platform-wide only</SelectItem>
              {tenants
                .filter((t) => t.id !== "platform")
                .map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>

          <div className="inline-flex items-center rounded-md border bg-muted/30 p-0.5">
            {(["all", "critical", "warning", "info"] as const).map((sev) => (
              <button
                key={sev}
                type="button"
                onClick={() => setSeverityFilter(sev)}
                className={
                  severityFilter === sev
                    ? "rounded px-2.5 py-1 text-xs font-medium bg-background text-foreground shadow-xs capitalize"
                    : "rounded px-2.5 py-1 text-xs font-medium text-muted-foreground hover:text-foreground capitalize"
                }
              >
                {sev === "all" ? "All severities" : sev}
              </button>
            ))}
          </div>

          <span className="ms-auto text-xs text-muted-foreground tabular-nums">
            Showing {filtered.length} of {allEvents.length} events
          </span>
        </div>

        <DataTable
          columns={columns}
          data={filtered}
          rowKey={(e) => e.id}
          onRowClick={(e) => setSelectedEvent(e)}
          pageSize={15}
          searchableText={(e) =>
            `${e.actor} ${e.action} ${e.entity} ${e.summary} ${
              tenantName(e.tenantId) ?? ""
            }`
          }
          searchPlaceholder="Search actor, action, entity, summary, or firm…"
          emptyTitle="No audit events"
          emptyDescription="No events match the current scope, severity, or search query."
        />
        </PageAsyncBoundary>

        <Sheet open={selectedEvent !== null} onOpenChange={(o) => { if (!o) setSelectedEvent(null); }}>
          <SheetContent className="sm:max-w-md">
            {selectedEvent ? (
              <>
                <SheetHeader>
                  <SheetTitle className="font-mono text-base">{selectedEvent.action}</SheetTitle>
                  <SheetDescription>
                    {formatTimestamp(selectedEvent.timestamp)} · ID {selectedEvent.id}
                  </SheetDescription>
                </SheetHeader>
                <div className="mt-4 space-y-4 text-sm">
                  <div className="rounded-md border p-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Actor</span>
                      <span className="font-medium">{selectedEvent.actor}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Severity</span>
                      <StatusBadge tone={severityTone(selectedEvent.severity)}>{selectedEvent.severity}</StatusBadge>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Entity</span>
                      <span className="font-mono">{selectedEvent.entity}{selectedEvent.entityId ? ` (${selectedEvent.entityId})` : ""}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Tenant Scope</span>
                      <span>{tenantName(selectedEvent.tenantId) ?? "Platform"}</span>
                    </div>
                    {selectedEvent.module ? (
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">Module</span>
                        <Badge variant="secondary" className="text-[10px]">{selectedEvent.module}</Badge>
                      </div>
                    ) : null}
                  </div>
                  <div className="rounded-md border p-3">
                    <p className="text-xs font-medium mb-1">Summary</p>
                    <p className="text-xs text-muted-foreground">{selectedEvent.summary}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {canOpenTenantDetail && selectedEvent.tenantId && selectedEvent.tenantId !== "platform" ? (
                      <Button
                        size="sm"
                        onClick={() => {
                          const tid = selectedEvent.tenantId!;
                          setSelectedEvent(null);
                          navigate("tenant-detail", { id: tid });
                        }}
                      >
                        <Building2 className="me-1.5 h-3.5 w-3.5" /> Open Firm Detail
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setSelectedEvent(null);
                        navigate("audit-log");
                      }}
                    >
                      Open Raw Event Log
                    </Button>
                  </div>
                </div>
              </>
            ) : null}
          </SheetContent>
        </Sheet>
      </PageContent>
    </Page>
  );
}
