"use client";

/**
 * Support Assist (docs/21 CON-27).
 *
 * Strictly read-only cross-tenant ticket mirror for platform support and
 * incident triage. All read controls carry `data-readonly-allow` so
 * ReadOnlyGuard permits filtering, sorting, copying handoff summaries,
 * exporting CSV, and drilling into tenant views during View-As sessions.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary, EmptyState } from "@/components/platform/guards";
import { usePlatform } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import { supportTickets, type SupportTicket } from "@/lib/platform/mock-data";
import { Page, PageContent } from "@/components/platform/page";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { recordAudit } from "@/lib/platform/console-store";
import { impersonationDenyReason } from "@/lib/platform/impersonation-policy";
import { can } from "@/lib/platform/permission-engine";
import { exportToCsv } from "@/lib/platform/export-utils";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { useEscapeKey } from "@/hooks/use-escape-key";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpDown,
  Clock,
  Copy,
  Download,
  Eye,
  Inbox,
  Lock,
  MessageSquare,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  User,
  UserX,
  X,
} from "lucide-react";

function parseParams(params: Record<string, string>): {
  tenant?: string;
  q?: string;
  status?: string;
  priority?: string;
  category?: string;
  unassigned?: boolean;
  sort?: string;
  ticket?: string;
} {
  return {
    tenant: params.tenant || undefined,
    q: params.q,
    status: params.status,
    priority: params.priority,
    category: params.category,
    unassigned: params.unassigned === "1",
    sort: params.sort,
    ticket: params.ticket,
  };
}

const statusTone = (s: SupportTicket["status"]) =>
  s === "open"
    ? "default"
    : s === "in-progress"
      ? "secondary"
      : "outline";

const STATUS_LABELS: Record<string, string> = {
  open: "Open",
  "in-progress": "In Progress",
  waiting: "Waiting",
  resolved: "Resolved",
  closed: "Closed",
};

const statusLabel = (s: string) => STATUS_LABELS[s] ?? s;

const priorityTone = (p: SupportTicket["priority"]) =>
  p === "urgent" ? "destructive" : p === "high" ? "default" : "secondary";

const formatDate = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString();
};

const isOlderThan24h = (iso: string, refNow: number | null) => {
  if (refNow === null) return false;
  const ts = Date.parse(iso);
  return !Number.isNaN(ts) && refNow - ts > 24 * 60 * 60 * 1000;
};

export function SupportAssistPage() {
  const {
    data: hydrated,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => true, { delayMs: 400 }), []);
  const { navigate, router, user } = usePlatform();
  const tenants = useTenants();

  const [tenantId, setTenantId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<SupportTicket | null>(null);
  const [statusFilter, setStatusFilter] = useState<string | undefined>(undefined);
  const [priorityFilter, setPriorityFilter] = useState<string | undefined>(undefined);
  const [categoryFilter, setCategoryFilter] = useState<string | undefined>(undefined);
  const [unassignedOnly, setUnassignedOnly] = useState(false);
  const [sortDirection, setSortDirection] = useState<"newest" | "priority">("newest");
  // Hydration-safe timestamp: null during SSR, populated on client mount.
  const [asOf, setAsOf] = useState<number | null>(null);

  useEffect(() => {
    setAsOf(Date.now());
  }, []);

  useEscapeKey(selected !== null, () => setSelected(null));

  const bootedFromUrl = useRef(false);
  useEffect(() => {
    if (bootedFromUrl.current) return;
    bootedFromUrl.current = true;
    const p = parseParams(router.params);
    if (p.tenant) setTenantId(p.tenant);
    if (p.q) setQuery(p.q);
    if (p.status) setStatusFilter(p.status);
    if (p.priority) setPriorityFilter(p.priority);
    if (p.category) setCategoryFilter(p.category);
    if (p.unassigned) setUnassignedOnly(true);
    if (p.sort === "priority") setSortDirection("priority");
    if (p.ticket) {
      const t = supportTickets.find((x) => x.id === p.ticket);
      if (t && (!p.tenant || t.tenantId === p.tenant)) setSelected(t);
    }
  }, []);

  useEffect(() => {
    const params: Record<string, string> = {};
    if (tenantId) params.tenant = tenantId;
    if (selected?.id) params.ticket = selected.id;
    if (query) params.q = query;
    if (statusFilter) params.status = statusFilter;
    if (priorityFilter) params.priority = priorityFilter;
    if (categoryFilter) params.category = categoryFilter;
    if (unassignedOnly) params.unassigned = "1";
    if (sortDirection !== "newest") params.sort = sortDirection;
    navigate("support-assist", params, { replace: true });
  }, [
    tenantId,
    selected?.id,
    query,
    statusFilter,
    priorityFilter,
    categoryFilter,
    unassignedOnly,
    sortDirection,
    navigate,
  ]);

  const isAggregate = tenantId === null;
  const tenant = tenantId ? (tenants.find((t) => t.id === tenantId) ?? null) : null;
  const unknownTenant = tenantId !== null && tenant === null;

  const tickets = useMemo(
    () => (isAggregate ? supportTickets : supportTickets.filter((s) => s.tenantId === tenantId)),
    [tenantId, isAggregate],
  );

  const categories = useMemo(
    () => Array.from(new Set(supportTickets.map((t) => t.category))).sort(),
    [],
  );

  const tenantsWithTickets = useMemo(
    () => tenants.filter((t) => supportTickets.some((s) => s.tenantId === t.id)),
    [tenants],
  );
  const tenantNameById = useMemo(
    () => new Map(tenants.map((t) => [t.id, t.name])),
    [tenants],
  );

  const statuses = ["open", "in-progress", "waiting", "resolved", "closed"] as const;
  const priorities = ["urgent", "high", "medium", "low"] as const;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let result = tickets.filter((t) => {
      if (q) {
        const tenantName = tenantNameById.get(t.tenantId) ?? "";
        const haystack =
          `${t.subject} ${t.traderName} ${t.id} ${t.category} ${t.assignee ?? ""} ${tenantName}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      if (statusFilter && t.status !== statusFilter) return false;
      if (priorityFilter && t.priority !== priorityFilter) return false;
      if (categoryFilter && t.category !== categoryFilter) return false;
      if (unassignedOnly && t.assignee) return false;
      return true;
    });
    if (sortDirection === "priority") {
      const pRank: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };
      result = [...result].sort(
        (a, b) =>
          (pRank[a.priority] ?? 99) - (pRank[b.priority] ?? 99) ||
          Date.parse(b.createdAt) - Date.parse(a.createdAt),
      );
    } else {
      result = [...result].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    }
    return result;
  }, [tickets, query, statusFilter, priorityFilter, categoryFilter, unassignedOnly, sortDirection, tenantNameById]);

  const openCount = tickets.filter((t) => t.status === "open").length;
  const inProgress = tickets.filter((t) => t.status === "in-progress").length;
  const urgentCount = tickets.filter((t) => t.priority === "urgent").length;

  const denyReason = tenant ? impersonationDenyReason(tenant) : null;
  const selectedTenant = selected ? tenants.find((t) => t.id === selected.tenantId) ?? null : null;
  const selectedTenantDenyReason = selectedTenant ? impersonationDenyReason(selectedTenant) : null;

  const scopeKey = tenant?.id ?? (isAggregate ? "all-tenants" : null);
  const auditedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!scopeKey || auditedFor.current === scopeKey) return;
    auditedFor.current = scopeKey;
    const count = tickets.length;
    recordAudit({
      actor: user.name,
      action: "console.support_assist_open",
      target: scopeKey,
      ...(tenant ? { tenantId: tenant.id } : {}),
      severity: "info",
      detail: tenant
        ? denyReason
          ? `Read-only support view opened for ${tenant.name} (${count} tickets; View-As restricted: ${denyReason})`
          : `Read-only support view opened for ${tenant.name} (${count} tickets)`
        : `Cross-tenant support view opened (all tenants, ${count} tickets)`,
    });
  }, [scopeKey, tenant, tickets.length, user.name, denyReason]);

  useEffect(() => {
    setSelected((prev) => (prev && tenantId && prev.tenantId !== tenantId ? null : prev));
  }, [tenantId]);

  const hasFilters = Boolean(query || statusFilter || priorityFilter || categoryFilter || unassignedOnly);
  const handleClearFilters = () => {
    setQuery("");
    setStatusFilter(undefined);
    setPriorityFilter(undefined);
    setCategoryFilter(undefined);
    setUnassignedOnly(false);
  };
  const handleRefresh = () => {
    setAsOf(Date.now());
    retry();
  };
  const toggleStatus = (s: string) =>
    setStatusFilter((cur) => (cur === s ? undefined : s));
  const togglePriority = (p: string) =>
    setPriorityFilter((cur) => (cur === p ? undefined : p));

  const handleExportCsv = () => {
    exportToCsv(
      filtered,
      [
        { key: "id", header: "Ticket ID", value: (t) => t.id },
        { key: "tenant", header: "Firm", value: (t) => tenantNameById.get(t.tenantId) ?? t.tenantId },
        { key: "subject", header: "Subject", value: (t) => t.subject },
        { key: "trader", header: "Trader", value: (t) => t.traderName },
        { key: "category", header: "Category", value: (t) => t.category },
        { key: "priority", header: "Priority", value: (t) => t.priority },
        { key: "status", header: "Status", value: (t) => t.status },
        { key: "assignee", header: "Assignee", value: (t) => t.assignee ?? "Unassigned" },
        { key: "messages", header: "Messages", value: (t) => t.messages },
        { key: "createdAt", header: "Opened", value: (t) => t.createdAt },
      ],
      `support-assist-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    if (filtered.length === 0) return;
    recordAudit({
      actor: user.name,
      action: "support_assist.csv_exported",
      target: scopeKey ?? "all-tenants",
      severity: "info",
      detail: `Exported ${filtered.length} read-only support ticket(s) to CSV.`,
    });
    toast({ title: "Tickets exported", description: `Downloaded ${filtered.length} support records.` });
  };

  const handleCopyHandoff = (ticket: SupportTicket) => {
    const firm = tenantNameById.get(ticket.tenantId) ?? ticket.tenantId;
    const summary = [
      `[${ticket.id}] ${ticket.subject}`,
      `Firm: ${firm} | Trader: ${ticket.traderName}`,
      `Status: ${statusLabel(ticket.status)} | Priority: ${ticket.priority.toUpperCase()} | Category: ${ticket.category}`,
      `Assignee: ${ticket.assignee ?? "Unassigned"} | Messages: ${ticket.messages}`,
      `Opened: ${formatDate(ticket.createdAt)}`,
    ].join("\n");
    void navigator.clipboard?.writeText(summary);
    toast({ title: "Handoff summary copied", description: `${ticket.id} ready to paste into triage.` });
  };

  const canOpenTenantDetail = can("platform.tenants.read", user);
  const canOpenIncidentCenter = can("platform.incidents.read", user);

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
                  urgentCount > 0
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-900 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : openCount > 0
                      ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    urgentCount > 0
                      ? "bg-rose-600 dark:bg-rose-400"
                      : openCount > 0
                        ? "bg-amber-600 dark:bg-amber-400"
                        : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {urgentCount > 0
                  ? `${urgentCount} urgent · ${openCount} open`
                  : `${openCount} open ticket${openCount === 1 ? "" : "s"}`}
              </span>
              <Badge variant="outline" className="gap-1 text-[10px] text-muted-foreground">
                <Lock className="h-3 w-3" /> Read-only mirror
              </Badge>
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Support Assist
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Audited read-only cross-tenant ticket mirror for platform support and incident triage. Replies remain inside each firm&apos;s own desk.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              variant="outline"
              onClick={handleExportCsv}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              data-readonly-allow
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              data-readonly-allow
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={handleRefresh}
              disabled={loading}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              data-readonly-allow
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </Button>
          </div>
        </header>

        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading support context…"
        >
          {tenantsWithTickets.length === 0 ? (
            <EmptyState
              title="No support tickets on record"
              description="No firm has raised a ticket yet. Tickets appear here automatically as soon as a trader or firm operator opens one."
              icon={Inbox}
            />
          ) : (
            <>
              {/* Firm scope picker */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-muted-foreground">Firm scope:</span>
                <Button
                  size="sm"
                  variant={isAggregate ? "default" : "outline"}
                  onClick={() => setTenantId(null)}
                  className="h-7 text-xs"
                  data-readonly-allow
                >
                  All firms
                  <span className="ms-1 text-[11px] tabular-nums opacity-75">
                    {supportTickets.length}
                  </span>
                </Button>
                {tenantsWithTickets.map((t) => (
                  <Button
                    key={t.id}
                    size="sm"
                    variant={tenantId === t.id ? "default" : "outline"}
                    onClick={() => setTenantId(t.id)}
                    className="h-7 text-xs"
                    data-readonly-allow
                  >
                    {t.name}
                    <span className="ms-1 text-[11px] capitalize opacity-75">
                      · {t.status.replace("_", " ")}
                    </span>
                  </Button>
                ))}
              </div>

              {tenant && denyReason && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-50/70 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                  <span>
                    <span className="font-medium">View-As restricted for {tenant.name}:</span>{" "}
                    {denyReason}. Read-only ticket visibility stays available here so support can still assist.
                  </span>
                </div>
              )}

              {unknownTenant ? (
                <EmptyState
                  title="Unknown tenant"
                  description={`No tenant with id "${tenantId}" exists — the link may be stale or the tenant may have been deleted.`}
                  icon={Search}
                  action={
                    <Button size="sm" variant="outline" onClick={() => setTenantId(null)} data-readonly-allow>
                      Show all tenants
                    </Button>
                  }
                />
              ) : (
                <>
                  {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
                  <section
                    aria-label="Support ticket metrics"
                    className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
                  >
                    <button
                      type="button"
                      onClick={() => toggleStatus("open")}
                      data-readonly-allow
                      className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/50"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-medium text-muted-foreground">Open Tickets</span>
                        <Inbox
                          className={cn(
                            "h-4 w-4 shrink-0",
                            openCount > 0 ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400",
                          )}
                        />
                      </div>
                      <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                        {openCount}
                      </p>
                      <p className="mt-1 text-[11px] text-muted-foreground">Click to toggle open filter</p>
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleStatus("in-progress")}
                      data-readonly-allow
                      className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/50"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-medium text-muted-foreground">In Progress</span>
                        <MessageSquare className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
                      </div>
                      <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                        {inProgress}
                      </p>
                      <p className="mt-1 text-[11px] text-muted-foreground">Actively handled by firm desks</p>
                    </button>

                    <button
                      type="button"
                      onClick={() => togglePriority("urgent")}
                      data-readonly-allow
                      className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/50"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-medium text-muted-foreground">Urgent Priority</span>
                        <AlertTriangle
                          className={cn(
                            "h-4 w-4 shrink-0",
                            urgentCount > 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400",
                          )}
                        />
                      </div>
                      <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                        {urgentCount}
                      </p>
                      <p className="mt-1 text-[11px] text-muted-foreground">Escalate outages to Incident Center</p>
                    </button>

                    <button
                      type="button"
                      onClick={handleClearFilters}
                      data-readonly-allow
                      className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/50"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-medium text-muted-foreground">Total in Scope</span>
                        <Clock className="h-4 w-4 shrink-0 text-muted-foreground" />
                      </div>
                      <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                        {tickets.length}
                      </p>
                      <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                        {asOf ? `Updated ${new Date(asOf).toLocaleTimeString()}` : "Live mirror"}
                      </p>
                    </button>
                  </section>

                  {/* ══ ZONE 3: Unified Filter Toolbar Card ══ */}
                  <Card className="border-border/80">
                    <CardContent className="flex flex-wrap items-center gap-2 p-3.5">
                      <div className="relative w-full sm:max-w-xs">
                        <Search className="pointer-events-none absolute start-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                        <Input
                          value={query}
                          onChange={(e) => setQuery(e.target.value)}
                          placeholder={
                            isAggregate
                              ? "Search subject, trader, firm, or ID…"
                              : `Search ${tenant?.name ?? "firm"} tickets…`
                          }
                          aria-label="Search support tickets"
                          className="h-8 ps-8 pe-8 text-xs"
                          data-readonly-allow
                        />
                        {query ? (
                          <button
                            type="button"
                            aria-label="Clear ticket search"
                            onClick={() => setQuery("")}
                            data-readonly-allow
                            className="absolute end-2 top-2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </div>

                      <Select
                        value={statusFilter ?? "all"}
                        onValueChange={(val) => setStatusFilter(val === "all" ? undefined : val)}
                      >
                        <SelectTrigger className="h-8 w-[135px] text-xs" data-readonly-allow>
                          <SelectValue placeholder="All statuses" />
                        </SelectTrigger>
                        <SelectContent data-readonly-allow>
                          <SelectItem value="all">All statuses</SelectItem>
                          {statuses.map((s) => (
                            <SelectItem key={s} value={s}>
                              {statusLabel(s)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>

                      <Select
                        value={priorityFilter ?? "all"}
                        onValueChange={(val) => setPriorityFilter(val === "all" ? undefined : val)}
                      >
                        <SelectTrigger className="h-8 w-[135px] text-xs" data-readonly-allow>
                          <SelectValue placeholder="All priorities" />
                        </SelectTrigger>
                        <SelectContent data-readonly-allow>
                          <SelectItem value="all">All priorities</SelectItem>
                          {priorities.map((p) => (
                            <SelectItem key={p} value={p} className="capitalize">
                              {p.charAt(0).toUpperCase() + p.slice(1)} priority
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>

                      <Select
                        value={categoryFilter ?? "all"}
                        onValueChange={(val) => setCategoryFilter(val === "all" ? undefined : val)}
                      >
                        <SelectTrigger className="h-8 w-[140px] text-xs" data-readonly-allow>
                          <SelectValue placeholder="All categories" />
                        </SelectTrigger>
                        <SelectContent data-readonly-allow>
                          <SelectItem value="all">All categories</SelectItem>
                          {categories.map((c) => (
                            <SelectItem key={c} value={c} className="capitalize">
                              {c}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>

                      <Button
                        size="sm"
                        variant={unassignedOnly ? "default" : "outline"}
                        className="h-8 gap-1 text-xs"
                        onClick={() => setUnassignedOnly((v) => !v)}
                        data-readonly-allow
                      >
                        <UserX className="h-3.5 w-3.5" aria-hidden />
                        Unassigned
                      </Button>

                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 gap-1 text-xs"
                        onClick={() =>
                          setSortDirection((d) => (d === "newest" ? "priority" : "newest"))
                        }
                        data-readonly-allow
                      >
                        <ArrowUpDown className="h-3.5 w-3.5" aria-hidden />
                        {sortDirection === "newest" ? "Newest first" : "Priority first"}
                      </Button>

                      {hasFilters && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="ms-auto h-8 text-xs text-muted-foreground hover:text-foreground"
                          onClick={handleClearFilters}
                          data-readonly-allow
                        >
                          <X className="me-1 h-3.5 w-3.5" aria-hidden />
                          Reset
                        </Button>
                      )}
                    </CardContent>
                  </Card>

                  {/* ══ ZONE 4: Master-Detail Ticket List ══ */}
                  <div
                    className={cn(
                      "grid gap-4",
                      selected ? "lg:grid-cols-[minmax(0,1fr)_23rem]" : "",
                    )}
                  >
                    <div className="min-w-0">
                      {filtered.length === 0 ? (
                        <EmptyState
                          title="No tickets match"
                          description={
                            hasFilters
                              ? `Nothing in this scope matches the current filters${query ? ` for "${query}"` : ""}.`
                              : `${isAggregate ? "The platform" : tenant?.name ?? "This tenant"} has no tickets yet.`
                          }
                          icon={Search}
                          action={
                            hasFilters ? (
                              <Button size="sm" variant="outline" onClick={handleClearFilters} data-readonly-allow>
                                <X className="h-3.5 w-3.5" aria-hidden />
                                Clear filters
                              </Button>
                            ) : undefined
                          }
                        />
                      ) : (
                        <div className="grid gap-3">
                          {filtered.map((t) => {
                            const agingAlert =
                              (t.status === "open" || t.status === "waiting") &&
                              t.priority === "urgent" &&
                              isOlderThan24h(t.createdAt, asOf);
                            return (
                              <button
                                key={t.id}
                                type="button"
                                className={cn(
                                  "flex w-full flex-col gap-1.5 rounded-xl border bg-card px-4 py-3 text-start transition-colors hover:bg-muted/40",
                                  selected?.id === t.id && "border-primary ring-1 ring-primary/40",
                                  agingAlert && "border-rose-500/40",
                                )}
                                onClick={() => setSelected(t)}
                                data-readonly-allow
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <span className="truncate text-sm font-semibold text-foreground">
                                    {t.subject}
                                  </span>
                                  <div className="flex shrink-0 items-center gap-1.5">
                                    {agingAlert ? (
                                      <Badge variant="destructive" className="text-[11px]">
                                        &gt;24h SLA
                                      </Badge>
                                    ) : null}
                                    <Badge variant={statusTone(t.status)} className="text-[11px] capitalize">
                                      {statusLabel(t.status)}
                                    </Badge>
                                  </div>
                                </div>
                                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                                  <span className="inline-flex items-center gap-1">
                                    <User className="h-3 w-3" aria-hidden />
                                    {t.traderName}
                                  </span>
                                  {isAggregate && (
                                    <>
                                      <span aria-hidden>·</span>
                                      <span className="font-medium text-foreground/80">
                                        {tenantNameById.get(t.tenantId) ?? t.tenantId}
                                      </span>
                                    </>
                                  )}
                                  <span aria-hidden>·</span>
                                  <span className="capitalize">{t.category}</span>
                                  <span aria-hidden>·</span>
                                  <span>{t.messages} msgs</span>
                                  {t.assignee ? (
                                    <>
                                      <span aria-hidden>·</span>
                                      <span>{t.assignee}</span>
                                    </>
                                  ) : (
                                    <Badge variant="outline" className="border-amber-500/50 text-[10px] text-amber-800 dark:text-amber-300">
                                      Unassigned
                                    </Badge>
                                  )}
                                </div>
                                <div className="flex items-center gap-2">
                                  <Badge variant={priorityTone(t.priority)} className="text-[11px] capitalize">
                                    {t.priority}
                                  </Badge>
                                  <span className="font-mono text-[11px] text-muted-foreground">
                                    {t.id}
                                  </span>
                                  <span className="text-[11px] text-muted-foreground">
                                    · {formatDate(t.createdAt)}
                                  </span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {selected && (
                      <Card className="h-fit border-border/80 lg:sticky lg:top-4">
                        <CardContent className="space-y-3 pt-4">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-foreground">{selected.subject}</p>
                              <p className="font-mono text-[11px] text-muted-foreground">{selected.id}</p>
                            </div>
                            <Button
                              size="icon"
                              variant="ghost"
                              aria-label="Close ticket detail"
                              className="size-7 shrink-0"
                              onClick={() => setSelected(null)}
                              data-readonly-allow
                            >
                              <X className="h-4 w-4" aria-hidden />
                            </Button>
                          </div>

                          <div className="flex flex-wrap gap-1.5">
                            <Badge variant={statusTone(selected.status)} className="text-[11px]">
                              {statusLabel(selected.status)}
                            </Badge>
                            <Badge variant={priorityTone(selected.priority)} className="text-[11px] capitalize">
                              {selected.priority}
                            </Badge>
                            <Badge variant="outline" className="text-[11px] capitalize">
                              {selected.category}
                            </Badge>
                            {isAggregate && (
                              <Badge variant="outline" className="text-[11px]">
                                {tenantNameById.get(selected.tenantId) ?? selected.tenantId}
                              </Badge>
                            )}
                          </div>

                          <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                            <DetailField label="Trader" value={selected.traderName} />
                            <DetailField label="Assignee" value={selected.assignee ?? "Unassigned"} />
                            <DetailField label="Opened" value={formatDate(selected.createdAt)} />
                            <DetailField
                              label="Last reply"
                              value={selected.lastReplyAt ? formatDate(selected.lastReplyAt) : "—"}
                            />
                          </dl>

                          <div className="rounded-md border bg-muted/30 p-3">
                            <p className="text-xs font-medium text-foreground">
                              Thread preview · {selected.messages} message{selected.messages === 1 ? "" : "s"}
                            </p>
                            <div className="mt-2 space-y-2 text-xs">
                              <div>
                                <p className="font-medium">
                                  {selected.traderName}{" "}
                                  <span className="font-normal text-muted-foreground">
                                    · {formatDate(selected.createdAt)}
                                  </span>
                                </p>
                                <p className="text-muted-foreground">{selected.subject}</p>
                              </div>
                              {selected.lastReplyAt && (
                                <div>
                                  <p className="font-medium">
                                    {selected.assignee ?? "Support Team"}{" "}
                                    <span className="font-normal text-muted-foreground">
                                      · {formatDate(selected.lastReplyAt)}
                                    </span>
                                  </p>
                                  <p className="text-muted-foreground">
                                    Latest reply — {Math.max(0, selected.messages - 1)} follow-up
                                    message{selected.messages - 1 === 1 ? "" : "s"} in the thread.
                                  </p>
                                </div>
                              )}
                            </div>
                            <p className="mt-2 text-[11px] text-muted-foreground">
                              Full conversation history and replies live in the firm&apos;s own support desk.
                            </p>
                          </div>

                          <div className="space-y-2">
                            <Button
                              size="sm"
                              variant="outline"
                              className="w-full gap-1.5 text-xs"
                              onClick={() => handleCopyHandoff(selected)}
                              data-readonly-allow
                            >
                              <Copy className="h-3.5 w-3.5" aria-hidden />
                              Copy Handoff Summary
                            </Button>

                            {canOpenTenantDetail && !selectedTenantDenyReason ? (
                              <Button
                                size="sm"
                                variant="outline"
                                className="w-full gap-1.5 text-xs"
                                onClick={() => navigate("tenant-view-as", { tenant: selected.tenantId })}
                                data-readonly-allow
                              >
                                <Eye className="h-3.5 w-3.5" aria-hidden />
                                Open View-As
                              </Button>
                            ) : null}

                            {canOpenIncidentCenter ? (
                              <Button
                                size="sm"
                                variant="outline"
                                className="w-full gap-1.5 text-xs"
                                onClick={() => navigate("incident-center")}
                                data-readonly-allow
                              >
                                <ShieldAlert className="h-3.5 w-3.5" aria-hidden />
                                Escalate in Incident Center
                              </Button>
                            ) : null}

                            {canOpenTenantDetail ? (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="w-full text-xs"
                                onClick={() => navigate("tenant-detail", { id: selected.tenantId })}
                                data-readonly-allow
                              >
                                Open firm detail
                                <ArrowRight className="ms-1.5 h-3.5 w-3.5" aria-hidden />
                              </Button>
                            ) : null}
                          </div>
                        </CardContent>
                      </Card>
                    )}
                  </div>

                  <div className="flex items-center gap-2 rounded-lg border bg-muted/30 px-3.5 py-2.5 text-xs text-muted-foreground">
                    <Lock className="h-3.5 w-3.5 shrink-0 text-foreground" aria-hidden />
                    <span>
                      <span className="font-medium text-foreground">Audited read-only access:</span>{" "}
                      Every firm queue viewed here is logged to the Platform Audit Trail; ticket replies stay in each firm&apos;s support desk.
                    </span>
                  </div>
                </>
              )}
            </>
          )}
        </PageAsyncBoundary>
      </PageContent>
    </Page>
  );
}

function DetailField({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
      <dd className="truncate font-medium tabular-nums">{value}</dd>
    </div>
  );
}
