"use client";

/**
 * Tenant Sessions — Terra Operations Control Plane.
 *
 * Tenant-scoped active user sessions powered by `useTenants()` +
 * `useUserOverrides()` + `tenant-sessions-store.ts`, with `?tenant=` sync,
 * clickable Unusual Location KPI toggle, free-text search, 2FA-gated single
 * and bulk revocation, Session Detail Sheet, and CSV export.
 */

import { useEffect, useMemo, useState } from "react";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { Page, PageContent } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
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
import { TwoFactorDialog } from "@/components/platform/two-factor-dialog";
import { usePlatform, useUserOverrides } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { users as seededUsers } from "@/lib/platform/mock-data";
import {
  revokeSession,
  revokeStaleSessions,
  revokeTenantSessions,
  useTenantSessions,
  type TenantUserSession,
} from "@/lib/platform/tenant-sessions-store";
import { timeAgo } from "@/hooks/use-countdown";
import {
  Activity,
  AlertTriangle,
  Download,
  ExternalLink,
  Lock,
  LogOut,
  MapPin,
  Monitor,
  Search,
  Shield,
  Smartphone,
  Sparkles,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";

const STALE_IDLE_MS = 24 * 60 * 60 * 1000;
const ACTIVE_WINDOW_MS = 15 * 60 * 1000;

type ActivityKind = "active" | "idle" | "stale";

type PendingRevoke =
  | { kind: "single"; session: TenantUserSession }
  | { kind: "tenant"; tenantId: string; tenantLabel: string; count: number }
  | { kind: "stale"; tenantId?: string; count: number };

const activityOf = (s: TenantUserSession, now: number): ActivityKind => {
  const idle = now - s.lastSeenAt;
  if (idle >= STALE_IDLE_MS) return "stale";
  if (idle >= ACTIVE_WINDOW_MS) return "idle";
  return "active";
};

const ACTIVITY_META: Record<
  ActivityKind,
  { label: string; dot: string; badge: string }
> = {
  active: {
    label: "Active",
    dot: "bg-emerald-500",
    badge: "border-emerald-500/30 text-emerald-700 dark:text-emerald-400",
  },
  idle: {
    label: "Idle",
    dot: "bg-amber-400",
    badge: "border-amber-500/30 text-amber-700 dark:text-amber-400",
  },
  stale: {
    label: "Stale",
    dot: "bg-rose-500",
    badge: "border-rose-500/40 text-rose-700 dark:text-rose-400",
  },
};

const deviceIcon = (s: TenantUserSession) =>
  /iphone|ipad|android|pixel|ios/i.test(s.device + s.browser) ? Smartphone : Monitor;

export function TenantSessionsPage() {
  const {
    data: hydrated,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => true, { delayMs: 280 }), []);

  const { user, router, navigate } = usePlatform();
  const tenants = useTenants();
  const userOverrides = useUserOverrides();
  const { sessions } = useTenantSessions();

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManageSessions =
    !isReadOnly && can(["*", "platform.audit.*", "platform.security.manage"], user);

  const paramTenant = router.params.tenant ?? router.params.tenantId ?? "";
  const [tenantFilter, setTenantFilter] = useState(paramTenant || "all");
  const [activityFilter, setActivityFilter] = useState<"all" | ActivityKind>("all");
  const [unusualOnly, setUnusualOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSession, setSelectedSession] = useState<TenantUserSession | null>(null);
  const [pendingRevoke, setPendingRevoke] = useState<PendingRevoke | null>(null);

  useEffect(() => {
    if (paramTenant) {
      setTenantFilter(paramTenant);
    }
  }, [paramTenant]);

  const mergedUsers = useMemo(
    () => seededUsers.map((u) => ({ ...u, ...(userOverrides[u.id] ?? {}) })),
    [userOverrides],
  );

  const userById = (id: string) => mergedUsers.find((u) => u.id === id);
  const tenantName = (id: string) => tenants.find((t) => t.id === id)?.name ?? id;

  const now = Date.now();

  const tenantScopedSessions = useMemo(
    () =>
      tenantFilter === "all"
        ? sessions
        : sessions.filter((s) => s.tenantId === tenantFilter),
    [sessions, tenantFilter],
  );

  const stale = useMemo(
    () => tenantScopedSessions.filter((s) => activityOf(s, now) === "stale"),
    [tenantScopedSessions, now],
  );
  const unusual = useMemo(
    () => tenantScopedSessions.filter((s) => s.unusualLocation),
    [tenantScopedSessions],
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tenantScopedSessions.filter((s) => {
      if (activityFilter !== "all" && activityOf(s, now) !== activityFilter) return false;
      if (unusualOnly && !s.unusualLocation) return false;
      if (!q) return true;
      const u = userById(s.userId);
      const haystack = `${u?.name ?? s.userId} ${u?.email ?? ""} ${(u?.roles ?? []).join(" ")} ${tenantName(s.tenantId)} ${s.device} ${s.browser} ${s.ip} ${s.location}`.toLowerCase();
      return haystack.includes(q);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantScopedSessions, activityFilter, unusualOnly, searchQuery, now, mergedUsers, tenants]);

  const tenantCount = new Set(filtered.map((s) => s.tenantId)).size;

  const grouped = useMemo(() => {
    const byTenant = new Map<string, TenantUserSession[]>();
    for (const s of filtered) {
      const list = byTenant.get(s.tenantId) ?? [];
      list.push(s);
      byTenant.set(s.tenantId, list);
    }
    return [...byTenant.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [filtered]);

  const handleExportCsv = () => {
    exportToCsv(
      filtered,
      [
        { key: "id", header: "Session ID", value: (s) => s.id },
        { key: "tenant", header: "Tenant", value: (s) => tenantName(s.tenantId) },
        { key: "user", header: "User", value: (s) => userById(s.userId)?.name ?? s.userId },
        { key: "email", header: "Email", value: (s) => userById(s.userId)?.email ?? "" },
        { key: "device", header: "Device", value: (s) => s.device },
        { key: "browser", header: "Browser", value: (s) => s.browser },
        { key: "ip", header: "IP", value: (s) => s.ip },
        { key: "location", header: "Location", value: (s) => s.location },
        { key: "activity", header: "Activity", value: (s) => activityOf(s, now) },
        { key: "unusual", header: "Unusual Location", value: (s) => (s.unusualLocation ? "Yes" : "No") },
        { key: "lastSeen", header: "Last Seen", value: (s) => new Date(s.lastSeenAt).toISOString() },
      ],
      `tenant-sessions-${tenantFilter}-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    recordAudit({
      actor: user.name,
      action: "console.tenant_sessions_exported",
      target: tenantFilter,
      severity: "info",
      detail: `Exported ${filtered.length} tenant session record(s) to CSV.`,
    });
  };

  const twoFactorMeta = useMemo(() => {
    if (!pendingRevoke) return { title: "", description: "", submitLabel: "Verify & revoke" };
    if (pendingRevoke.kind === "single") {
      const s = pendingRevoke.session;
      return {
        title: "Revoke tenant session",
        description: `Sign out ${userById(s.userId)?.name ?? s.userId} on ${s.device} (${s.location})? They must sign in again.`,
        submitLabel: "Verify & revoke",
      };
    }
    if (pendingRevoke.kind === "tenant") {
      return {
        title: `Revoke all sessions for ${pendingRevoke.tenantLabel}`,
        description: `Forces all ${pendingRevoke.count} active user session(s) for ${pendingRevoke.tenantLabel} to sign out immediately.`,
        submitLabel: "Verify & revoke all",
      };
    }
    return {
      title: "Revoke all stale sessions",
      description: `Signs out ${pendingRevoke.count} session(s) idle for 24 hours or more${pendingRevoke.tenantId ? ` in ${tenantName(pendingRevoke.tenantId)}` : " across all tenants"}.`,
      submitLabel: "Verify & revoke stale",
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingRevoke, mergedUsers, tenants]);

  const announce =
    `Showing ${filtered.length} session${filtered.length === 1 ? "" : "s"}` +
    ` across ${tenantCount} tenant${tenantCount === 1 ? "" : "s"}` +
    `${activityFilter !== "all" ? ` — ${ACTIVITY_META[activityFilter].label} only` : ""}` +
    `${unusualOnly ? " — unusual locations only" : ""}.`;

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
                  stale.length > 0 || unusual.length > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    stale.length > 0 || unusual.length > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {stale.length > 0 || unusual.length > 0
                  ? `${stale.length} stale · ${unusual.length} unusual location`
                  : `${tenantScopedSessions.length} active tenant session${tenantScopedSessions.length === 1 ? "" : "s"}`}
              </span>
              {!canManageSessions ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Tenant Sessions
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Active user sessions across prop firms — monitor device posture, flag stale or unusual-location logins, and run 2FA-gated single or bulk revocations.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              variant="outline"
              onClick={handleExportCsv}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("my-sessions")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              My Sessions
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" /> Ask Copilot
            </Button>
            {canManageSessions && stale.length > 0 ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setPendingRevoke({
                    kind: "stale",
                    tenantId: tenantFilter === "all" ? undefined : tenantFilter,
                    count: stale.length,
                  })
                }
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" /> Revoke all stale ({stale.length})
              </Button>
            ) : null}
            {canManageSessions && tenantFilter !== "all" && tenantScopedSessions.length > 0 ? (
              <Button
                size="sm"
                variant="destructive"
                onClick={() =>
                  setPendingRevoke({
                    kind: "tenant",
                    tenantId: tenantFilter,
                    tenantLabel: tenantName(tenantFilter),
                    count: tenantScopedSessions.length,
                  })
                }
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" /> Revoke all for tenant
              </Button>
            ) : null}
          </div>
        </header>

        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading tenant sessions…"
        >
          {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
          <section
            aria-label="Tenant session metrics"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <button
              type="button"
              onClick={() => {
                setActivityFilter("all");
                setUnusualOnly(false);
              }}
              className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Sessions Shown</span>
                <Activity className="h-4 w-4 shrink-0 text-primary" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {filtered.length}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Of {tenantScopedSessions.length} in selected scope
              </p>
            </button>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Tenants</span>
                <Users className="h-4 w-4 shrink-0 text-muted-foreground" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {tenantCount}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {tenantFilter === "all" ? "All active firms" : tenantName(tenantFilter)}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setActivityFilter((f) => (f === "stale" ? "all" : "stale"))}
              className={cn(
                "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30",
                activityFilter === "stale" ? "border-rose-500 ring-1 ring-rose-500/30" : "border-border/80",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Stale (≥24h)</span>
                <AlertTriangle
                  className={cn(
                    "h-4 w-4 shrink-0",
                    stale.length > 0
                      ? "text-rose-600 dark:text-rose-400"
                      : "text-emerald-600 dark:text-emerald-400",
                  )}
                />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {stale.length}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Click to filter stale sessions
              </p>
            </button>

            <button
              type="button"
              onClick={() => setUnusualOnly((prev) => !prev)}
              className={cn(
                "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-amber-500/50 hover:bg-muted/30",
                unusualOnly ? "border-amber-500 ring-1 ring-amber-500/30" : "border-border/80",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Unusual Location</span>
                <MapPin
                  className={cn(
                    "h-4 w-4 shrink-0",
                    unusual.length > 0
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-emerald-600 dark:text-emerald-400",
                  )}
                />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {unusual.length}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {unusualOnly ? "Click to show all locations" : "Click to filter anomalies"}
              </p>
            </button>
          </section>

          {(stale.length > 0 || unusual.length > 0) ? (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-950 dark:bg-amber-950/20 dark:text-amber-200">
              <p className="flex items-center gap-2 font-medium">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
                <span>
                  {stale.length > 0
                    ? `${stale.length} session${stale.length === 1 ? "" : "s"} idle beyond 24 hours.`
                    : ""}
                  {stale.length > 0 && unusual.length > 0 ? " " : ""}
                  {unusual.length > 0
                    ? `${unusual.length} session${unusual.length === 1 ? "" : "s"} from an unusual location.`
                    : ""}{" "}
                  Click any session row to inspect or revoke with 2FA.
                </span>
              </p>
            </div>
          ) : null}

          <Card>
            <CardHeader className="flex flex-col gap-3 pb-2">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <span className="text-sm font-medium">Sessions by tenant</span>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative min-w-0 flex-1 sm:w-[210px] sm:flex-initial">
                    <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search user, IP, device…"
                      className="h-8 ps-8 text-xs"
                    />
                  </div>
                  <Select value={tenantFilter} onValueChange={setTenantFilter}>
                    <SelectTrigger className="h-8 w-[180px] text-xs" aria-label="Filter sessions by tenant">
                      <SelectValue placeholder="All tenants" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All tenants</SelectItem>
                      {tenants
                        .filter((t) => t.id !== "platform")
                        .map((t) => (
                          <SelectItem key={t.id} value={t.id}>
                            {t.name}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                  <div
                    className="flex flex-wrap items-center gap-1"
                    role="group"
                    aria-label="Filter sessions by activity"
                  >
                    {(["all", "active", "idle", "stale"] as const).map((a) => (
                      <button
                        key={a}
                        type="button"
                        aria-pressed={activityFilter === a}
                        onClick={() => setActivityFilter(a)}
                        className={cn(
                          "rounded-md px-2.5 py-1.5 text-xs font-medium capitalize transition-colors",
                          activityFilter === a
                            ? "bg-primary text-primary-foreground"
                            : "text-muted-foreground hover:bg-muted",
                        )}
                      >
                        {a === "all"
                          ? "All"
                          : `${ACTIVITY_META[a].label}${a === "stale" && stale.length > 0 ? ` (${stale.length})` : ""}`}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <p role="status" aria-live="polite" className="sr-only">
                {announce}
              </p>

              {grouped.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  No sessions match the current filters.
                </p>
              ) : (
                grouped.map(([tid, list]) => (
                  <div key={tid} className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className="text-[10px]">
                        {tenantName(tid)}
                      </Badge>
                      <span className="text-[11px] text-muted-foreground">
                        {list.length} session{list.length === 1 ? "" : "s"}
                      </span>
                      <div className="h-px flex-1 bg-border" />
                      {canManageSessions ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-6 px-2 text-[11px] text-rose-600 hover:text-rose-700 dark:text-rose-400"
                          onClick={() =>
                            setPendingRevoke({
                              kind: "tenant",
                              tenantId: tid,
                              tenantLabel: tenantName(tid),
                              count: sessions.filter((s) => s.tenantId === tid).length,
                            })
                          }
                        >
                          Revoke all
                        </Button>
                      ) : null}
                    </div>
                    {list.map((s) => {
                      const Icon = deviceIcon(s);
                      const activity = activityOf(s, now);
                      const meta = ACTIVITY_META[activity];
                      const u = userById(s.userId);
                      return (
                        <div
                          key={s.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => setSelectedSession(s)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              setSelectedSession(s);
                            }
                          }}
                          className={cn(
                            "flex flex-wrap items-center gap-3 rounded-lg border p-3 text-start transition-colors hover:bg-muted/30 cursor-pointer",
                            activity === "stale" && "border-rose-500/30 bg-rose-50/30 dark:bg-rose-950/10",
                            s.unusualLocation && "border-amber-500/30",
                          )}
                        >
                          <div className="rounded-md bg-muted p-2 shrink-0">
                            <Icon className="h-4 w-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-sm font-medium">{u?.name ?? s.userId}</p>
                              {u?.roles.map((r) => (
                                <Badge key={r} variant="secondary" className="text-[10px]">
                                  {r}
                                </Badge>
                              ))}
                              <span
                                className={cn(
                                  "inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-medium",
                                  meta.badge,
                                )}
                              >
                                <span className={cn("h-1.5 w-1.5 rounded-full", meta.dot)} aria-hidden="true" />
                                {meta.label}
                              </span>
                              {s.unusualLocation ? (
                                <Badge
                                  variant="outline"
                                  className="border-amber-500/40 text-[10px] text-amber-700 dark:text-amber-400"
                                >
                                  <MapPin className="me-0.5 h-2.5 w-2.5" /> Unusual location
                                </Badge>
                              ) : null}
                            </div>
                            <p className="mt-0.5 text-xs text-muted-foreground break-words">
                              {s.device} · {s.browser} · {s.location} ·{" "}
                              <span className="font-mono">{s.ip}</span> · active{" "}
                              {timeAgo(s.lastSeenAt, now)} · signed in {timeAgo(s.createdAt, now)}
                            </p>
                          </div>
                          {canManageSessions ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="shrink-0 gap-1 text-rose-600 hover:text-rose-700 dark:text-rose-400"
                              onClick={(ev) => {
                                ev.stopPropagation();
                                setPendingRevoke({ kind: "single", session: s });
                              }}
                            >
                              <LogOut className="h-3.5 w-3.5" /> Revoke
                            </Button>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-3.5 text-xs text-muted-foreground">
            <p className="min-w-0 flex-1">
              <strong className="text-foreground">Session visibility policy:</strong> Tenant sessions time out after 15 minutes of inactivity and expire absolutely after 24 hours. Revoking requires 2FA step-up and writes to the platform audit trail.
            </p>
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs shrink-0"
              onClick={() => navigate("my-sessions")}
            >
              Manage My Sessions
            </Button>
          </div>
        </PageAsyncBoundary>
      </PageContent>

      {/* Session Detail Sheet */}
      <Sheet open={selectedSession !== null} onOpenChange={(o) => { if (!o) setSelectedSession(null); }}>
        <SheetContent size="lg">
          <SheetHeader>
            <div className="flex flex-wrap items-center gap-2">
              <SheetTitle>Tenant Session Detail</SheetTitle>
              {selectedSession ? (
                <DrawerCopyButton
                  value={selectedSession.id}
                  label="Copy ID"
                  toastTitle="Session ID copied"
                  variant="ghost"
                  className="h-6 px-1.5 text-[10px]"
                />
              ) : null}
            </div>
            <SheetDescription>
              Device fingerprint, location risk indicators, and quick governance links.
            </SheetDescription>
          </SheetHeader>
          {selectedSession ? (() => {
            const u = userById(selectedSession.userId);
            const activity = activityOf(selectedSession, now);
            return (
              <>
                <SheetBody className="space-y-4 text-xs">
                <div className="rounded-lg border bg-card p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold">{u?.name ?? selectedSession.userId}</span>
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium",
                        ACTIVITY_META[activity].badge,
                      )}
                    >
                      {ACTIVITY_META[activity].label}
                    </span>
                  </div>
                  <p className="font-mono text-muted-foreground">{u?.email ?? selectedSession.userId}</p>
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t">
                    <div>
                      <p className="text-muted-foreground">Tenant</p>
                      <p className="font-medium">{tenantName(selectedSession.tenantId)}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Location</p>
                      <p className="font-medium">{selectedSession.location}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Device</p>
                      <p className="font-medium">{selectedSession.device}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Browser</p>
                      <p className="font-medium">{selectedSession.browser}</p>
                    </div>
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <p className="text-muted-foreground">IP Address</p>
                        <DrawerCopyButton
                          value={selectedSession.ip}
                          iconOnly
                          variant="ghost"
                          toastTitle="IP address copied"
                          className="h-5 w-5"
                        />
                      </div>
                      <p className="font-mono">{selectedSession.ip}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Last Seen</p>
                      <p className="tabular-nums">{timeAgo(selectedSession.lastSeenAt, now)}</p>
                    </div>
                  </div>
                </div>

                {selectedSession.unusualLocation ? (
                  <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-amber-900 dark:text-amber-300">
                    <p className="flex items-center gap-1.5 font-medium">
                      <MapPin className="h-3.5 w-3.5" /> Unusual location flagged
                    </p>
                    <p className="mt-1 text-[11px]">
                      This session originated from a region outside the user&apos;s usual login baseline.
                    </p>
                  </div>
                ) : null}

                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    onClick={() => {
                      const tid = selectedSession.tenantId;
                      setSelectedSession(null);
                      navigate("tenant-detail", { tenantId: tid });
                    }}
                  >
                    <ExternalLink className="me-1 h-3 w-3" /> Open Tenant Detail
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    onClick={() => {
                      setSelectedSession(null);
                      navigate("security-overview");
                    }}
                  >
                    <Shield className="me-1 h-3 w-3" /> Security Overview
                  </Button>
                </div>
                </SheetBody>

                <SheetFooter className="sm:justify-between">
                  <Button variant="outline" size="sm" onClick={() => setSelectedSession(null)}>
                    Close
                  </Button>
                  {canManageSessions ? (
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => setPendingRevoke({ kind: "single", session: selectedSession })}
                    >
                      <LogOut className="me-1.5 h-3.5 w-3.5" /> Revoke Session (2FA)
                    </Button>
                  ) : null}
                </SheetFooter>
              </>
            );
          })() : null}
        </SheetContent>
      </Sheet>

      {/* 2FA Step-Up for Single / Bulk Revocation */}
      <TwoFactorDialog
        open={pendingRevoke !== null}
        onOpenChange={(o) => { if (!o) setPendingRevoke(null); }}
        title={twoFactorMeta.title}
        description={twoFactorMeta.description}
        submitLabel={twoFactorMeta.submitLabel}
        onVerify={(code) => {
          if (code === "000000") return Promise.reject(new Error("Invalid code. Please try again."));
          if (!pendingRevoke) return undefined;
          if (pendingRevoke.kind === "single") {
            const s = pendingRevoke.session;
            revokeSession(s.id, user.name);
            const u = userById(s.userId);
            toast({
              title: "Tenant session revoked",
              description: `${u?.name ?? s.userId} on ${s.device} (${s.location}) signed out.`,
              variant: "destructive",
            });
            if (selectedSession?.id === s.id) setSelectedSession(null);
          } else if (pendingRevoke.kind === "tenant") {
            const count = revokeTenantSessions(pendingRevoke.tenantId, user.name);
            toast({
              title: "Tenant sessions revoked",
              description: `Signed out ${count} session(s) for ${pendingRevoke.tenantLabel}.`,
              variant: "destructive",
            });
          } else if (pendingRevoke.kind === "stale") {
            const count = revokeStaleSessions(user.name, pendingRevoke.tenantId);
            toast({
              title: "Stale sessions revoked",
              description: `Signed out ${count} stale session(s) (>=24h idle).`,
              variant: "destructive",
            });
          }
          setPendingRevoke(null);
          return undefined;
        }}
      />
    </Page>
  );
}
