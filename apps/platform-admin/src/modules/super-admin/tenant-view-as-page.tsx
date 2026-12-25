"use client";

/**
 * Tenant View-As (docs/21 CON-07) — Terra Operations Control Plane.
 *
 * Read-only impersonation of a tenant admin or trader:
 *   - Required justification + optional ticket ID forwarded to console-store.
 *   - Synthetic fallback persona when a tenant has 0 seeded users (no trap).
 *   - 2FA step-up (CON-01), 15-min countdown, 24h cumulative max renewal.
 *   - Async clipboard handoff link with try/catch + audit log entry.
 *   - Recent View-As history & deny-list summary.
 */

import { useEffect, useMemo, useState } from "react";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { usePlatform } from "@/lib/platform/platform-context";
import type { AuthUser, TenantContext } from "@/lib/platform/types";
import { Page, PageContent } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { StatusBadge } from "@/components/platform/status";
import { TwoFactorDialog } from "@/components/platform/two-factor-dialog";
import { recordAudit, useConsoleStore } from "@/lib/platform/console-store";
import { impersonationDenyReason } from "@/lib/platform/impersonation-policy";
import { useTenants } from "@/lib/platform/tenant-store";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { useCountdown, formatCountdown, timeAgo } from "@/hooks/use-countdown";
import { users as allUsers } from "@/lib/platform/mock-data";
import { buildCrossAppHandoffUrl, getPropAdminBaseUrl } from "@pfaas/platform-core";
import {
  AlertTriangle,
  Building2,
  Copy,
  Eye,
  Lock,
  LogOut,
  RefreshCw,
  ScrollText,
  ShieldAlert,
  Sparkles,
  Timer,
  User,
} from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const PLATFORM_TENANT_FALLBACK: TenantContext = {
  id: "platform",
  slug: "platform",
  name: "PFaaS Platform",
  application: "super-admin",
  branding: {
    name: "PFaaS Platform",
    tagline: "Super Admin Control Plane",
    initials: "PF",
    primaryColor: "#4a7c59",
    accentColor: "#705c30",
    surfaceColor: "#f5efe6",
    radius: "0.75rem",
  },
  locale: "en-US",
  timezone: "UTC",
  currency: "USD",
  domain: "platform.alpha1.io",
  subdomain: "platform",
  enabledModules: [],
  enabledFeatures: [],
  moduleRollout: {},
  terminology: {},
  plan: "enterprise",
  status: "active",
  createdAt: new Date(0).toISOString(),
};

