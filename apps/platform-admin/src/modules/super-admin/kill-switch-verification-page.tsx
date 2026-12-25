"use client";

/**
 * Kill-Switch Verification Loop — R10 PW-08.
 *
 * Captures a frozen pre-activation baseline (in-flight count, per-currency
 * liability, and per-tenant counts), displays live emergency kill-switch
 * posture, supports repeated re-verification with honest drain outcomes
 * (drained / draining / stalled / growing), and exports an audit JSON report.
 */
import { useEffect, useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageContent } from "@/components/platform/page";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "@/hooks/use-toast";
import { usePayouts } from "@/lib/platform/payout-store";
import { useTenants } from "@/lib/platform/tenant-store";
import { recordAudit, useConsoleStore } from "@/lib/platform/console-store";
import { useKillSwitches } from "@/lib/platform/module-kill-switch-store";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { cn } from "@/lib/utils";
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  DollarSign,
  Download,
  Lock,
  Power,
  RefreshCw,
  Search,
  Shield,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";

const IN_FLIGHT_STATUSES = ["pending", "approved", "processing", "on-hold"] as const;
const IN_FLIGHT_SET = new Set<string>(IN_FLIGHT_STATUSES);
const STORAGE_KEY = "pfaas:platform-admin:kill-switch-verification";

type DrainOutcome = "drained" | "draining" | "stalled" | "growing";

interface KillSwitchSnapshot {
  timestamp: string;
  inFlightCount: number;
  totalAmountByCurrency: Record<string, number>;
  byTenant: Record<string, number>;
}

interface DrainVerification {
  at: string;
  currentInFlight: number;
  reduction: number;
  reductionPct: number;
  outcome: DrainOutcome;
}

interface StoredVerificationState {
  snapshot: KillSwitchSnapshot | null;
  lastVerification: DrainVerification | null;
}

function loadVerificationState(): StoredVerificationState {
  if (typeof window === "undefined") return { snapshot: null, lastVerification: null };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { snapshot: null, lastVerification: null };
    const parsed = JSON.parse(raw) as {
      snapshot?: Partial<KillSwitchSnapshot> & { liabilityByCurrency?: Record<string, number> };
      lastVerification?: DrainVerification | null;
      drainComplete?: boolean;
    };
    const snap = parsed?.snapshot?.timestamp
      ? {
          timestamp: parsed.snapshot.timestamp,
          inFlightCount: parsed.snapshot.inFlightCount ?? 0,
          totalAmountByCurrency:
            parsed.snapshot.totalAmountByCurrency ??
            parsed.snapshot.liabilityByCurrency ??
            {},
          byTenant: parsed.snapshot.byTenant ?? {},
        }
      : null;
    return {
      snapshot: snap,
      lastVerification: parsed?.lastVerification ?? null,
    };
  } catch {
    return { snapshot: null, lastVerification: null };
  }
}

function payoutStatusTone(status: string) {
  if (status === "processing") return "info" as const;
  if (status === "on-hold") return "danger" as const;
  if (status === "approved") return "success" as const;
  return "warning" as const;
}

