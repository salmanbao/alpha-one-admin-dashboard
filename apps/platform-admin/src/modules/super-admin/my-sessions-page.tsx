"use client";

/**
 * My Sessions (docs/21 CON-30) — Terra Operations Control Plane.
 *
 * Self-service operator console session management (remains usable for
 * read-only roles): heartbeat touch on mount, excludes current session
 * from stale anomalies, atomic bulk revoke, real MFA & password age display,
 * activity filter, recent revocation audit feed, and RBAC-gated cross-link.
 */

import { useEffect, useMemo, useState } from "react";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { Page, PageContent } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/platform/status";
import { TwoFactorDialog } from "@/components/platform/two-factor-dialog";
import {
  revokeOtherSessions,
  revokeSession,
  SESSION_IDLE_MIN,
  touchCurrentSession,
  useConsoleStore,
  type ConsoleSession,
} from "@/lib/platform/console-store";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { timeAgo } from "@/hooks/use-countdown";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  KeyRound,
  Lock,
  Monitor,
  MonitorSmartphone,
  Smartphone,
  Sparkles,
  XCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";

const ANOMALY_IDLE_MS = 24 * 60 * 60 * 1000;

const deviceIcon = (session: ConsoleSession) =>
  /iphone|ipad|android|ios/i.test(session.device + session.browser)
    ? Smartphone
    : Monitor;

function readPasswordAgeLabel(userId: string): string {
  if (typeof window === "undefined") return "Last updated 2026-11-23";
  try {
    const raw = window.localStorage.getItem(`pfaas:platformPasswordUpdatedAt:${userId}`);
    if (!raw) return "Last updated 2026-11-23";
    const parsed = Date.parse(raw);
    if (Number.isNaN(parsed)) return `Last updated ${raw}`;
    const days = Math.max(0, Math.floor((Date.now() - parsed) / 86_400_000));
    return days === 0 ? "Updated today" : `Updated ${days}d ago (${raw})`;
  } catch {
    return "Last updated 2026-11-23";
  }
}