export function TenantViewAsPage() {
  const {
    data: hydrated,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => true, { delayMs: 300 }), []);

  const {
    router,
    setTenant,
    navigate,
    user: currentUser,
    viewAsUser,
    startImpersonation,
    endImpersonation,
    renewImpersonation,
  } = usePlatform();

  const store = useConsoleStore();
  const tenants = useTenants();

  const roleProfile = getRoleWorkspaceProfile(currentUser);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canImpersonate =
    !isReadOnly && can(["*", "platform.tenants.impersonate"], currentUser);

  const initialTenantParam = router.params.tenantId ?? router.params.tenant ?? "";
  const [selectedTenantId, setSelectedTenantId] = useState(initialTenantParam);
  const [selectedUserId, setSelectedUserId] = useState("");
  const [viewAsRole, setViewAsRole] = useState<"trader" | "prop-admin">("prop-admin");
  const [reason, setReason] = useState("");
  const [ticketId, setTicketId] = useState("");
  const [otpOpen, setOtpOpen] = useState(false);

  useEffect(() => {
    const paramId = router.params.tenantId ?? router.params.tenant;
    if (paramId && paramId !== selectedTenantId) {
      setSelectedTenantId(paramId);
      setSelectedUserId("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.params.tenantId, router.params.tenant]);

  const activeSession = store.impersonations.find((i) => !i.endedAt) ?? null;
  const remaining = useCountdown(activeSession?.expiresAt ?? null);

  const tenantOptions = useMemo(
    () => tenants.filter((t) => t.id !== "platform"),
    [tenants],
  );

  const selectedTenant = useMemo(
    () => tenants.find((t) => t.id === selectedTenantId) ?? null,
    [tenants, selectedTenantId],
  );

  const deniedTenants = useMemo(
    () =>
      tenantOptions
        .map((t) => ({ tenant: t, reason: impersonationDenyReason(t) }))
        .filter((x): x is { tenant: TenantContext; reason: string } => Boolean(x.reason)),
    [tenantOptions],
  );

  const sessionsToday = useMemo(() => {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    return store.impersonations.filter((i) => i.startedAt >= cutoff).length;
  }, [store.impersonations]);

  const seededUserOptions = useMemo(() => {
    if (!selectedTenantId) return [];
    return allUsers.filter(
      (u) => u.tenantId === selectedTenantId && u.application === viewAsRole,
    );
  }, [selectedTenantId, viewAsRole]);

  const syntheticPersona: AuthUser | null = useMemo(() => {
    if (!selectedTenant || seededUserOptions.length > 0) return null;
    const isAdmin = viewAsRole === "prop-admin";
    return {
      id: `synthetic-${viewAsRole}-${selectedTenant.id}`,
      tenantId: selectedTenant.id,
      name: `${selectedTenant.name} ${isAdmin ? "Tenant Admin" : "Sample Trader"}`,
      email: `${isAdmin ? "admin" : "trader"}@${selectedTenant.domain || `${selectedTenant.slug}.alpha1.io`}`,
      initials: selectedTenant.branding.initials,
      roles: [isAdmin ? "prop-admin" : "trader"],
      permissions: [],
      application: viewAsRole,
      lastActiveAt: new Date().toISOString(),
      mfa: "enabled",
      status: "active",
    };
  }, [selectedTenant, seededUserOptions.length, viewAsRole]);

  const userOptions = seededUserOptions.length > 0
    ? seededUserOptions
    : syntheticPersona
      ? [syntheticPersona]
      : [];

  useEffect(() => {
    if (selectedTenantId && seededUserOptions.length === 0 && syntheticPersona && !selectedUserId) {
      setSelectedUserId(syntheticPersona.id);
    }
  }, [selectedTenantId, seededUserOptions.length, syntheticPersona, selectedUserId]);

  const denyReason = (tenantId: string): string | null => {
    if (!tenantId) return null;
    const t = tenants.find((x) => x.id === tenantId);
    return t ? impersonationDenyReason(t) : null;
  };

  const restoreOperator = () => {
    const pt = tenants.find((t) => t.id === "platform");
    setTenant(pt ?? PLATFORM_TENANT_FALLBACK);
  };

  const copyTenantConsoleLink = async (
    targetTenantId: string,
    targetTenantName: string,
    expiresMs?: number,
    sessionReason?: string,
    sessionTicket?: string,
  ) => {
    const expiresAt = new Date(expiresMs ?? Date.now() + 15 * 60 * 1000).toISOString();
    const url = buildCrossAppHandoffUrl(getPropAdminBaseUrl(), {
      source: "platform-admin",
      tenantId: targetTenantId,
      tenantName: targetTenantName,
      actorName: currentUser.name,
      actorRole: currentUser.roles[0] ?? "super-admin",
      reason:
        sessionReason ||
        reason.trim() ||
        `View-As session (${viewAsRole}) initiated from Tenant View-As`,
      readOnly: true,
      returnUrl: typeof window !== "undefined" ? window.location.href : undefined,
      expiresAt,
    });
    try {
      if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
        throw new Error("Clipboard API unavailable in this browser context.");
      }
      await navigator.clipboard.writeText(url);
      recordAudit({
        actor: currentUser.name,
        action: "console.impersonation_handoff_copied",
        target: targetTenantName,
        tenantId: targetTenantId,
        severity: "warning",
        detail: `Copied signed read-only handoff link for ${targetTenantName}${sessionTicket ? ` (ticket ${sessionTicket})` : ""}.`,
      });
      toast({
        title: "Tenant console handoff link copied",
        description: `Copied signed 15-minute read-only handoff link for ${targetTenantName}.`,
      });
    } catch (err) {
      toast({
        title: "Failed to copy link",
        description:
          err instanceof Error ? err.message : "Could not write to clipboard.",
        variant: "destructive",
      });
    }
  };

  const selectedPersonaObj = useMemo(() => {
    if (!selectedUserId) return null;
    if (syntheticPersona && selectedUserId === syntheticPersona.id) return syntheticPersona;
    return allUsers.find((u) => u.id === selectedUserId) ?? null;
  }, [selectedUserId, syntheticPersona]);

  const reasonOk = reason.trim().length >= 8;

  const launch = () => {
    if (!selectedPersonaObj || !selectedTenant || !canImpersonate || !reasonOk) return;
    startImpersonation({
      tenantId: selectedTenant.id,
      tenantName: selectedTenant.name,
      operator: { id: currentUser.id, name: currentUser.name },
      persona: selectedPersonaObj,
      reason: reason.trim(),
      ticketId: ticketId.trim() || undefined,
    });
    setTenant(selectedTenant);
    setReason("");
    setTicketId("");
    navigate("super-overview");
    toast({
      title: "View-As session started",
      description: `${selectedPersonaObj.name} · ${selectedTenant.name} — READ ONLY, auto-ends in 15 minutes. Audited.`,
    });
  };

  const renew = () => {
    if (!activeSession) return;
    renewImpersonation();
  };

  const end = () => {
    if (!activeSession) return;
    endImpersonation();
    navigate("super-overview");
  };

  const currentDeny = denyReason(selectedTenantId);
  const canLaunch =
    canImpersonate &&
    Boolean(selectedPersonaObj) &&
    Boolean(selectedTenant) &&
    !currentDeny &&
    reasonOk &&
    activeSession === null;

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
                  activeSession
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    activeSession
                      ? "bg-amber-600 dark:bg-amber-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {activeSession
                  ? `Active View-As: ${activeSession.tenantName}`
                  : "No active impersonation session"}
              </span>
              {!canImpersonate ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Tenant View-As
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Read-only impersonation of a tenant admin or trader. Sessions last 15 minutes (renewable up to 24h max), require justification and 2FA, and are fully audited.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              variant="outline"
              data-readonly-allow
              onClick={() => navigate("impersonation-audit")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <ScrollText className="h-3.5 w-3.5" /> Impersonation Audit
            </Button>
            <Button
              size="sm"
              variant="outline"
              data-readonly-allow
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" /> Ask Copilot
            </Button>
          </div>
        </header>

        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading tenants and personas…"
        >
          {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
          <section
            aria-label="View-As metrics"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Active Session</span>
                <Eye className="h-4 w-4 shrink-0 text-primary" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {activeSession ? "Active" : "Idle"}
              </p>
              <p className="mt-1 truncate text-[11px] text-muted-foreground">
                {activeSession ? activeSession.tenantName : "Ready for 2FA step-up"}
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Denied / Blocked</span>
                <ShieldAlert className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {deniedTenants.length}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Of {tenantOptions.length} tenants on roster
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Sessions Today</span>
                <ScrollText className="h-4 w-4 shrink-0 text-muted-foreground" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {sessionsToday}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {store.impersonations.length} total stored sessions
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Remaining TTL</span>
                <Timer className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {activeSession ? formatCountdown(remaining) : "15:00"}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {activeSession
                  ? `Renewed ${activeSession.renewCount}× (24h max)`
                  : "Default session duration"}
              </p>
            </div>
          </section>

          {/* Active impersonation session */}
          {activeSession ? (
            <Card className="border-amber-500/40 bg-amber-500/10 dark:bg-amber-950/20">
              <CardContent className="flex flex-wrap items-center gap-3 py-3.5">
                <Eye className="h-5 w-5 shrink-0 text-amber-700 dark:text-amber-400" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-amber-900 dark:text-amber-300">
                    Viewing as {activeSession.persona?.name ?? activeSession.tenantName} — session active
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Tenant: {activeSession.tenantName} · Started by {activeSession.startedBy.name}{" "}
                    {timeAgo(activeSession.startedAt)} · READ ONLY
                    {activeSession.ticketId ? ` · Ticket: ${activeSession.ticketId}` : ""}
                  </p>
                  {activeSession.reason ? (
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Justification: {activeSession.reason}
                    </p>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-sm font-semibold tabular-nums",
                      (remaining ?? 0) < 2 * 60 * 1000
                        ? "border-destructive/50 text-destructive"
                        : "border-amber-600/40 text-amber-900 dark:text-amber-300",
                    )}
                  >
                    <Timer className="h-4 w-4" />
                    {formatCountdown(remaining)}
                  </span>
                  <span data-readonly-allow className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      data-readonly-allow
                      onClick={() =>
                        void copyTenantConsoleLink(
                          activeSession.tenantId,
                          activeSession.tenantName,
                          activeSession.expiresAt,
                          activeSession.reason,
                          activeSession.ticketId,
                        )
                      }
                    >
                      <Copy className="me-1 h-3.5 w-3.5" /> Copy Handoff Link
                    </Button>
                    <Button size="sm" variant="outline" data-readonly-allow onClick={renew}>
                      <RefreshCw className="me-1 h-3.5 w-3.5" /> Renew 15 min
                    </Button>
                    <Button size="sm" variant="destructive" data-readonly-allow onClick={end}>
                      <LogOut className="me-1 h-3.5 w-3.5" /> End session
                    </Button>
                  </span>
                </div>
              </CardContent>
            </Card>
          ) : null}

          {/* Legacy safety net exit */}
          {!activeSession && currentUser.application !== "super-admin" ? (
            <Card className="border-amber-500/40 bg-amber-500/10 dark:bg-amber-950/20">
              <CardContent className="flex flex-wrap items-center gap-3 py-3">
                <Eye className="h-5 w-5 text-amber-700 dark:text-amber-400" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-amber-900 dark:text-amber-300">
                    You are viewing as {viewAsUser?.name ?? currentUser.name}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Platform Operator session · <strong className="text-rose-600 dark:text-rose-400">READ ONLY</strong>
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="destructive"
                  data-readonly-allow
                  onClick={() => {
                    restoreOperator();
                    navigate("super-overview");
                  }}
                >
                  Exit View-As
                </Button>
              </CardContent>
            </Card>
          ) : null}

          <div className="grid gap-4 lg:grid-cols-3">
            {/* Configuration Form */}
            <Card className="lg:col-span-2">
              <CardHeader className="pb-2">
                <span className="text-sm font-medium">Configure View-As session</span>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <Label className="text-xs font-medium">Identity type</Label>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setViewAsRole("prop-admin");
                        setSelectedUserId("");
                      }}
                      className={cn(
                        "flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-sm transition",
                        viewAsRole === "prop-admin"
                          ? "border-primary bg-primary/5 font-medium"
                          : "hover:bg-muted/40",
                      )}
                    >
                      <Building2 className="h-4 w-4" /> Tenant Admin
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setViewAsRole("trader");
                        setSelectedUserId("");
                      }}
                      className={cn(
                        "flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-sm transition",
                        viewAsRole === "trader"
                          ? "border-primary bg-primary/5 font-medium"
                          : "hover:bg-muted/40",
                      )}
                    >
                      <User className="h-4 w-4" /> Trader
                    </button>
                  </div>
                </div>

                <div>
                  <Label className="text-xs font-medium">Tenant</Label>
                  <Select
                    value={selectedTenantId || "__none__"}
                    onValueChange={(v) => {
                      setSelectedTenantId(v === "__none__" ? "" : v);
                      setSelectedUserId("");
                    }}
                  >
                    <SelectTrigger className="mt-1 w-full">
                      <SelectValue placeholder="Select a tenant…" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">Select a tenant…</SelectItem>
                      {tenantOptions.map((t) => {
                        const blocked = denyReason(t.id);
                        return (
                          <SelectItem key={t.id} value={t.id} disabled={Boolean(blocked)}>
                            {t.name}
                            {blocked ? ` — blocked: ${blocked}` : ""}
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>
                  {selectedTenantId && currentDeny ? (
                    <p className="mt-1.5 flex items-center gap-1 text-xs text-destructive">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> {currentDeny}
                    </p>
                  ) : null}
                </div>

                {selectedTenantId && userOptions.length > 0 ? (
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium">
                      {viewAsRole === "trader" ? "Trader" : "Admin"} persona
                    </Label>
                    <Select
                      value={selectedUserId || "__none__"}
                      onValueChange={(v) => setSelectedUserId(v === "__none__" ? "" : v)}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Select a user…" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">Select a user…</SelectItem>
                        {userOptions.map((u) => (
                          <SelectItem key={u.id} value={u.id}>
                            {u.name} ({u.email})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {seededUserOptions.length === 0 && syntheticPersona ? (
                      <p className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-900 dark:text-amber-300">
                        No seeded {viewAsRole === "prop-admin" ? "admin" : "trader"} account exists for {selectedTenant?.name}. A synthetic display persona will be used for this read-only session.
                      </p>
                    ) : null}
                  </div>
                ) : null}

                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="view-as-reason" className="text-xs font-medium">
                      Justification (required — min 8 chars)
                    </Label>
                    <Textarea
                      id="view-as-reason"
                      rows={2}
                      disabled={!canImpersonate}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="e.g. Investigating missing payout confirmation reported by firm ops"
                      className="text-xs"
                    />
                    {reason.trim().length > 0 && !reasonOk ? (
                      <p className="text-[11px] text-destructive">
                        Enter at least 8 characters describing why access is needed.
                      </p>
                    ) : null}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="view-as-ticket" className="text-xs font-medium">
                      Ticket ID (optional)
                    </Label>
                    <Input
                      id="view-as-ticket"
                      disabled={!canImpersonate}
                      value={ticketId}
                      onChange={(e) => setTicketId(e.target.value)}
                      placeholder="e.g. SUP-4821"
                      className="font-mono text-xs"
                    />
                  </div>
                </div>

                <div className="rounded-lg border border-rose-500/20 bg-rose-50/30 p-3 dark:bg-rose-950/10">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-rose-700 dark:text-rose-400">
                    <Lock className="h-3.5 w-3.5" /> Explicitly unavailable during View-As:
                  </p>
                  <ul className="mt-1 space-y-0.5 text-[11px] text-muted-foreground">
                    <li>· Approve payout or alter treasury ledgers</li>
                    <li>· Reveal credentials or API secrets</li>
                    <li>· Change tenant settings or entitlements</li>
                    <li>· Any state-changing mutation</li>
                  </ul>
                </div>

                <Button
                  className="w-full"
                  disabled={!canLaunch}
                  onClick={() => setOtpOpen(true)}
                >
                  <Eye className="me-1.5 h-4 w-4" /> Start View-As session (15 min, 2FA)
                </Button>
                {activeSession ? (
                  <p className="text-center text-xs text-muted-foreground">
                    A session is already active — end it before starting another.
                  </p>
                ) : !canImpersonate ? (
                  <p className="text-center text-xs text-muted-foreground">
                    Your role does not have permission to start View-As sessions.
                  </p>
                ) : null}
              </CardContent>
            </Card>

            {/* Right Column: Deny-List Summary & Recent History */}
            <div className="space-y-4">
              <Card>
                <CardHeader className="pb-2">
                  <span className="text-sm font-medium">Impersonation Deny-List</span>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  {deniedTenants.length === 0 ? (
                    <p className="text-muted-foreground">No tenants are currently blocked.</p>
                  ) : (
                    deniedTenants.map(({ tenant: t, reason: why }) => (
                      <div
                        key={t.id}
                        className="rounded-lg border border-rose-500/25 bg-rose-500/5 p-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-foreground">{t.name}</span>
                          <StatusBadge tone="danger">Blocked</StatusBadge>
                        </div>
                        <p className="mt-1 text-[11px] text-muted-foreground">{why}</p>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <span className="text-sm font-medium">Recent View-As History</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    data-readonly-allow
                    className="h-6 px-2 text-[11px]"
                    onClick={() => navigate("impersonation-audit")}
                  >
                    Full log
                  </Button>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  {store.impersonations.length === 0 ? (
                    <p className="text-muted-foreground">
                      No View-As sessions recorded in this browser yet.
                    </p>
                  ) : (
                    store.impersonations.slice(0, 5).map((imp) => (
                      <div key={imp.id} className="rounded-lg border p-2.5 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="font-medium text-foreground">{imp.tenantName}</span>
                          <StatusBadge tone={imp.endedAt ? "muted" : "warning"}>
                            {imp.endedAt ? imp.endReason ?? "ended" : "Active"}
                          </StatusBadge>
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          {imp.startedBy.name} · {timeAgo(imp.startedAt)}
                          {imp.ticketId ? ` · ${imp.ticketId}` : ""}
                        </p>
                        {imp.reason ? (
                          <p className="text-[11px] text-muted-foreground line-clamp-2">
                            {imp.reason}
                          </p>
                        ) : null}
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          </div>

          <div className="rounded-xl border border-amber-500/20 bg-amber-50/40 p-3.5 text-xs text-muted-foreground dark:bg-amber-950/10">
            <p className="font-medium text-foreground">View-As vs Support Assist</p>
            <p className="mt-1">
              View-As grants read-only access for 15 minutes per session (renewable up to 24h cumulative max, every renewal audited). Support Assist exposes only the minimum diagnostics required to resolve a ticket. The operator&apos;s real identity is always logged alongside the viewed persona.
            </p>
          </div>
        </PageAsyncBoundary>
      </PageContent>

      <TwoFactorDialog
        open={otpOpen}
        onOpenChange={setOtpOpen}
        title="Start View-As session"
        description={`Confirm with 2FA to view ${selectedTenant?.name ?? "tenant"} as ${selectedPersonaObj?.name ?? "persona"} (15-minute read-only session).`}
        submitLabel="Verify & start session"
        onVerify={(code) => {
          if (code === "000000") return Promise.reject(new Error("Invalid code. Please try again."));
          launch();
          return undefined;
        }}
      />
    </Page>
  );
}