export function KillSwitchVerificationPage() {
  const { navigate, user } = usePlatform();
  const payouts = usePayouts();
  const tenants = useTenants();
  const { controls } = useConsoleStore();
  const moduleKillSwitches = useKillSwitches();

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnlyRole = roleProfile.accessLevel === "Read-only review";
  const canVerify =
    !isReadOnlyRole &&
    can(["platform.emergency.manage", "payout.read", "payout.*"], user);

  const tenantMap = useMemo(
    () => new Map(tenants.map((t) => [t.id, t.name] as const)),
    [tenants],
  );

  const inFlight = useMemo(
    () => payouts.filter((p) => IN_FLIGHT_SET.has(p.status)),
    [payouts],
  );

  const currentExposureByCurrency = useMemo(() => {
    const byCurrency: Record<string, number> = {};
    for (const p of inFlight) {
      byCurrency[p.currency] = (byCurrency[p.currency] || 0) + p.amount;
    }
    return byCurrency;
  }, [inFlight]);

  const primaryExposureLabel = useMemo(() => {
    const entries = Object.entries(currentExposureByCurrency);
    if (entries.length === 0) return "$0";
    return entries.map(([cur, amt]) => formatCurrency(amt, cur)).join(" · ");
  }, [currentExposureByCurrency]);

  const [snapshot, setSnapshot] = useState<KillSwitchSnapshot | null>(null);
  const [lastVerification, setLastVerification] = useState<DrainVerification | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | (typeof IN_FLIGHT_STATUSES)[number]>("all");

  // Hydrate persisted state post-mount so SSR and initial client render match.
  useEffect(() => {
    const loaded = loadVerificationState();
    setSnapshot(loaded.snapshot);
    setLastVerification(loaded.lastVerification);
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated || typeof window === "undefined") return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ snapshot, lastVerification }));
    } catch {
      /* ignore quota */
    }
  }, [hydrated, snapshot, lastVerification]);

  const currentInFlight = inFlight.length;
  const liveDelta = snapshot ? snapshot.inFlightCount - currentInFlight : 0;

  const engagedEmergencyControls = [
    controls.relay_pause === "engaged" ? "Relay Pause" : null,
    controls.flag_kill_switches === "engaged" ? "Feature / Kill Switches" : null,
    controls.platform_halt === "engaged" ? "Platform Halt" : null,
  ].filter(Boolean) as string[];
  const disabledModulesCount = moduleKillSwitches.filter((k) => k.disabled).length;
  const totalEngagedSwitches = engagedEmergencyControls.length + disabledModulesCount;

  const filteredInFlight = useMemo(() => {
    const q = query.trim().toLowerCase();
    return inFlight.filter((p) => {
      if (statusFilter !== "all" && p.status !== statusFilter) return false;
      if (!q) return true;
      const tName = tenantMap.get(p.tenantId) ?? p.tenantName ?? p.tenantId;
      return (
        p.reference.toLowerCase().includes(q) ||
        p.traderName.toLowerCase().includes(q) ||
        tName.toLowerCase().includes(q) ||
        p.method.toLowerCase().includes(q)
      );
    });
  }, [inFlight, statusFilter, query, tenantMap]);

  const allCurrencies = useMemo(() => {
    const set = new Set<string>([
      ...Object.keys(snapshot?.totalAmountByCurrency ?? {}),
      ...Object.keys(currentExposureByCurrency),
    ]);
    return Array.from(set).sort();
  }, [snapshot, currentExposureByCurrency]);

  const handleSnapshot = () => {
    const byTenant: Record<string, number> = {};
    for (const p of inFlight) {
      const label = tenantMap.get(p.tenantId) ?? p.tenantName ?? p.tenantId;
      byTenant[label] = (byTenant[label] || 0) + 1;
    }
    const nextSnap: KillSwitchSnapshot = {
      timestamp: new Date().toISOString(),
      inFlightCount: inFlight.length,
      totalAmountByCurrency: { ...currentExposureByCurrency },
      byTenant,
    };
    setSnapshot(nextSnap);
    setLastVerification(null);
    recordAudit({
      actor: user.name,
      action: "kill_switch.snapshot_captured",
      target: "in-flight-payouts",
      severity: "info",
      detail: `Captured baseline snapshot: ${inFlight.length} in-flight payout(s) across ${Object.keys(byTenant).length} firm(s).`,
    });
    toast({
      title: "Baseline snapshot captured",
      description: `${inFlight.length} in-flight payout(s) frozen for drain comparison.`,
    });
  };

  const handleVerify = () => {
    if (!snapshot) {
      toast({
        title: "No snapshot",
        description: "Capture a baseline snapshot before verifying drain.",
        variant: "destructive",
      });
      return;
    }
    const reduction = snapshot.inFlightCount - currentInFlight;
    const reductionPct =
      snapshot.inFlightCount > 0 ? Math.round((reduction / snapshot.inFlightCount) * 100) : currentInFlight === 0 ? 100 : -100;
    const outcome: DrainOutcome =
      currentInFlight === 0
        ? "drained"
        : reduction > 0
          ? "draining"
          : reduction === 0
            ? "stalled"
            : "growing";

    const verification: DrainVerification = {
      at: new Date().toISOString(),
      currentInFlight,
      reduction,
      reductionPct,
      outcome,
    };
    setLastVerification(verification);
    recordAudit({
      actor: user.name,
      action: "kill_switch.drain_verified",
      target: "in-flight-payouts",
      severity: outcome === "growing" ? "critical" : outcome === "stalled" ? "warning" : "info",
      detail: `Drain check (${outcome}): ${snapshot.inFlightCount} → ${currentInFlight} (${reduction >= 0 ? `-${reduction}` : `+${Math.abs(reduction)}`}, ${reductionPct}%).`,
    });
    toast({
      title:
        outcome === "drained"
          ? "Queue fully drained"
          : outcome === "draining"
            ? "Drain progressing"
            : outcome === "stalled"
              ? "Drain stalled — no reduction"
              : "Queue growing — inspect kill switch",
      description: `In-flight payouts moved from ${snapshot.inFlightCount} to ${currentInFlight}.`,
      variant: outcome === "growing" ? "destructive" : "default",
    });
  };

  const handleExportDrainReport = () => {
    if (!snapshot) return;
    const report = {
      generatedAt: new Date().toISOString(),
      operator: user.name,
      snapshotTimestamp: snapshot.timestamp,
      baselineInFlight: snapshot.inFlightCount,
      baselineByTenant: snapshot.byTenant,
      baselineCurrencyExposure: snapshot.totalAmountByCurrency,
      currentInFlight,
      currentCurrencyExposure: currentExposureByCurrency,
      drainedCount: snapshot.inFlightCount - currentInFlight,
      engagedEmergencyControls,
      disabledModulesCount,
      lastVerification,
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `kill-switch-drain-report-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    recordAudit({
      actor: user.name,
      action: "kill_switch.report_exported",
      target: "drain-report",
      severity: "info",
      detail: `Exported kill-switch drain verification report (${snapshot.inFlightCount} → ${currentInFlight}).`,
    });
    toast({ title: "Drain report exported", description: "Audit JSON report downloaded." });
  };

  const handleClearSnapshot = () => {
    setSnapshot(null);
    setLastVerification(null);
    setClearConfirmOpen(false);
  };

  const progressPct = snapshot
    ? snapshot.inFlightCount === 0
      ? currentInFlight === 0
        ? 100
        : 0
      : Math.max(0, Math.min(100, Math.round(((snapshot.inFlightCount - currentInFlight) / snapshot.inFlightCount) * 100)))
    : 0;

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
                  totalEngagedSwitches > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : currentInFlight === 0
                      ? "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
                      : "border-border bg-muted text-foreground",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    totalEngagedSwitches > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : currentInFlight === 0
                        ? "bg-emerald-600 dark:bg-emerald-400"
                        : "bg-foreground/60",
                  )}
                />
                {totalEngagedSwitches > 0
                  ? `${totalEngagedSwitches} kill switch${totalEngagedSwitches === 1 ? "" : "es"} engaged`
                  : currentInFlight === 0
                    ? "Queue drained"
                    : "Monitoring live queue"}
              </span>
              {!canVerify ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Kill-Switch Verification
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Capture a frozen pre-activation baseline and repeatedly verify that emergency switches actually drain in-flight payout exposure.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("emergency-controls")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <AlertOctagon className="h-3.5 w-3.5 text-destructive" />
              Emergency Controls
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate("payout-compliance-hold")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              Compliance Hold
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
            {snapshot ? (
              <Button
                size="sm"
                onClick={handleExportDrainReport}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Export Report
              </Button>
            ) : null}
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Kill-switch verification metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">In-Flight Queue</span>
              <Clock className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {currentInFlight}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {snapshot
                ? `Baseline: ${snapshot.inFlightCount} (${liveDelta >= 0 ? `-${liveDelta}` : `+${Math.abs(liveDelta)}`})`
                : "Capture snapshot to track drain"}
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Live Exposure</span>
              <DollarSign className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            {Object.keys(currentExposureByCurrency).length <= 1 ? (
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {primaryExposureLabel}
              </p>
            ) : (
              <div className="mt-2.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 font-mono text-base font-semibold tracking-tight tabular-nums text-foreground">
                {Object.entries(currentExposureByCurrency).map(([cur, amt]) => (
                  <span key={cur}>{formatCurrency(amt, cur)}</span>
                ))}
              </div>
            )}
            <p className="mt-1 text-[11px] text-muted-foreground">
              Pending, approved, processing &amp; held
            </p>
          </div>

          <button
            type="button"
            onClick={() => navigate("emergency-controls")}
            className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-sfc-low/50"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Engaged Kill Switches</span>
              <Power
                className={cn(
                  "h-4 w-4 shrink-0",
                  totalEngagedSwitches > 0 ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {totalEngagedSwitches}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {engagedEmergencyControls.length > 0
                ? engagedEmergencyControls.join(", ")
                : disabledModulesCount > 0
                  ? `${disabledModulesCount} fleet module(s) disabled`
                  : "All global switches normal"}
            </p>
          </button>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Drain Status</span>
              <Shield className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 text-lg font-semibold tracking-tight text-foreground capitalize">
              {lastVerification ? lastVerification.outcome : snapshot ? "Snapshot active" : "Idle"}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {lastVerification
                ? `Last check ${new Date(lastVerification.at).toLocaleTimeString()}`
                : "No verification check yet"}
            </p>
          </div>
        </section>

        {/* ══ ZONE 3: Snapshot & Re-Verification Workspace ══ */}
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="border-border/80">
            <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2 pb-3">
              <div>
                <CardTitle className="text-base">Pre-Activation Baseline Snapshot</CardTitle>
                <CardDescription className="text-xs">
                  Frozen counts and per-currency exposure captured prior to engaging kill switches.
                </CardDescription>
              </div>
              {canVerify ? (
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" onClick={handleSnapshot} disabled={Boolean(snapshot)}>
                    <Clock className="me-1.5 h-3.5 w-3.5" />
                    Snapshot In-Flight
                  </Button>
                  {snapshot ? (
                    <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => setClearConfirmOpen(true)}>
                      <Trash2 className="me-1 h-3.5 w-3.5" />
                      Clear
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-3">
              {snapshot ? (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-lg border bg-muted/40 p-3">
                      <p className="text-[11px] text-muted-foreground">Captured at</p>
                      <p className="mt-1 font-mono text-xs text-foreground">
                        {new Date(snapshot.timestamp).toLocaleString()}
                      </p>
                    </div>
                    <div className="rounded-lg border bg-muted/40 p-3">
                      <p className="text-[11px] text-muted-foreground">Baseline in-flight</p>
                      <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-foreground">
                        {snapshot.inFlightCount}
                      </p>
                    </div>
                  </div>

                  <div className="rounded-lg border bg-muted/30 p-3">
                    <p className="text-[11px] font-medium text-muted-foreground">
                      Frozen per-tenant distribution (at capture)
                    </p>
                    {Object.keys(snapshot.byTenant).length === 0 ? (
                      <p className="mt-1.5 text-xs text-muted-foreground">No active firms in baseline snapshot.</p>
                    ) : (
                      <div className="mt-1.5 space-y-1 text-xs">
                        {Object.entries(snapshot.byTenant).map(([tenantLabel, count]) => (
                          <div key={tenantLabel} className="flex items-center justify-between">
                            <span className="text-foreground">{tenantLabel}</span>
                            <span className="font-mono tabular-nums text-muted-foreground">{count}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="rounded-lg border border-dashed px-4 py-10 text-center text-xs text-muted-foreground">
                  No baseline snapshot captured yet. Click <span className="font-medium text-foreground">Snapshot In-Flight</span> before engaging a payout or relay kill switch.
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="border-border/80">
            <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2 pb-3">
              <div>
                <CardTitle className="text-base">Post-Activation Drain Verification</CardTitle>
                <CardDescription className="text-xs">
                  Compare live in-flight payouts against your baseline as many times as needed.
                </CardDescription>
              </div>
              {canVerify ? (
                <Button
                  size="sm"
                  variant={snapshot ? "default" : "outline"}
                  onClick={handleVerify}
                  disabled={!snapshot}
                >
                  <RefreshCw className="me-1.5 h-3.5 w-3.5" />
                  {lastVerification ? "Re-Verify Drain" : "Verify Drain"}
                </Button>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-[11px] text-muted-foreground">Baseline</p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-foreground">
                    {snapshot ? snapshot.inFlightCount : "—"}
                  </p>
                </div>
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-[11px] text-muted-foreground">Current</p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-foreground">
                    {currentInFlight}
                  </p>
                </div>
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-[11px] text-muted-foreground">Delta</p>
                  <p
                    className={cn(
                      "mt-1 font-mono text-lg font-semibold tabular-nums",
                      !snapshot
                        ? "text-muted-foreground"
                        : liveDelta > 0
                          ? "text-emerald-700 dark:text-emerald-400"
                          : liveDelta < 0
                            ? "text-rose-700 dark:text-rose-400"
                            : "text-amber-700 dark:text-amber-400",
                    )}
                  >
                    {snapshot ? (liveDelta >= 0 ? `-${liveDelta}` : `+${Math.abs(liveDelta)}`) : "—"}
                  </p>
                </div>
              </div>

              {snapshot ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>Drain progress</span>
                    <span className="font-mono tabular-nums">{progressPct}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className={cn(
                        "h-full transition-all",
                        currentInFlight === 0
                          ? "bg-emerald-600"
                          : liveDelta > 0
                            ? "bg-sky-600"
                            : "bg-amber-500",
                      )}
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>
              ) : null}

              {allCurrencies.length > 0 && snapshot ? (
                <div className="rounded-lg border bg-muted/20 p-2.5 text-xs">
                  <p className="mb-1.5 text-[11px] font-medium text-muted-foreground">
                    Currency exposure delta
                  </p>
                  <div className="space-y-1">
                    {allCurrencies.map((cur) => {
                      const base = snapshot.totalAmountByCurrency[cur] ?? 0;
                      const curr = currentExposureByCurrency[cur] ?? 0;
                      const delta = base - curr;
                      return (
                        <div key={cur} className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] tabular-nums">
                          <span className="font-semibold text-foreground">{cur}</span>
                          <span className="text-muted-foreground">
                            {formatCurrency(base, cur)} → {formatCurrency(curr, cur)}
                          </span>
                          <span className={delta > 0 ? "text-emerald-700 dark:text-emerald-400" : delta < 0 ? "text-rose-700 dark:text-rose-400" : "text-muted-foreground"}>
                            {delta >= 0 ? `-${formatCurrency(delta, cur)}` : `+${formatCurrency(Math.abs(delta), cur)}`}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {lastVerification && snapshot ? (
                <div
                  className={cn(
                    "rounded-lg border p-3.5 text-xs",
                    lastVerification.outcome === "drained" || lastVerification.outcome === "draining"
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-950 dark:text-emerald-100"
                      : lastVerification.outcome === "stalled"
                        ? "border-amber-500/45 bg-amber-500/10 text-amber-950 dark:text-amber-100"
                        : "border-rose-500/45 bg-rose-500/10 text-rose-950 dark:text-rose-100",
                  )}
                >
                  <div className="flex items-center gap-2 font-semibold">
                    {lastVerification.outcome === "drained" || lastVerification.outcome === "draining" ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                    )}
                    <span>
                      {lastVerification.outcome === "drained"
                        ? "Queue Drained (0 in-flight)"
                        : lastVerification.outcome === "draining"
                          ? "Drain Progressing"
                          : lastVerification.outcome === "stalled"
                            ? "Drain Stalled — Escalate"
                            : "Queue Growing — Check Kill Switch"}
                    </span>
                  </div>
                  <p className="mt-1 opacity-90">
                    Baseline {snapshot.inFlightCount} → {lastVerification.currentInFlight} ({lastVerification.reductionPct}% reduction). Checked at {new Date(lastVerification.at).toLocaleTimeString()}.
                  </p>
                  {lastVerification.outcome === "stalled" || lastVerification.outcome === "growing" ? (
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => navigate("payout-compliance-hold")}>
                        Escalate to Compliance Hold <ArrowRight className="ms-1 h-3 w-3" />
                      </Button>
                      <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => navigate("emergency-controls")}>
                        Inspect Kill Switches
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </CardContent>
          </Card>
        </div>

        {/* ══ ZONE 4: Live Filterable In-Flight Payouts Table ══ */}
        <Card className="border-border/80">
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base">In-Flight Payouts (Live)</CardTitle>
              <CardDescription className="text-xs">
                Click any row to open full payout inspection &amp; hold controls.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute start-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search reference, firm, trader…"
                  className="h-8 ps-8 pe-8 text-xs"
                />
                {query ? (
                  <button
                    type="button"
                    aria-label="Clear payout search"
                    onClick={() => setQuery("")}
                    className="absolute end-2 top-2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {(["all", ...IN_FLIGHT_STATUSES] as const).map((st) => (
                  <Button
                    key={st}
                    size="sm"
                    variant={statusFilter === st ? "default" : "outline"}
                    className="h-7 px-2.5 text-xs capitalize"
                    onClick={() => setStatusFilter(st)}
                  >
                    {st}
                  </Button>
                ))}
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {filteredInFlight.length === 0 ? (
              <div className="rounded-lg border border-dashed py-10 text-center text-xs text-muted-foreground">
                {inFlight.length === 0
                  ? "No in-flight payouts — queue is completely drained."
                  : "No in-flight payouts match your filter."}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Reference</TableHead>
                      <TableHead>Tenant</TableHead>
                      <TableHead>Trader</TableHead>
                      <TableHead>Method</TableHead>
                      <TableHead className="text-end">Amount</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredInFlight.map((p) => (
                      <TableRow
                        key={p.id}
                        className="cursor-pointer hover:bg-muted/40"
                        onClick={() => navigate("payout-detail", { payoutId: p.id })}
                      >
                        <TableCell className="font-mono text-xs">{p.reference}</TableCell>
                        <TableCell className="font-medium">{tenantMap.get(p.tenantId) ?? p.tenantName ?? p.tenantId}</TableCell>
                        <TableCell>{p.traderName}</TableCell>
                        <TableCell className="capitalize text-muted-foreground">{p.method}</TableCell>
                        <TableCell className="text-end font-mono text-xs tabular-nums">
                          {formatCurrency(p.amount, p.currency)}
                        </TableCell>
                        <TableCell>
                          <StatusBadge tone={payoutStatusTone(p.status)}>{p.status}</StatusBadge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </PageContent>

      <AlertDialog open={clearConfirmOpen} onOpenChange={setClearConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Clear Drain Snapshot?</AlertDialogTitle>
            <AlertDialogDescription>
              Discards the captured baseline snapshot and verification history. Export the JSON audit report first if needed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep Snapshot</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleClearSnapshot}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Clear Snapshot
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}
