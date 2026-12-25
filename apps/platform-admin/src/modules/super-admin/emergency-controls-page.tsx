"use client";

/**
 * Emergency Controls & Platform Halt — global break-glass console.
 *
 * Serves two distinct views:
 *   - `?view=emergency-controls`: full 4-control break-glass board + fleet
 *     module kill switches + live escalation ladder.
 *   - `?view=platform-halt`: dedicated Tier 3 Platform Halt Spotlight Mode
 *     pinning the nuclear HALT control first with live blast-radius telemetry
 *     and listing the 3 narrower alternatives below.
 */

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  getGlobalIncidentsVersion,
  getMasterVaultVersion,
  readGlobalIncidentBanners,
  readMasterVaultMap,
  subscribeGlobalIncidents,
  subscribeMasterVault,
} from "@pfaas/platform-core";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { Page, PageContent } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { ApprovalCountdown } from "@/components/platform/approval-flow";
import { StatusBadge } from "@/components/platform/status";
import {
  useConsoleStore,
  setControl,
  type ApprovalRequest,
  type ControlKey,
} from "@/lib/platform/console-store";
import {
  useKillSwitches,
  toggleKillSwitch,
} from "@/lib/platform/module-kill-switch-store";
import { useTenants } from "@/lib/platform/tenant-store";
import { getTenantTraders } from "@/lib/platform/mock-data";
import { can } from "@/lib/platform/permission-engine";
import {
  filterEmergencyAuditEvents,
  getRoleWorkspaceProfile,
} from "@/lib/platform/role-workspace";
import { usePlatform } from "@/lib/platform/platform-context";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Lock,
  Megaphone,
  Power,
  ShieldAlert,
  Sparkles,
  Users,
  Wrench,
  Zap,
} from "lucide-react";

interface ControlSpec {
  key: ControlKey;
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  severity: "critical" | "high" | "medium";
  summary: string;
  whatStops: string[];
  whatContinues: string[];
  runbook: string;
  twoOperator: boolean;
  confirmPhrase?: string;
}

const CONTROLS: ControlSpec[] = [
  {
    key: "relay_pause",
    title: "Relay Pause",
    icon: Zap,
    severity: "high",
    summary: "Stops event relay processing platform-wide. Trading is unaffected.",
    whatStops: [
      "Event relay processing (deposits, withdrawals, status transitions)",
      "Downstream webhooks and integrations receiving platform events",
      "Automated payout and evaluation pipelines driven by relay events",
    ],
    whatContinues: [
      "Trading — orders, positions, and risk checks run normally",
      "Console and dashboard reads (data is fresh as of pause time)",
      "Market data feeds",
    ],
    runbook: "OPS-07 · relay backlog runbook",
    twoOperator: true,
  },
  {
    key: "flag_kill_switches",
    title: "Feature / Kill Switches",
    icon: Power,
    severity: "high",
    summary: "Force-disables risky feature flags fleet-wide (e.g. auto_payout, challenge_payouts).",
    whatStops: [
      "Flagged automation (auto payouts, auto-approval) across all tenants",
      "Any feature whose kill-switch flag is flipped off",
    ],
    whatContinues: [
      "Manual operations — staff can still process payouts by hand",
      "Trading and everything not behind the flagged feature",
    ],
    runbook: "OPS-09 · flag rollback of the offending release",
    twoOperator: true,
  },
  {
    key: "maintenance_mode",
    title: "Maintenance Mode",
    icon: Wrench,
    severity: "medium",
    summary: "Trading continues; new purchases, sign-ups, and upgrades are unavailable.",
    whatStops: [
      "New purchases, plan upgrades, and tenant sign-ups",
      "Non-essential writes (profile edits, notification prefs)",
    ],
    whatContinues: [
      "Trading and open positions",
      "Existing sessions and read access",
      "Payout processing (unless combined with a relay pause)",
    ],
    runbook: "OPS-03 · scheduled maintenance",
    twoOperator: false,
  },
  {
    key: "platform_halt",
    title: "Platform Halt",
    icon: AlertOctagon,
    severity: "critical",
    summary:
      "LAST RESORT — halts all trading across every tenant. Two-operator approval and type-to-confirm HALT required.",
    whatStops: [
      "All trading across every tenant — no new orders, no closes via the platform",
      "Payouts, evaluations, and account transitions",
      "API access for all connected clients",
    ],
    whatContinues: [
      "Market data feeds (positions remain open at the broker)",
      "Console read access for incident response",
      "Out-of-band broker-side risk controls",
    ],
    runbook: "INC-01 · platform halt rung 3",
    twoOperator: true,
    confirmPhrase: "HALT",
  },
];

