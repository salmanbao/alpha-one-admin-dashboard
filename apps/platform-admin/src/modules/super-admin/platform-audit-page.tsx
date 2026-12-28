"use client";

/**
 * Platform Audit Log — cross-tenant immutable audit trail (spec §6, §61).
 *
 * Primary landing view for the `audit-reviewer` role. Read-only surface
 * with forensic filtering (tenant, severity, module, actor, date range,
 * last-24h toggle), persisted saved queries, quick forensic presets,
 * controlled TableState synced with audited CSV export, and an enhanced
 * inspector Sheet with raw JSON payload copy/export and pivot actions.
 */

import { useMemo, useState, useSyncExternalStore } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import { recordAudit, useConsoleStore, type AuditRecord } from "@/lib/platform/console-store";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column, type TableState } from "@/components/platform/data-table";
import { StatusBadge } from "@/components/platform/status";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { DrawerCopyButton } from "@/components/platform/drawer-parts";
import {
  Activity,
  Bookmark,
  Building2,
  Clock,
  Copy,
  CreditCard,
  Download,
  Eye,
  FileJson,
  Gauge,
  Lock,
  Plug,
  Rocket,
  RotateCcw,
  Shield,
  ShieldAlert,
  ShieldQuestion,
  Sparkles,
  Trash2,
} from "lucide-react";
import { getPlatformAudit } from "@/lib/platform/mock-data";
import { exportToCsv } from "@/lib/platform/export-utils";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import type { AuditEntry, TenantContext } from "@/lib/platform/types";

const SAVED_QUERIES_KEY = "pfaas:platform-admin:platform-audit-queries:v1";

interface SavedAuditQuery {
  id: string;
  name: string;
  tenantFilter: string;
  severityFilter: "all" | "critical" | "warning" | "info";
  moduleFilter: string;
  actorFilter: string;
  fromDate: string;
  toDate: string;
  last24hOnly: boolean;
  search: string;
}

const EMPTY_QUERIES: SavedAuditQuery[] = [];
let cachedQueries: SavedAuditQuery[] = EMPTY_QUERIES;
let queriesHydrated = false;
const queryListeners = new Set<() => void>();

function hydrateQueries(): SavedAuditQuery[] {
  if (queriesHydrated || typeof window === "undefined") return cachedQueries;
  queriesHydrated = true;
  try {
    const raw = window.localStorage.getItem(SAVED_QUERIES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) cachedQueries = parsed as SavedAuditQuery[];
    }
  } catch {
    cachedQueries = EMPTY_QUERIES;
  }
  return cachedQueries;
}

function writeQueries(next: SavedAuditQuery[]) {
  cachedQueries = next;
  queriesHydrated = true;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(SAVED_QUERIES_KEY, JSON.stringify(next));
    } catch {
      /* ignore quota */
    }
  }
  queryListeners.forEach((l) => l());
}

function subscribeQueries(cb: () => void) {
  queryListeners.add(cb);
  return () => {
    queryListeners.delete(cb);
  };
}

/* ------------------------------------------------------------------ */
/* Helpers                                                            */
/* ------------------------------------------------------------------ */

const severityTone = (sev: string): "danger" | "warning" | "info" =>
  sev === "critical" ? "danger" : sev === "warning" ? "warning" : "info";

const severityIcon = (sev: string) =>
  sev === "critical" ? ShieldAlert : sev === "warning" ? ShieldQuestion : Activity;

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
      return Rocket;
  }
};

const goLiveActionClass = (action: string) =>
  action === "go_live.completed"
    ? "text-amber-700 dark:text-amber-400"
    : "text-teal-700 dark:text-teal-400";

const makeTenantName = (roster: { id: string; name: string }[]) => {
  return (tid?: string): string | null => {
    if (!tid) return null;
    if (tid === "platform") return "Platform";
    return roster.find((t) => t.id === tid)?.name ?? null;
  };
};

const entityLabel = (target?: string): string => {
  if (!target) return "Console";
  if (target.startsWith("INC")) return "Incident";
  if (target.startsWith("tenant-")) return "Tenant";
  if (target.includes(".")) {
    const [head, tail] = target.split(".");
    if (head === "control") return "Emergency control";
    if (head === "tenant") return `Tenant status: ${tail}`;
    if (head === "provisioning") return "Provisioning saga";
    return head;
  }
  return "Platform setting";
};