export function MySessionsPage() {
  const {
    data: hydrated,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => true, { delayMs: 260 }), []);

  const { user, navigate } = usePlatform();
  const { sessions, audit } = useConsoleStore();
  const canViewTenantSessions = can(
    ["*", "platform.security.manage", "platform.audit.read", "platform.config.manage"],
    user,
  );

  const [activityFilter, setActivityFilter] = useState<"all" | "current" | "stale">("all");
  const [otpTarget, setOtpTarget] = useState<ConsoleSession | null>(null);
  const [bulkRevoke, setBulkRevoke] = useState(false);
  const [passwordAgeLabel, setPasswordAgeLabel] = useState(() => readPasswordAgeLabel(user.id));

  useEffect(() => {
    touchCurrentSession();
  }, []);

  useEffect(() => {
    setPasswordAgeLabel(readPasswordAgeLabel(user.id));
  }, [user.id]);

  const now = Date.now();
  const otherSessions = sessions.filter((s) => !s.current);
  // Exclude current session from stale anomalies (prevents CURRENT + STALE collision).
  const anomalies = sessions.filter((s) => !s.current && now - s.lastSeenAt > ANOMALY_IDLE_MS);

  const revocationFeed = useMemo(
    () =>
      audit
        .filter(
          (a) =>
            a.action === "console.session_revoked" ||
            a.action === "console.sessions_revoked_bulk",
        )
        .slice(0, 6),
    [audit],
  );
  const revokedCount = audit.filter(
    (a) =>
      a.action === "console.session_revoked" ||
      a.action === "console.sessions_revoked_bulk",
  ).length;

  const filteredSessions = useMemo(() => {
    if (activityFilter === "current") return sessions.filter((s) => s.current);
    if (activityFilter === "stale") {
      return sessions.filter((s) => !s.current && now - s.lastSeenAt > ANOMALY_IDLE_MS);
    }
    return sessions;
  }, [sessions, activityFilter, now]);

  const mfaState = user.mfa ?? "enabled";

  const doRevoke = (session: ConsoleSession) => {
    revokeSession(session.id, { id: user.id, name: user.name });
    toast({
      title: "Session revoked",
      description: `${session.device} (${session.location}) signed out. Recorded in the audit trail.`,
      variant: "destructive",
    });
  };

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
                  anomalies.length > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    anomalies.length > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {anomalies.length > 0
                  ? `${anomalies.length} stale device${anomalies.length === 1 ? "" : "s"} flagged`
                  : `${sessions.length} active console device${sessions.length === 1 ? "" : "s"}`}
              </span>
              <Badge variant="outline" className="text-[10px]">
                Self-service
              </Badge>
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                My Sessions
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Active console sessions across your devices. Sessions time out after {SESSION_IDLE_MIN} minutes of inactivity; revoke suspicious or stale sessions with 2FA.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("profile")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Lock className="h-3.5 w-3.5" /> Change password
            </Button>
            {canViewTenantSessions ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => navigate("tenant-sessions")}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <MonitorSmartphone className="h-3.5 w-3.5" /> Tenant Sessions
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" /> Ask Copilot
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={otherSessions.length === 0}
              onClick={() => setBulkRevoke(true)}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <XCircle className="h-3.5 w-3.5" /> Revoke all other ({otherSessions.length})
            </Button>
          </div>
        </header>

        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading sessions…"
        >
          {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
          <section
            aria-label="My session metrics"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <button
              type="button"
              onClick={() => setActivityFilter("all")}
              className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Active Sessions</span>
                <Activity className="h-4 w-4 shrink-0 text-primary" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {sessions.length}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {otherSessions.length} other device{otherSessions.length === 1 ? "" : "s"}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setActivityFilter((f) => (f === "stale" ? "all" : "stale"))}
              className={cn(
                "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-amber-500/50 hover:bg-muted/30",
                activityFilter === "stale" ? "border-amber-500 ring-1 ring-amber-500/30" : "border-border/80",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Anomalies (Stale)</span>
                <AlertTriangle
                  className={cn(
                    "h-4 w-4 shrink-0",
                    anomalies.length > 0
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-emerald-600 dark:text-emerald-400",
                  )}
                />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {anomalies.length}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Excludes current device
              </p>
            </button>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Revocations (Audited)</span>
                <XCircle className="h-4 w-4 shrink-0 text-muted-foreground" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {revokedCount}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Recorded in audit log
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Idle Timeout</span>
                <Clock className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {SESSION_IDLE_MIN} min
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                24h absolute max lifetime
              </p>
            </div>
          </section>

          {anomalies.length > 0 ? (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-950 dark:bg-amber-950/20 dark:text-amber-200">
              <p className="flex items-center gap-2 font-medium">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
                {anomalies.length} other session{anomalies.length === 1 ? "" : "s"} idle for more than 24 hours — review location and IP below.
              </p>
            </div>
          ) : null}

          <Card>
            <CardHeader className="flex flex-col gap-2 pb-2 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-sm font-medium">Active sessions</span>
              <div className="flex flex-wrap items-center gap-1">
                {(["all", "current", "stale"] as const).map((f) => (
                  <Button
                    key={f}
                    size="sm"
                    variant={activityFilter === f ? "default" : "outline"}
                    onClick={() => setActivityFilter(f)}
                    className="h-7 px-2.5 text-xs capitalize"
                  >
                    {f}
                  </Button>
                ))}
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              {filteredSessions.map((s) => {
                const Icon = deviceIcon(s);
                const anomalous = !s.current && now - s.lastSeenAt > ANOMALY_IDLE_MS;
                return (
                  <div
                    key={s.id}
                    className={cn(
                      "flex flex-wrap items-center gap-3 rounded-lg border p-3",
                      s.current && "border-emerald-500/30 bg-emerald-50/30 dark:bg-emerald-950/10",
                      anomalous && "border-amber-500/30 bg-amber-50/30 dark:bg-amber-950/10",
                    )}
                  >
                    <div className="rounded-md bg-muted p-2 shrink-0">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-medium">
                          {s.device} · {s.browser}
                        </p>
                        {s.current ? (
                          <Badge
                            variant="outline"
                            className="border-emerald-500/30 text-[10px] text-emerald-700 dark:text-emerald-400"
                          >
                            CURRENT
                          </Badge>
                        ) : null}
                        {anomalous ? (
                          <Badge
                            variant="outline"
                            className="border-amber-500/30 text-[10px] text-amber-700 dark:text-amber-400"
                          >
                            STALE
                          </Badge>
                        ) : null}
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground break-words">
                        {s.location} · <span className="font-mono">{s.ip}</span> · active{" "}
                        {timeAgo(s.lastSeenAt, now)} · signed in {timeAgo(s.createdAt, now)}
                      </p>
                    </div>
                    {!s.current ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="shrink-0 text-rose-600 hover:text-rose-700 dark:text-rose-400"
                        onClick={() => setOtpTarget(s)}
                      >
                        Revoke
                      </Button>
                    ) : (
                      <span className="shrink-0 text-xs text-muted-foreground">
                        Current device
                      </span>
                    )}
                  </div>
                );
              })}

              {otherSessions.length === 0 ? (
                <p className="py-3 text-center text-xs text-muted-foreground">
                  <CheckCircle2 className="me-1 inline h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  No other sessions. You are signed in only on this device.
                </p>
              ) : null}
            </CardContent>
          </Card>

          {/* Credential Posture + Revocation Audit Feed */}
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="pb-2">
                <span className="text-sm font-medium">Credential &amp; MFA posture</span>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3">
                  <span className="flex items-center gap-2">
                    <KeyRound className="h-3.5 w-3.5 text-muted-foreground" />
                    <span className="font-medium text-foreground">{user.name}</span>
                    <span className="text-muted-foreground">({user.email})</span>
                  </span>
                  <StatusBadge tone={mfaState === "enabled" ? "success" : "warning"}>
                    MFA {mfaState}
                  </StatusBadge>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3">
                  <span className="flex items-center gap-2 text-muted-foreground">
                    <Lock className="h-3.5 w-3.5" />
                    Password: <strong className="text-foreground">{passwordAgeLabel}</strong>
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    onClick={() => navigate("profile")}
                  >
                    Change password
                  </Button>
                </div>
                <p className="text-muted-foreground">
                  Sessions time out after <strong>{SESSION_IDLE_MIN} minutes of inactivity</strong>. Revoking another session requires 2FA and writes to the immutable audit trail.
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <span className="text-sm font-medium">Recent revocation activity</span>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {revocationFeed.length === 0 ? (
                  <p className="text-muted-foreground">No session revocations recorded yet.</p>
                ) : (
                  revocationFeed.map((item) => (
                    <div key={item.id} className="rounded-lg border p-2.5 space-y-0.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-foreground">{item.actor}</span>
                        <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                          {timeAgo(item.at, now)}
                        </span>
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        {item.detail ?? item.action}
                      </p>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          {canViewTenantSessions ? (
            <button
              type="button"
              onClick={() => navigate("tenant-sessions")}
              className="flex items-center gap-2.5 self-start rounded-xl border bg-card p-3.5 text-start text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:bg-muted/30"
            >
              <MonitorSmartphone className="h-4 w-4 shrink-0 text-primary" />
              <span>
                <span className="font-medium text-foreground">
                  Looking for a tenant firm&apos;s user sessions?
                </span>{" "}
                Tenant Sessions shows who from each firm is signed in, with stale and unusual-location flags.
              </span>
            </button>
          ) : null}
        </PageAsyncBoundary>
      </PageContent>

      <TwoFactorDialog
        open={otpTarget !== null || bulkRevoke}
        onOpenChange={(o) => {
          if (!o) {
            setOtpTarget(null);
            setBulkRevoke(false);
          }
        }}
        title="Revoke session(s)"
        description={
          otpTarget
            ? `Revoke ${otpTarget.device} (${otpTarget.location})? The device must sign in again.`
            : `Atomically revoke all ${otherSessions.length} other session(s)? Those devices must sign in again.`
        }
        submitLabel="Verify & revoke"
        onVerify={(code) => {
          if (code === "000000") return Promise.reject(new Error("Invalid code. Please try again."));
          if (otpTarget) {
            doRevoke(otpTarget);
          } else {
            const count = revokeOtherSessions({ id: user.id, name: user.name });
            toast({
              title: "Sessions revoked",
              description: `${count} other session(s) signed out atomically. Recorded in the audit trail.`,
              variant: "destructive",
            });
          }
          setOtpTarget(null);
          setBulkRevoke(false);
          return undefined;
        }}
      />
    </Page>
  );
}