interface PendingAction {
  spec: ControlSpec;
  operation: "engage" | "release";
}

export function EmergencyControlsPage() {
  const {
    data: hydrated,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => true, { delayMs: 400 }), []);
  const { user, router, navigate } = usePlatform();
  const { controls, approvals, audit } = useConsoleStore();
  const killSwitches = useKillSwitches();
  const tenants = useTenants();

  const isPlatformHaltView = router.view === "platform-halt";
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnlyRole = roleProfile.accessLevel === "Read-only review";
  const canManageEmergency = !isReadOnlyRole && can("platform.emergency.manage", user);

  const [pending, setPending] = useState<PendingAction | null>(null);
  const [ladderOpen, setLadderOpen] = useState(true);
  const [highlightedControl, setHighlightedControl] = useState<string | null>(null);

  // Live cross-app blast-radius stores
  const globalBannersVersion = useSyncExternalStore(
    subscribeGlobalIncidents,
    getGlobalIncidentsVersion,
    () => 0,
  );
  const activeGlobalBannersCount = useMemo(() => {
    void globalBannersVersion;
    return readGlobalIncidentBanners().filter((b) => b.active).length;
  }, [globalBannersVersion]);

  const vaultVersion = useSyncExternalStore(
    subscribeMasterVault,
    getMasterVaultVersion,
    () => 0,
  );
  const trippedBreakersCount = useMemo(() => {
    void vaultVersion;
    return Object.values(readMasterVaultMap()).filter((v) => v.circuitBreakerTripped).length;
  }, [vaultVersion]);

  const firmTenants = useMemo(() => tenants.filter((t) => t.id !== "platform"), [tenants]);
  const totalTraders = useMemo(
    () => firmTenants.reduce((sum, t) => sum + getTenantTraders(t.id).length, 0),
    [firmTenants],
  );
  const engagedKillSwitches = useMemo(
    () => killSwitches.filter((k) => k.disabled),
    [killSwitches],
  );

  // Deep-link handling: ?control=<key> scrolls & highlights without redirecting away;
  // ?request=<id> jumps straight to the specific Approval Center request.
  const deepLinkControlKey = router.params.control ?? null;
  const deepLinkRequestId = router.params.request ?? null;
  useEffect(() => {
    if (deepLinkControlKey && CONTROLS.some((s) => s.key === deepLinkControlKey)) {
      setHighlightedControl(deepLinkControlKey);
      const timer = setTimeout(() => {
        const el = document.getElementById(`control-${deepLinkControlKey}`);
        el?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 450);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [deepLinkControlKey]);

  useEffect(() => {
    if (deepLinkRequestId) {
      navigate("approval-center", { request: deepLinkRequestId }, { replace: true });
    }
  }, [deepLinkRequestId, navigate]);

  const operator = { id: user.id, name: user.name };

  const pendingRequestFor = (key: ControlKey): ApprovalRequest | undefined =>
    approvals.find(
      (r) =>
        r.status === "pending_approval" &&
        (r.actionKey === `control.${key}` || r.actionKey === `control.${key}.engage`),
    );

  const execute = async (spec: ControlSpec, operation: "engage" | "release", reason: string) => {
    const value = operation === "engage" ? "engaged" : "normal";
    setControl(
      spec.key,
      value,
      operator,
      `${operation === "engage" ? "Engaged" : "Released"} "${spec.title}" — reason: ${reason}`,
    );
    toast({
      title: operation === "engage" ? `${spec.title} engaged` : `${spec.title} released`,
      description: `2FA verified · recorded in the audit trail.`,
    });
  };

  const handleReleaseModuleKillSwitch = (moduleId: string, moduleName: string) => {
    const res = toggleKillSwitch(moduleId, moduleName, false, operator);
    toast({ title: res.title, description: res.description });
  };

  const engagedCount = Object.values(controls).filter((c) => c === "engaged").length;
  const pendingCount = Object.values(controls).filter((c) => c === "pending_approval").length;
  const platformHaltSpec = CONTROLS.find((c) => c.key === "platform_halt")!;
  const narrowerControls = CONTROLS.filter((c) => c.key !== "platform_halt");
  const recentControlEvents = filterEmergencyAuditEvents(audit).slice(0, 8);
  const platformHaltState = controls.platform_halt;

  const renderControlCard = (spec: ControlSpec, options?: { spotlight?: boolean }) => {
    const state = controls[spec.key];
    const engaged = state === "engaged";
    const pendingApproval = state === "pending_approval";
    const pendingReq = pendingApproval ? pendingRequestFor(spec.key) : undefined;
    const isHighlighted = highlightedControl === spec.key;
    const Icon = spec.icon;
    const spotlight = options?.spotlight ?? false;

    return (
      <Card
        key={spec.key}
        id={`control-${spec.key}`}
        className={cn(
          "flex flex-col transition-shadow",
          engaged
            ? "border-destructive/70 bg-destructive/5"
            : pendingApproval
              ? "border-amber-500/60"
              : spec.severity === "critical"
                ? "border-destructive/35"
                : undefined,
          isHighlighted && "ring-2 ring-primary/70",
        )}
      >
        <CardHeader className={cn("pb-2", spotlight && "pb-3")}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Icon
                className={cn(
                  spotlight ? "h-5 w-5" : "h-4 w-4",
                  "shrink-0",
                  engaged || (spotlight && spec.severity === "critical")
                    ? "text-destructive"
                    : "text-muted-foreground",
                )}
              />
              <h2 className={cn(spotlight ? "text-base font-semibold" : "text-sm font-semibold")}>
                {spec.title}
              </h2>
              <Badge
                variant={
                  spec.severity === "critical"
                    ? "destructive"
                    : spec.severity === "high"
                      ? "default"
                      : "secondary"
                }
                className="text-[10px] capitalize"
              >
                {spec.severity}
              </Badge>
              {spec.twoOperator ? (
                <Badge variant="outline" className="text-[10px]">
                  2-operator
                </Badge>
              ) : null}
              {spec.confirmPhrase ? (
                <Badge variant="outline" className="font-mono text-[10px]">
                  Type {spec.confirmPhrase}
                </Badge>
              ) : null}
            </div>
            <StatusBadge
              tone={engaged ? "danger" : pendingApproval ? "warning" : "success"}
            >
              {engaged ? "Engaged" : pendingApproval ? "Pending approval" : "Normal"}
            </StatusBadge>
          </div>
          <p className="text-xs text-muted-foreground">{spec.summary}</p>
        </CardHeader>

        <CardContent className="flex flex-1 flex-col space-y-3">
          {spotlight ? (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-lg border bg-card/80 px-3 py-2">
                <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <Building2 className="h-3.5 w-3.5" /> Active firms
                </p>
                <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-foreground">
                  {firmTenants.length}
                </p>
              </div>
              <div className="rounded-lg border bg-card/80 px-3 py-2">
                <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <Users className="h-3.5 w-3.5" /> Tracked traders
                </p>
                <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-foreground">
                  {totalTraders}
                </p>
              </div>
              <div className="rounded-lg border bg-card/80 px-3 py-2">
                <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <Megaphone className="h-3.5 w-3.5" /> Live banners
                </p>
                <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-foreground">
                  {activeGlobalBannersCount}
                </p>
              </div>
              <div className="rounded-lg border bg-card/80 px-3 py-2">
                <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <ShieldAlert className="h-3.5 w-3.5" /> Tripped breakers
                </p>
                <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-foreground">
                  {trippedBreakersCount}
                </p>
              </div>
            </div>
          ) : null}

          {pendingApproval && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-500/40 bg-amber-50/70 px-3 py-2 dark:bg-amber-950/30">
              <div className="flex min-w-0 items-center gap-2">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-xs font-medium text-amber-800 dark:text-amber-200">
                      Approval in flight
                    </p>
                    {pendingReq ? (
                      <ApprovalCountdown
                        expiresAt={pendingReq.expiresAt}
                        status={pendingReq.status}
                      />
                    ) : null}
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {pendingReq
                      ? `Initiated by ${pendingReq.initiator.name} · awaiting peer 2FA approval`
                      : "Waiting for a peer operator to approve within 10 minutes"}
                  </p>
                </div>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-xs"
                onClick={() =>
                  navigate(
                    "approval-center",
                    pendingReq ? { request: pendingReq.id } : undefined,
                  )
                }
              >
                Open in Approval Center <ArrowRight className="ms-1 h-3 w-3" />
              </Button>
            </div>
          )}

          <div className="grid gap-2 sm:grid-cols-2">
            <div className="rounded-md border border-destructive/30 bg-destructive/5 p-2.5">
              <p className="text-xs font-semibold text-destructive">What stops</p>
              <ul className="mt-1.5 space-y-1 text-xs">
                {spec.whatStops.map((l) => (
                  <li key={l} className="flex gap-1.5">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-destructive" />
                    <span>{l}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-md border bg-muted/30 p-2.5">
              <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                What keeps running
              </p>
              <ul className="mt-1.5 space-y-1 text-xs">
                {spec.whatContinues.map((l) => (
                  <li key={l} className="flex gap-1.5">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-emerald-600" />
                    <span>{l}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div
            className={cn(
              "mt-auto flex gap-2.5 pt-1",
              isPlatformHaltView && !spotlight
                ? "flex-col items-start"
                : "flex-wrap items-center justify-between sm:flex-nowrap",
            )}
          >
            <p className="min-w-0 flex-1 font-mono text-[11px] leading-snug text-muted-foreground">
              {spec.runbook} · {firmTenants.length} firms / {totalTraders} traders
            </p>
            {!canManageEmergency ? (
              <span className="inline-flex shrink-0 items-center gap-1 rounded border px-2 py-1 text-[11px] text-muted-foreground">
                <Lock className="h-3 w-3" /> Requires emergency permission
              </span>
            ) : engaged ? (
              <Button
                size="sm"
                variant="outline"
                className="shrink-0 whitespace-nowrap"
                onClick={() => setPending({ spec, operation: "release" })}
              >
                Release with note
              </Button>
            ) : (
              <Button
                size="sm"
                variant={spec.severity === "critical" ? "destructive" : "default"}
                className="shrink-0 whitespace-nowrap"
                onClick={() => setPending({ spec, operation: "engage" })}
                disabled={pendingApproval}
              >
                {spotlight && spec.key === "platform_halt"
                  ? "Initiate Platform Halt"
                  : "Engage control"}
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    );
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
                  isPlatformHaltView
                    ? platformHaltState === "engaged"
                      ? "border-rose-600/40 bg-rose-600/15 text-rose-900 dark:border-rose-400/40 dark:text-rose-200"
                      : "border-rose-600/30 bg-rose-500/10 text-rose-900 dark:border-rose-400/30 dark:text-rose-300"
                    : engagedCount > 0
                      ? "border-rose-600/30 bg-rose-500/10 text-rose-900 dark:border-rose-400/30 dark:text-rose-300"
                      : pendingCount > 0
                        ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:text-amber-300"
                        : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    isPlatformHaltView
                      ? "bg-rose-600 dark:bg-rose-400"
                      : engagedCount > 0
                        ? "bg-rose-600 dark:bg-rose-400"
                        : pendingCount > 0
                          ? "bg-amber-600 dark:bg-amber-400"
                          : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {isPlatformHaltView
                  ? "Global Break-Glass · Tier 3 Nuclear"
                  : engagedCount > 0
                    ? `${engagedCount} control${engagedCount === 1 ? "" : "s"} engaged`
                    : pendingCount > 0
                      ? `${pendingCount} pending approval`
                      : "All systems normal"}
              </span>
              {!canManageEmergency ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                {isPlatformHaltView ? "Platform Halt" : "Emergency Controls"}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {isPlatformHaltView
                  ? "Last-resort global trading halt requiring type-to-confirm HALT, 2FA step-up, and second-operator approval. Review narrower controls below first."
                  : "Platform-wide break-glass controls with explicit impact previews, live blast-radius telemetry, 2FA verification, and two-operator approval."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate(isPlatformHaltView ? "emergency-controls" : "platform-halt")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <AlertOctagon className="h-3.5 w-3.5 text-destructive" />
              {isPlatformHaltView ? "All Emergency Controls" : "Platform Halt"}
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
            <Button
              size="sm"
              variant={pendingCount > 0 ? "default" : "outline"}
              onClick={() => navigate("approval-center")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              Approval Center{pendingCount > 0 ? ` (${pendingCount})` : ""}
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </header>

        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading emergency controls…"
        >
          {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
          <section
            aria-label="Emergency control posture"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Active Controls</span>
                <AlertOctagon
                  className={cn(
                    "h-4 w-4 shrink-0",
                    engagedCount > 0 ? "text-destructive" : "text-emerald-600 dark:text-emerald-400",
                  )}
                />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {engagedCount} / {CONTROLS.length}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {engagedCount === 0
                  ? "No break-glass controls engaged"
                  : `${engagedCount} platform control${engagedCount === 1 ? "" : "s"} active`}
              </p>
            </div>

            <button
              type="button"
              onClick={() => navigate("approval-center")}
              className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/50"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Pending Approvals</span>
                <Clock
                  className={cn(
                    "h-4 w-4 shrink-0",
                    pendingCount > 0 ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground",
                  )}
                />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {pendingCount}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Awaiting peer 2FA in Approval Center
              </p>
            </button>

            <button
              type="button"
              onClick={() => navigate("feature-flags")}
              className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/50"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Module Kill Switches</span>
                <Power
                  className={cn(
                    "h-4 w-4 shrink-0",
                    engagedKillSwitches.length > 0 ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground",
                  )}
                />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {engagedKillSwitches.length}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {engagedKillSwitches.length === 0
                  ? "All fleet modules operational"
                  : `${engagedKillSwitches.length} module${engagedKillSwitches.length === 1 ? "" : "s"} disabled fleet-wide`}
              </p>
            </button>

            <button
              type="button"
              onClick={() => navigate("incident-center")}
              className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/50"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Live Global Banners</span>
                <Megaphone
                  className={cn(
                    "h-4 w-4 shrink-0",
                    activeGlobalBannersCount > 0 ? "text-primary" : "text-muted-foreground",
                  )}
                />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {activeGlobalBannersCount}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {trippedBreakersCount > 0
                  ? `${trippedBreakersCount} provider breaker${trippedBreakersCount === 1 ? "" : "s"} tripped`
                  : "Synced to Prop Admin & Trader apps"}
              </p>
            </button>
          </section>

          {/* ══ ZONE 3: Conditional Spotlight Mode vs Standard 2×2 Grid ══ */}
          {isPlatformHaltView ? (
            <>
              {renderControlCard(platformHaltSpec, { spotlight: true })}

              <section className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-foreground">
                      Narrower Alternatives — Prefer Smallest Blast Radius
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Consider engaging one of these scoped controls before triggering a fleet-wide trading halt.
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 text-xs"
                    onClick={() => navigate("emergency-controls")}
                  >
                    Open full board <ArrowRight className="ms-1 h-3 w-3" />
                  </Button>
                </div>
                <div className="grid gap-4 lg:grid-cols-3">
                  {narrowerControls.map((spec) => renderControlCard(spec))}
                </div>
              </section>
            </>
          ) : (
            <>
              {/* Collapsible Escalation Ladder */}
              <div className="rounded-xl border border-border/80 bg-card px-4 py-3">
                <button
                  type="button"
                  onClick={() => setLadderOpen((v) => !v)}
                  className="flex w-full flex-wrap items-center justify-between gap-2 text-start"
                >
                  <span className="text-xs font-semibold text-foreground">
                    Escalation order — start with the narrowest control
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    Every engagement is audit-logged and reversible with a release note
                    {ladderOpen ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </span>
                </button>
                {ladderOpen ? (
                  <div className="mt-2.5 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    {[
                      { step: "1", title: "Account or Firm Action", desc: "Pause a single trader or firm first" },
                      { step: "2", title: "Maintenance Mode", desc: "Block new purchases; trading stays live" },
                      { step: "3", title: "Relay Pause / Kill-Switch", desc: "Halt automation or event relay (2-operator)" },
                      { step: "4", title: "Platform Halt", desc: "Last resort — stops all trading (2-operator)" },
                    ].map((item, idx) => (
                      <div
                        key={item.step}
                        className={
                          idx === 3
                            ? "rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2"
                            : "rounded-md border bg-muted/30 px-3 py-2"
                        }
                      >
                        <p className={idx === 3 ? "text-xs font-semibold text-destructive" : "text-xs font-semibold text-foreground"}>
                          {item.step}. {item.title}
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">{item.desc}</p>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                {CONTROLS.map((spec) => renderControlCard(spec))}
              </div>
            </>
          )}

          {/* ══ ZONE 4: Live Fleet Module Kill-Switches Strip ══ */}
          <Card className="border-border/80">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  Fleet Module Kill Switches ({engagedKillSwitches.length} disabled)
                </h2>
                <p className="text-xs text-muted-foreground">
                  Real-time module disables synced from Feature Flags &amp; Module Controls across all firms.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {trippedBreakersCount > 0 ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1 text-xs text-amber-800 dark:text-amber-300"
                    onClick={() => navigate("provider-registry")}
                  >
                    {trippedBreakersCount} Provider Breaker{trippedBreakersCount === 1 ? "" : "s"}
                    <ArrowRight className="h-3 w-3" />
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs"
                  onClick={() => navigate("feature-flags")}
                >
                  Manage in Feature Flags <ArrowRight className="ms-1 h-3 w-3" />
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {engagedKillSwitches.length === 0 ? (
                <div className="flex items-center gap-2.5 rounded-md border border-dashed px-4 py-4 text-xs text-muted-foreground">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>No fleet-wide module kill switches are currently engaged.</span>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {engagedKillSwitches.map((ks) => (
                    <div
                      key={ks.moduleId}
                      className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs"
                    >
                      <Power className="h-3.5 w-3.5 text-amber-700 dark:text-amber-300" />
                      <span className="font-semibold text-foreground">{ks.moduleName}</span>
                      <span className="font-mono text-[10px] text-muted-foreground">({ks.moduleId})</span>
                      {canManageEmergency ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-6 px-2 text-[11px]"
                          onClick={() => handleReleaseModuleKillSwitch(ks.moduleId, ks.moduleName)}
                        >
                          Release
                        </Button>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* ══ ZONE 5: Recent Emergency Control Audit Log ══ */}
          <Card className="border-border/80">
            <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  Recent emergency control activity
                </h2>
                <p className="text-xs text-muted-foreground">
                  Live audit trail of break-glass engagements, releases, and approval requests.
                </p>
              </div>
              <Button
                size="sm"
                variant="ghost"
                className="text-xs"
                onClick={() => navigate("platform-audit")}
              >
                Full audit log <ArrowRight className="ms-1 h-3.5 w-3.5" />
              </Button>
            </CardHeader>
            <CardContent>
              {recentControlEvents.length === 0 ? (
                <div className="flex items-center gap-2.5 rounded-md border border-dashed px-4 py-5 text-xs text-muted-foreground">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>
                    No emergency control transitions have been triggered in this session. All {CONTROLS.length} break-glass controls are normal.
                  </span>
                </div>
              ) : (
                <div className="divide-y rounded-md border">
                  {recentControlEvents.map((ev) => (
                    <div
                      key={ev.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-foreground">
                          {ev.detail ?? ev.action}
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {ev.actor} · <span className="font-mono">{ev.action}</span>
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <StatusBadge
                          tone={
                            ev.severity === "critical"
                              ? "danger"
                              : ev.severity === "warning"
                                ? "warning"
                                : "info"
                          }
                        >
                          {ev.severity}
                        </StatusBadge>
                        <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground tabular-nums">
                          <Clock className="h-3 w-3" />
                          {new Date(ev.at).toLocaleTimeString()}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </PageAsyncBoundary>
      </PageContent>

      <SensitiveActionDialog
        open={pending !== null}
        onOpenChange={(o) => { if (!o) setPending(null); }}
        actionKey={
          pending
            ? `control.${pending.spec.key}`
            : "control.unknown"
        }
        title={
          pending
            ? `${pending.operation === "engage" ? "Engage" : "Release"} ${pending.spec.title}`
            : ""
        }
        consequence={
          pending
            ? pending.operation === "engage"
              ? `Engaging ${pending.spec.title} takes effect platform-wide immediately after the approval (if any) is satisfied.`
              : `Releasing ${pending.spec.title} restores normal operation immediately after 2FA.`
            : ""
        }
        blastRadius={
          pending
            ? pending.operation === "engage"
              ? [
                  ...pending.spec.whatStops.map((l) => `Stops: ${l}`),
                  ...pending.spec.whatContinues.map((l) => `Continues: ${l}`),
                ]
              : [`Restores everything listed under "What stops" for ${pending.spec.title}.`]
            : undefined
        }
        beforeState={
          pending
            ? {
                control: pending.spec.key,
                state: controls[pending.spec.key],
                activeFirms: firmTenants.length,
                trackedTraders: totalTraders,
              }
            : undefined
        }
        afterState={
          pending
            ? {
                control: pending.spec.key,
                state: pending.operation === "engage" ? "engaged" : "normal",
                activeFirms: firmTenants.length,
                trackedTraders: totalTraders,
              }
            : undefined
        }
        confirmPhrase={pending?.operation === "engage" ? pending.spec.confirmPhrase : undefined}
        twoOperator={pending?.operation === "engage" ? pending.spec.twoOperator : false}
        requireReason
        detail={
          pending
            ? `${pending.spec.runbook} · reason recorded at execution`
            : undefined
        }
        onExecute={(reason) =>
          pending ? execute(pending.spec, pending.operation, reason) : undefined
        }
        onApprovalInitiated={(request) => {
          toast({
            title: "Approval requested",
            description: `${request.actionLabel} — waiting for a second operator (10-min window).`,
          });
        }}
      />
    </Page>
  );
}