function resolveTenantFromTarget(
  target: string | undefined,
  tenants: TenantContext[],
): string | undefined {
  if (!target) return undefined;
  const matchById = tenants.find((t) => t.id !== "platform" && target.includes(t.id));
  if (matchById) return matchById.id;
  const matchByName = tenants.find(
    (t) => t.id !== "platform" && target.toLowerCase() === t.name.toLowerCase(),
  );
  return matchByName?.id;
}

const consoleEntry = (r: AuditRecord, tenants: TenantContext[]): AuditEntry => ({
  id: r.id,
  timestamp: new Date(r.at).toISOString(),
  actor: r.actor,
  action: r.action,
  entity: entityLabel(r.target),
  entityId: r.target,
  summary: r.detail ?? r.action,
  severity: r.severity,
  module: "console",
  tenantId: r.tenantId ?? resolveTenantFromTarget(r.target, tenants),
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

const buildSearchableText = (e: AuditEntry, resolveName: (tid?: string) => string | null) =>
  `${e.id} ${e.entityId ?? ""} ${e.module ?? ""} ${e.actor} ${e.action} ${e.entity} ${e.summary} ${
    resolveName(e.tenantId) ?? ""
  }`;

const INITIAL_TABLE_STATE: TableState = {
  search: "",
  sortKey: "timestamp",
  sortDir: "desc",
  page: 1,
  pageSize: 15,
};

/* ------------------------------------------------------------------ */
/* Page                                                               */
/* ------------------------------------------------------------------ */

export function PlatformAuditPage() {
  const { navigate, user } = usePlatform();
  const tenants = useTenants();
  const consoleStore = useConsoleStore();
  const savedQueries = useSyncExternalStore(subscribeQueries, hydrateQueries, () => EMPTY_QUERIES);

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canOpenTenantDetail = can("platform.tenants.read", user);
  const canOpenModelAudit = can(["*", "platform.audit.read", "platform.audit.*"], user);

  const [tenantFilter, setTenantFilter] = useState<string>("all");
  const [severityFilter, setSeverityFilter] = useState<"all" | "critical" | "warning" | "info">("all");
  const [moduleFilter, setModuleFilter] = useState<string>("all");
  const [actorFilter, setActorFilter] = useState<string>("all");
  const [fromDate, setFromDate] = useState<string>("");
  const [toDate, setToDate] = useState<string>("");
  const [last24hOnly, setLast24hOnly] = useState(false);
  const [tableState, setTableState] = useState<TableState>(INITIAL_TABLE_STATE);
  const [queryName, setQueryName] = useState("");
  const [selectedEvent, setSelectedEvent] = useState<AuditEntry | null>(null);

  // Capture once per mount so render stays pure (no Date.now() in render body)
  const [last24hCutoff] = useState<number>(() => Date.now() - 24 * 60 * 60 * 1000);

  const tenantName = useMemo(() => makeTenantName(tenants), [tenants]);

  const {
    data: seeded,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => getPlatformAudit(), { delayMs: 450 }), []);

  // Deduplicate merged live + seeded streams by `id` (live console record wins)
  const allEvents = useMemo<AuditEntry[]>(() => {
    const live = consoleStore.audit.map((r) => consoleEntry(r, tenants));
    const seedEntries = (seeded ?? []).map((e) => ({
      ...e,
      tenantId: e.tenantId ?? resolveTenantFromTarget(e.entityId, tenants),
    }));
    const seen = new Set<string>();
    const merged: AuditEntry[] = [];
    for (const item of [...live, ...seedEntries]) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      merged.push(item);
    }
    return merged.sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
    );
  }, [consoleStore.audit, seeded, tenants]);

  const availableModules = useMemo(() => {
    const set = new Set<string>();
    for (const e of allEvents) if (e.module) set.add(e.module);
    return [...set].sort();
  }, [allEvents]);

  const availableActors = useMemo(() => {
    const set = new Set<string>();
    for (const e of allEvents) if (e.actor) set.add(e.actor);
    return [...set].sort();
  }, [allEvents]);

  const filtered = useMemo(() => {
    const fromMs = fromDate ? new Date(`${fromDate}T00:00:00Z`).getTime() : null;
    const toMs = toDate ? new Date(`${toDate}T23:59:59.999Z`).getTime() : null;
    return allEvents.filter((e) => {
      if (tenantFilter === "platform") {
        if (e.tenantId !== "platform" && e.tenantId !== undefined) return false;
      } else if (tenantFilter !== "all" && e.tenantId !== tenantFilter) {
        return false;
      }
      if (severityFilter !== "all" && e.severity !== severityFilter) return false;
      if (moduleFilter !== "all" && (e.module ?? "") !== moduleFilter) return false;
      if (actorFilter !== "all" && e.actor !== actorFilter) return false;
      const ts = new Date(e.timestamp).getTime();
      if (last24hOnly && ts < last24hCutoff) return false;
      if (fromMs !== null && !Number.isNaN(fromMs) && ts < fromMs) return false;
      if (toMs !== null && !Number.isNaN(toMs) && ts > toMs) return false;
      return true;
    });
  }, [allEvents, tenantFilter, severityFilter, moduleFilter, actorFilter, fromDate, toDate, last24hOnly, last24hCutoff]);

  // Visible rows matching DataTable's controlled search & sort — used by CSV export
  const visibleRows = useMemo(() => {
    const q = tableState.search.trim().toLowerCase();
    const matched = q
      ? filtered.filter((e) => buildSearchableText(e, tenantName).toLowerCase().includes(q))
      : filtered;
    if (!tableState.sortKey) return matched;
    const dir = tableState.sortDir === "asc" ? 1 : -1;
    return [...matched].sort((a, b) => {
      const av =
        tableState.sortKey === "timestamp"
          ? a.timestamp
          : tableState.sortKey === "actor"
            ? a.actor
            : tableState.sortKey === "action"
              ? a.action
              : tableState.sortKey === "entity"
                ? a.entity
                : tableState.sortKey === "tenantId"
                  ? (a.tenantId ?? "")
                  : tableState.sortKey === "severity"
                    ? a.severity
                    : tableState.sortKey === "module"
                      ? (a.module ?? "")
                      : a.summary;
      const bv =
        tableState.sortKey === "timestamp"
          ? b.timestamp
          : tableState.sortKey === "actor"
            ? b.actor
            : tableState.sortKey === "action"
              ? b.action
              : tableState.sortKey === "entity"
                ? b.entity
                : tableState.sortKey === "tenantId"
                  ? (b.tenantId ?? "")
                  : tableState.sortKey === "severity"
                    ? b.severity
                    : tableState.sortKey === "module"
                      ? (b.module ?? "")
                      : b.summary;
      if (av < bv) return -1 * dir;
      if (av > bv) return 1 * dir;
      return 0;
    });
  }, [filtered, tableState.search, tableState.sortKey, tableState.sortDir, tenantName]);

  const totalEvents = allEvents.length;
  const criticalCount = allEvents.filter((e) => e.severity === "critical").length;
  const warningCount = allEvents.filter((e) => e.severity === "warning").length;
  const last24h = allEvents.filter((e) => new Date(e.timestamp).getTime() >= last24hCutoff).length;

  const resetFilters = () => {
    setTenantFilter("all");
    setSeverityFilter("all");
    setModuleFilter("all");
    setActorFilter("all");
    setFromDate("");
    setToDate("");
    setLast24hOnly(false);
    setTableState(INITIAL_TABLE_STATE);
  };

  const applyPreset = (preset: "critical24" | "golive" | "emergency" | "billing") => {
    resetFilters();
    if (preset === "critical24") {
      setSeverityFilter("critical");
      setLast24hOnly(true);
    } else if (preset === "golive") {
      setTableState({ ...INITIAL_TABLE_STATE, search: "go_live." });
    } else if (preset === "emergency") {
      setTableState({ ...INITIAL_TABLE_STATE, search: "control" });
    } else if (preset === "billing") {
      setTableState({ ...INITIAL_TABLE_STATE, search: "export" });
    }
  };

  const handleSaveQuery = () => {
    const clean = queryName.trim();
    if (!clean) {
      toast({
        title: "Query name required",
        description: "Enter a short name before saving this forensic filter.",
        variant: "destructive",
      });
      return;
    }
    const next: SavedAuditQuery = {
      id: `q-${Date.now().toString(36)}`,
      name: clean,
      tenantFilter,
      severityFilter,
      moduleFilter,
      actorFilter,
      fromDate,
      toDate,
      last24hOnly,
      search: tableState.search,
    };
    writeQueries([next, ...savedQueries].slice(0, 12));
    setQueryName("");
    toast({ title: "Saved query stored", description: `“${clean}” is ready for 1-click recall.` });
  };

  const loadSavedQuery = (q: SavedAuditQuery) => {
    setTenantFilter(q.tenantFilter);
    setSeverityFilter(q.severityFilter);
    setModuleFilter(q.moduleFilter);
    setActorFilter(q.actorFilter);
    setFromDate(q.fromDate);
    setToDate(q.toDate);
    setLast24hOnly(q.last24hOnly);
    setTableState({ ...INITIAL_TABLE_STATE, search: q.search });
  };

  const deleteSavedQuery = (id: string) => {
    writeQueries(savedQueries.filter((q) => q.id !== id));
  };

  const handleExport = () => {
    exportToCsv<AuditEntry>(
      visibleRows,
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
          value: (e) => tenantName(e.tenantId) ?? "Platform",
        },
        { key: "severity", header: "Severity", value: (e) => e.severity },
        { key: "module", header: "Module", value: (e) => e.module ?? "" },
        { key: "summary", header: "Summary", value: (e) => e.summary },
      ],
      `platform-audit-${Date.now()}.csv`,
    );
    if (visibleRows.length > 0) {
      recordAudit({
        actor: user.name,
        action: "platform_audit.export",
        target: tenantFilter === "all" ? "platform-audit" : tenantFilter,
        tenantId: tenantFilter === "all" ? "platform" : tenantFilter,
        severity: "info",
        detail: `Exported ${visibleRows.length} audit row(s) matching current forensic filters (search: "${tableState.search || "none"}").`,
      });
    }
  };

  const copyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast({ title: `${label} copied`, description: "Value placed on clipboard." });
    } catch {
      toast({ title: "Copy failed", description: "Clipboard permission unavailable.", variant: "destructive" });
    }
  };

  const exportSingleJson = (entry: AuditEntry) => {
    const blob = new Blob([JSON.stringify(entry, null, 2)], { type: "application/json;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `audit-event-${entry.id}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    recordAudit({
      actor: user.name,
      action: "platform_audit.export",
      target: entry.id,
      tenantId: entry.tenantId ?? "platform",
      severity: "info",
      detail: `Exported single forensic JSON payload for audit event ${entry.id}.`,
    });
    toast({ title: "JSON exported", description: `Downloaded audit-event-${entry.id}.json.` });
  };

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
      width: "170px",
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
        if (e.action.startsWith("go_live.")) {
          const Icon = goLiveActionIcon(e.action);
          return (
            <span className={`inline-flex items-center gap-1.5 text-sm ${goLiveActionClass(e.action)}`}>
              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span className="font-mono">{e.action}</span>
            </span>
          );
        }
        return <span className="font-mono text-xs text-foreground">{e.action}</span>;
      },
      sortValue: (e) => e.action,
    },
    {
      key: "entity",
      header: "Entity",
      cell: (e) => (
        <div className="flex flex-col">
          <span className="text-xs font-medium text-foreground">{e.entity}</span>
          {e.entityId ? (
            <span className="font-mono text-[10px] text-muted-foreground">{e.entityId}</span>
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
        if (!name) return <span className="text-xs text-muted-foreground">—</span>;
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
      sortValue: (e) => e.tenantId ?? "",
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
      sortValue: (e) => e.module ?? "",
    },
    {
      key: "summary",
      header: "Summary",
      cell: (e) => (
        <span className="line-clamp-2 max-w-[160px] text-xs text-muted-foreground">{e.summary}</span>
      ),
      sortValue: (e) => e.summary,
    },
    {
      key: "actions",
      header: <span className="block text-end">Actions</span>,
      sortValue: (e) => e.id,
      cell: (e) => (
        <div className="flex items-center justify-end gap-1" onClick={(ev) => ev.stopPropagation()}>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 gap-1 px-2 text-xs"
            onClick={() => setSelectedEvent(e)}
          >
            <Eye className="h-3 w-3" />
            Inspect
          </Button>
        </div>
      ),
    },
  ];

  const hasActiveFilters =
    tenantFilter !== "all" ||
    severityFilter !== "all" ||
    moduleFilter !== "all" ||
    actorFilter !== "all" ||
    Boolean(fromDate) ||
    Boolean(toDate) ||
    last24hOnly ||
    Boolean(tableState.search);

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
                  criticalCount > 0
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    criticalCount > 0
                      ? "bg-rose-600 dark:bg-rose-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {criticalCount > 0
                  ? `${criticalCount} critical event${criticalCount === 1 ? "" : "s"} recorded`
                  : "Immutable ledger synchronized"}
              </span>
              <Badge variant="outline" className="gap-1 text-[10px]">
                <Lock className="h-3 w-3" /> {isReadOnly ? "Read-only" : "Read-only surface"}
              </Badge>
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Platform Audit Log
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Forensic cross-tenant trail of every operator, provisioning saga, billing export, and emergency control action.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              variant="ghost"
              className="h-8 text-xs whitespace-nowrap"
              onClick={() => navigate("audit-log")}
            >
              Event log
            </Button>
            {canOpenModelAudit ? (
              <Button
                size="sm"
                variant="ghost"
                className="h-8 text-xs whitespace-nowrap"
                onClick={() => navigate("model-audit-log")}
              >
                Model audit
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={handleExport}
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("ai-copilot")}
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
          </div>
        </header>

        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={seeded !== undefined}
          loadingLabel="Loading audit trail…"
        >
          {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
          <section
            aria-label="Audit trail summary"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <button
              type="button"
              onClick={() => {
                setSeverityFilter("all");
                setLast24hOnly(false);
              }}
              className={cn(
                "flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:bg-muted/30",
                severityFilter === "all" && !last24hOnly && "ring-2 ring-primary/50",
              )}
            >
              <div className="flex w-full items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Total Events</span>
                <Activity className="h-4 w-4 shrink-0 text-primary" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {totalEvents}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">Deduplicated live + archive</p>
            </button>

            <button
              type="button"
              onClick={() => setSeverityFilter((prev) => (prev === "critical" ? "all" : "critical"))}
              className={cn(
                "flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:bg-muted/30",
                severityFilter === "critical" && "ring-2 ring-rose-500/60",
              )}
            >
              <div className="flex w-full items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Critical</span>
                <ShieldAlert className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {criticalCount}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">Click to filter critical only</p>
            </button>

            <button
              type="button"
              onClick={() => setSeverityFilter((prev) => (prev === "warning" ? "all" : "warning"))}
              className={cn(
                "flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:bg-muted/30",
                severityFilter === "warning" && "ring-2 ring-amber-500/60",
              )}
            >
              <div className="flex w-full items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Warnings</span>
                <ShieldQuestion className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {warningCount}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">Click to filter warnings only</p>
            </button>

            <button
              type="button"
              onClick={() => setLast24hOnly((prev) => !prev)}
              className={cn(
                "flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:bg-muted/30",
                last24hOnly && "ring-2 ring-primary/60",
              )}
            >
              <div className="flex w-full items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Last 24h</span>
                <Clock className="h-4 w-4 shrink-0 text-primary" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {last24h}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {last24hOnly ? "Active: showing last 24h" : "Click to toggle 24h window"}
              </p>
            </button>
          </section>

          {/* Forensic presets & saved queries */}
          <div className="space-y-2.5 rounded-xl border border-border/80 bg-card p-3.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="me-1 text-[11px] font-medium text-muted-foreground">Quick forensic presets:</span>
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => applyPreset("critical24")}>
                Critical 24h
              </Button>
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => applyPreset("golive")}>
                Go-Live Runs
              </Button>
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => applyPreset("emergency")}>
                Emergency Controls
              </Button>
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => applyPreset("billing")}>
                Billing &amp; Exports
              </Button>
              {hasActiveFilters ? (
                <Button size="sm" variant="ghost" className="h-7 gap-1 text-xs" onClick={resetFilters}>
                  <RotateCcw className="h-3 w-3" /> Reset all
                </Button>
              ) : null}
              <span className="ms-auto text-xs text-muted-foreground tabular-nums">
                Showing {visibleRows.length} of {allEvents.length} events
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
              <div className="space-y-1">
                <Label htmlFor="audit-tenant" className="text-[10px] text-muted-foreground">Tenant Scope</Label>
                <Select value={tenantFilter} onValueChange={setTenantFilter}>
                  <SelectTrigger id="audit-tenant" className="h-8 text-xs">
                    <SelectValue placeholder="All firms" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All firms &amp; platform</SelectItem>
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
              </div>
              <div className="space-y-1">
                <Label htmlFor="audit-module" className="text-[10px] text-muted-foreground">Module</Label>
                <Select value={moduleFilter} onValueChange={setModuleFilter}>
                  <SelectTrigger id="audit-module" className="h-8 text-xs">
                    <SelectValue placeholder="All modules" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All modules</SelectItem>
                    {availableModules.map((m) => (
                      <SelectItem key={m} value={m}>
                        {m}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="audit-actor" className="text-[10px] text-muted-foreground">Actor</Label>
                <Select value={actorFilter} onValueChange={setActorFilter}>
                  <SelectTrigger id="audit-actor" className="h-8 text-xs">
                    <SelectValue placeholder="All actors" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All actors</SelectItem>
                    {availableActors.map((actor) => (
                      <SelectItem key={actor} value={actor}>
                        {actor}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="audit-from" className="text-[10px] text-muted-foreground">From Date</Label>
                <Input
                  id="audit-from"
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="h-8 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="audit-to" className="text-[10px] text-muted-foreground">To Date</Label>
                <Input
                  id="audit-to"
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="h-8 font-mono text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t pt-2.5">
              <div className="inline-flex items-center rounded-md border bg-muted/30 p-0.5">
                {(["all", "critical", "warning", "info"] as const).map((sev) => (
                  <button
                    key={sev}
                    type="button"
                    onClick={() => setSeverityFilter(sev)}
                    className={cn(
                      "rounded px-2.5 py-1 text-[11px] font-medium capitalize transition-colors",
                      severityFilter === sev
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {sev === "all" ? "All severities" : sev}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5 ms-auto">
                <Input
                  value={queryName}
                  onChange={(e) => setQueryName(e.target.value)}
                  placeholder="Save current query as…"
                  className="h-7 w-44 text-xs"
                />
                <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" onClick={handleSaveQuery}>
                  <Bookmark className="h-3 w-3" /> Save
                </Button>
              </div>
            </div>

            {savedQueries.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] text-muted-foreground">Saved queries:</span>
                {savedQueries.map((q) => (
                  <div
                    key={q.id}
                    className="inline-flex items-center rounded-full border bg-muted/40 ps-2.5 pe-1 py-0.5 text-[11px]"
                  >
                    <button
                      type="button"
                      className="font-medium text-foreground hover:underline"
                      onClick={() => loadSavedQuery(q)}
                    >
                      {q.name}
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete saved query ${q.name}`}
                      onClick={() => deleteSavedQuery(q.id)}
                      className="ms-1.5 rounded-full p-0.5 text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="h-2.5 w-2.5" />
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          <DataTable
            columns={columns}
            data={filtered}
            rowKey={(e) => e.id}
            onRowClick={(e) => setSelectedEvent(e)}
            pageSize={15}
            state={tableState}
            onStateChange={(next) => setTableState(next)}
            searchableText={(e) => buildSearchableText(e, tenantName)}
            searchPlaceholder="Search ID, actor, action, entity, module, summary, or firm…"
            emptyTitle="No audit events"
            emptyDescription="No events match the current scope, date range, severity, or search query."
          />
        </PageAsyncBoundary>

        {/* Forensic Event Inspector Sheet */}
        <Sheet open={selectedEvent !== null} onOpenChange={(o) => { if (!o) setSelectedEvent(null); }}>
          <SheetContent size="lg">
            {selectedEvent ? (
              <>
                <SheetHeader>
                  <div className="flex flex-wrap items-center gap-2">
                    <SheetTitle className="font-mono text-base break-all">{selectedEvent.action}</SheetTitle>
                    <DrawerCopyButton
                      value={selectedEvent.id}
                      label="Copy ID"
                      toastTitle="Event ID copied"
                      variant="ghost"
                      className="h-6 px-1.5 text-[10px]"
                    />
                  </div>
                  <SheetDescription>
                    {formatTimestamp(selectedEvent.timestamp)} · ID {selectedEvent.id}
                  </SheetDescription>
                </SheetHeader>
                <SheetBody className="space-y-4 text-sm">
                  <div className="space-y-2 rounded-lg border p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">Event ID</span>
                      <span className="font-mono">{selectedEvent.id}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">Actor</span>
                      <span className="font-medium">{selectedEvent.actor}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">Severity</span>
                      <StatusBadge tone={severityTone(selectedEvent.severity)}>
                        <span className="capitalize">{selectedEvent.severity}</span>
                      </StatusBadge>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">Entity</span>
                      <span className="font-mono text-end">
                        {selectedEvent.entity}
                        {selectedEvent.entityId ? ` (${selectedEvent.entityId})` : ""}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">Tenant Scope</span>
                      <span>{tenantName(selectedEvent.tenantId) ?? "Platform"}</span>
                    </div>
                    {selectedEvent.module ? (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-muted-foreground">Module</span>
                        <Badge variant="secondary" className="text-[10px]">{selectedEvent.module}</Badge>
                      </div>
                    ) : null}
                  </div>

                  <div className="rounded-lg border p-3">
                    <p className="mb-1 text-xs font-medium text-foreground">Summary</p>
                    <p className="text-xs text-muted-foreground">{selectedEvent.summary}</p>
                  </div>

                  <div className="rounded-lg border bg-muted/40 p-3">
                    <div className="mb-2 flex items-center justify-between">
                      <p className="text-xs font-medium text-foreground">Raw JSON Payload</p>
                      <div className="flex items-center gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-6 gap-1 px-2 text-[11px]"
                          onClick={() => copyText(selectedEvent.id, "Event ID")}
                        >
                          <Copy className="h-3 w-3" /> Copy ID
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-6 gap-1 px-2 text-[11px]"
                          onClick={() => copyText(JSON.stringify(selectedEvent, null, 2), "JSON payload")}
                        >
                          <Copy className="h-3 w-3" /> Copy JSON
                        </Button>
                      </div>
                    </div>
                    <pre className="max-h-60 overflow-auto rounded bg-background/80 p-2.5 font-mono text-[11px] leading-relaxed text-foreground">
                      {JSON.stringify(selectedEvent, null, 2)}
                    </pre>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const actor = selectedEvent.actor;
                        setSelectedEvent(null);
                        setActorFilter(actor);
                      }}
                    >
                      Filter by Actor
                    </Button>
                    {selectedEvent.tenantId && selectedEvent.tenantId !== "platform" ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          const tid = selectedEvent.tenantId!;
                          setSelectedEvent(null);
                          setTenantFilter(tid);
                        }}
                      >
                        Filter by Tenant
                      </Button>
                    ) : null}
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
                      variant="ghost"
                      onClick={() => {
                        setSelectedEvent(null);
                        navigate("audit-log");
                      }}
                    >
                      Open Raw Event Log
                    </Button>
                  </div>
                </SheetBody>
                <SheetFooter className="flex-wrap sm:justify-between">
                  <Button variant="outline" size="sm" onClick={() => setSelectedEvent(null)}>
                    Close
                  </Button>
                  <div className="flex flex-wrap items-center gap-2">
                    <DrawerCopyButton
                      value={JSON.stringify(selectedEvent, null, 2)}
                      label="Copy JSON"
                      toastTitle="JSON payload copied"
                      className="h-8 text-xs"
                    />
                    <Button
                      size="sm"
                      onClick={() => exportSingleJson(selectedEvent)}
                    >
                      <FileJson className="me-1.5 h-3.5 w-3.5" /> Export JSON
                    </Button>
                  </div>
                </SheetFooter>
              </>
            ) : null}
          </SheetContent>
        </Sheet>
      </PageContent>
    </Page>
  );
}
