"use client";

/**
 * Feature Flags — research item #31 + R9 W6 UC-P1.
 *
 * Registry of global/tenant/environment toggles, kill switches (2FA + maker-checker)
 * and change history. Every flip runs through `lib/platform/feature-flags-store`:
 * the change persists under `pfaas:platform-admin:feature-flags`, writes a
 * Platform Audit Log row and emits a lifecycle event — the "Change history" panel
 * below is the named consumer of those events.
 *
 * UC-P1 — before any flip the confirm dialog shows the blast radius
 * computed from the tenant-store ("affects N tenants · M accounts") and
 * lists the affected tenants; global flags stage the rollout 0 / 25 /
 * 50 / 100 % with a per-stage audit and an auto-rollback criterion.
 */

import { useState } from "react";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { Page, PageContent } from "@/components/platform/page";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { StatusBadge } from "@/components/platform/status";
import {
  Flag,
  ToggleLeft,
  ToggleRight,
  AlertTriangle,
  History,
  Rocket,
  Undo2,
  Pencil,
  Download,
  Lock,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { usePlatform } from "@/lib/platform/platform-context";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import { useLifecycleLog } from "@pfaas/lifecycle";
import {
  useFeatureFlags,
  blastRadiusFor,
  setFlagEnabled,
  advanceRollout,
  rollbackRollout,
  setRolloutCriterion,
  ROLLOUT_STAGES,
  type RolloutStage,
} from "@/lib/platform/feature-flags-store";
import { useConsoleStore } from "@/lib/platform/console-store";

const scopeTone = (s: string) =>
  s === "global" ? "info" : s === "tenant-override" ? "warning" : "muted";

type DialogMode = "flip" | "stage" | "rollback" | "criterion";

interface ConfirmState {
  flagId: string;
  mode: DialogMode;
  /** Initial target stage when opening `stage` mode. */
  stage?: RolloutStage;
}

interface PendingSensitiveState {
  actionKey: "feature_flag.toggle" | "feature_flag.advance" | "feature_flag.rollback";
  title: string;
  consequence: string;
  blastRadius: string[];
  twoOperator: boolean;
  confirmPhrase?: string;
  approvalPayload: Record<string, unknown>;
  beforeState: Record<string, unknown>;
  afterState: Record<string, unknown>;
  execute: (reason: string) => void;
}

/* ------------------------------------------------------------------ */
/* Change history — named consumer of the flag lifecycle events        */
/* ------------------------------------------------------------------ */

function historyLine(e: { name: string; payload?: Record<string, unknown>; at: string; actor: string }): string {
  const p = e.payload ?? {};
  if (e.name === "feature-flag.rollout-stage")
    return `Rollout ${String(p.from ?? 0)}% to ${String(p.to ?? 0)}% · affects ${String(p.affectedTenants ?? 0)} tenant(s)`;
  if (e.name === "feature-flag.rollout-rollback")
    return `Rolled back ${String(p.from ?? 0)}% to ${String(p.to ?? 0)}%${p.reason ? ` · ${String(p.reason)}` : ""}`;
  if (p.change === "criterion") return `Rollback criterion updated to "${String(p.criterion ?? "")}"`;
  return `${p.enabled ? "Enabled" : "Disabled"}${p.stage != null && p.enabled ? ` · rollout ${String(p.stage)}%` : ""} · affects ${String(p.affectedTenants ?? 0)} tenant(s), ${String(p.affectedAccounts ?? 0)} account(s)`;
}

function ChangeHistory({ events }: { events: ReturnType<typeof useLifecycleLog> }) {
  const rows = events.filter((e) => e.entity.kind === "flag").slice(-8).reverse();
  return (
    <Card>
      <CardContent className="p-4">
        <div className="mb-3 flex items-center gap-2">
          <History className="h-4 w-4 text-muted-foreground" aria-hidden />
          <div>
            <p className="text-sm font-semibold">Change history</p>
            <p className="text-[11px] text-muted-foreground">
              Every flip, stage advance and rollback — projected from the shared lifecycle log
              (the named consumer of <code>feature-flag.*</code> events) plus the Platform Audit
              Log row.
            </p>
          </div>
        </div>
        {rows.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No flag changes recorded yet — flip a flag to see the trail here.
          </p>
        ) : (
          <ul className="divide-y divide-border/60">
            {rows.map((e) => (
              <li key={e.id} className="flex items-start justify-between gap-3 py-2 text-xs">
                <div className="min-w-0">
                  <p className="truncate font-medium">{historyLine(e)}</p>
                  <p className="text-muted-foreground">
                    {e.name} · by {e.actor} · entity <code>{e.entity.id}</code>
                  </p>
                </div>
                <span className="shrink-0 tabular-nums text-muted-foreground">
                  {new Date(e.at).toLocaleString()}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export function FeatureFlagsPage() {
  const {
    data: hydrated,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => true, { delayMs: 400 }), []);
  const flags = useFeatureFlags();
  const events = useLifecycleLog();
  const { user, navigate } = usePlatform();
  const actor = user?.name ?? "Platform operator";
  const isReadOnly = getRoleWorkspaceProfile(user).accessLevel === "Read-only review";
  const consoleControls = useConsoleStore().controls;
  const killSwitchControl = consoleControls.flag_kill_switches;

  const [pendingAction, setPendingAction] = useState<PendingSensitiveState | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [stageDraft, setStageDraft] = useState<RolloutStage>(100);
  const [criterionDraft, setCriterionDraft] = useState("");
  const [reasonDraft, setReasonDraft] = useState("");
  const [tenantDraft, setTenantDraft] = useState<string[]>([]);

  const flag = confirm ? flags.find((f) => f.id === confirm.flagId) ?? null : null;
  const radius = flag
    ? blastRadiusFor(
        flag,
        confirm?.mode === "flip" && flag.scope === "tenant-override" ? tenantDraft : undefined,
      )
    : null;

  const openConfirm = (f: (typeof flags)[number], mode: DialogMode, stage?: RolloutStage) => {
    if (isReadOnly) return;
    setStageDraft(stage ?? nextStage(f));
    setCriterionDraft(f.rollout?.criterion ?? "");
    setReasonDraft("");
    if (f.scope === "tenant-override") {
      setTenantDraft(
        f.enabled
          ? blastRadiusFor(f).tenants.map((t) => t.id)
          : [],
      );
    }
    setConfirm({ flagId: f.id, mode, stage });
  };

  const closeConfirm = () => setConfirm(null);

  const openKillSwitchGate = (f: (typeof flags)[number]) => {
    if (isReadOnly) return;
    const r = blastRadiusFor(f);
    const nextEnabled = !f.enabled;
    setPendingAction({
      actionKey: "feature_flag.toggle",
      title: `Kill switch: ${nextEnabled ? "Enable" : "Disable"} ${f.name}`,
      consequence:
        "Kill switches impact ALL live tenants and active trading accounts. Submits a two-operator approval request after 2FA verification.",
      blastRadius: [
        `${r.tenants.length} tenant(s) · ${r.accounts.toLocaleString()} account(s)`,
        ...r.tenants.slice(0, 5).map((t) => `${t.name} (${t.plan})`),
        ...(r.tenants.length > 5 ? [`+${r.tenants.length - 5} more tenant(s)`] : []),
      ],
      twoOperator: true,
      confirmPhrase: "ENABLE 2FA",
      approvalPayload: { flagId: f.id, enabled: nextEnabled, stage: 100 },
      beforeState: { flag: f.name, enabled: f.enabled, scope: f.scope },
      afterState: { flag: f.name, enabled: nextEnabled, scope: f.scope },
      execute: (reason) => {
        setFlagEnabled(f.id, nextEnabled, { actor, reason, stage: 100 });
        toast({
          title: `${f.name} ${nextEnabled ? "enabled" : "disabled"}`,
          description: `Kill switch updated — affects ${r.tenants.length} tenant(s), ${r.accounts.toLocaleString()} account(s).`,
          variant: nextEnabled ? "destructive" : "default",
        });
      },
    });
  };

  const submitConfirm = () => {
    if (!flag || !confirm || isReadOnly) return;
    const reason = reasonDraft.trim();

    if (confirm.mode === "criterion") {
      setRolloutCriterion(flag.id, criterionDraft, { actor });
      toast({ title: "Rollback criterion saved", description: criterionDraft || "Cleared." });
      closeConfirm();
      return;
    }

    if (confirm.mode === "rollback" && !reason) {
      toast({
        title: "Reason required",
        description: "A rollback must say why it was pulled back.",
        variant: "destructive",
      });
      return;
    }

    const r = blastRadiusFor(
      flag,
      confirm.mode === "flip" && flag.scope === "tenant-override" ? tenantDraft : undefined,
    );
    const blastList = [
      `${r.tenants.length} tenant(s) · ${r.accounts.toLocaleString()} account(s)`,
      ...r.tenants.slice(0, 5).map((t) => `${t.name} (${t.plan})`),
      ...(r.tenants.length > 5 ? [`+${r.tenants.length - 5} more tenant(s)`] : []),
    ];

    // Close config dialog BEFORE opening SensitiveActionDialog (never nest dialogs)
    closeConfirm();

    if (confirm.mode === "flip") {
      const nextEnabled = !flag.enabled;
      const targetStage: RolloutStage = flag.scope === "global" ? stageDraft : 100;
      const isGlobalDestructive = flag.scope === "global" && (!nextEnabled || targetStage === 100);
      setPendingAction({
        actionKey: "feature_flag.toggle",
        title: `${nextEnabled ? "Enable" : "Disable"} ${flag.name}`,
        consequence: isGlobalDestructive
          ? `Global flag change affecting ${r.tenants.length} live tenant(s). Submits for two-operator approval after 2FA.`
          : `Updates ${flag.name} (${flag.scope}) and records the change in the audit trail.`,
        blastRadius: blastList,
        twoOperator: Boolean(flag.isKillSwitch),
        approvalPayload: {
          flagId: flag.id,
          enabled: nextEnabled,
          stage: targetStage,
          criterion: criterionDraft,
          tenantIds: flag.scope === "tenant-override" ? tenantDraft : undefined,
        },
        beforeState: {
          flag: flag.id,
          enabled: flag.enabled,
          stage: flag.rollout?.stage ?? (flag.enabled ? 100 : 0),
        },
        afterState: {
          flag: flag.id,
          enabled: nextEnabled,
          stage: nextEnabled ? targetStage : 0,
        },
        execute: (execReason) => {
          setFlagEnabled(flag.id, nextEnabled, {
            actor,
            stage: targetStage,
            criterion: criterionDraft,
            reason: execReason || reason,
            tenantIds: flag.scope === "tenant-override" ? tenantDraft : undefined,
          });
          toast({
            title: `${flag.name} ${nextEnabled ? "enabled" : "disabled"}`,
            description: `Affects ${r.tenants.length} tenant(s) · ${r.accounts.toLocaleString()} account(s)${flag.scope === "global" ? ` · rollout ${targetStage}%` : ""}. Persisted & audited.`,
          });
        },
      });
    } else if (confirm.mode === "stage") {
      // Fixed: always read `stageDraft` (not stale `confirm.stage`)
      const targetStage = stageDraft;
      setPendingAction({
        actionKey: "feature_flag.advance",
        title: `Advance ${flag.name} rollout to ${targetStage}%`,
        consequence: `Expands staged rollout of ${flag.name} from ${flag.rollout?.stage ?? 0}% to ${targetStage}% of live tenants.`,
        blastRadius: blastList,
        twoOperator: false,
        approvalPayload: { flagId: flag.id, pct: targetStage, criterion: criterionDraft },
        beforeState: {
          flag: flag.id,
          stage: flag.rollout?.stage ?? 0,
          criterion: flag.rollout?.criterion ?? "",
        },
        afterState: {
          flag: flag.id,
          stage: targetStage,
          criterion: criterionDraft || flag.rollout?.criterion || "",
        },
        execute: (execReason) => {
          advanceRollout(flag.id, targetStage, {
            actor,
            criterion: criterionDraft,
            reason: execReason || reason,
          });
          toast({
            title: `Rollout advanced to ${targetStage}%`,
            description: `Affects ${r.tenants.length} tenant(s) · ${r.accounts.toLocaleString()} account(s). Stage audited.`,
          });
        },
      });
    } else if (confirm.mode === "rollback") {
      const fromStage = flag.rollout?.stage ?? 100;
      const idx = ROLLOUT_STAGES.indexOf(fromStage);
      const backTo: RolloutStage = ROLLOUT_STAGES[Math.max(0, idx - 1)];
      setPendingAction({
        actionKey: "feature_flag.rollback",
        title: `Roll back ${flag.name} (${fromStage}% to ${backTo}%)`,
        consequence: `Pulls back rollout of ${flag.name} to ${backTo}% of tenants and records the rollback incident.`,
        blastRadius: blastList,
        twoOperator: false,
        approvalPayload: { flagId: flag.id },
        beforeState: { flag: flag.id, stage: fromStage, enabled: flag.enabled },
        afterState: { flag: flag.id, stage: backTo, enabled: backTo > 0 },
        execute: (execReason) => {
          rollbackRollout(flag.id, { actor, reason: execReason || reason });
          toast({
            title: "Rollout rolled back",
            description: `${flag.name} pulled back from ${fromStage}% to ${backTo}%.`,
            variant: "destructive",
          });
        },
      });
    }
  };

  const handleExport = () => {
    exportToCsv(
      flags,
      [
        { key: "id", header: "Flag ID", value: (f) => f.id },
        { key: "name", header: "Name", value: (f) => f.name },
        { key: "scope", header: "Scope", value: (f) => f.scope },
        { key: "enabled", header: "Enabled", value: (f) => (f.enabled ? "true" : "false") },
        { key: "killSwitch", header: "Kill Switch", value: (f) => (f.isKillSwitch ? "yes" : "no") },
        { key: "stage", header: "Rollout %", value: (f) => f.rollout?.stage ?? (f.enabled ? 100 : 0) },
        { key: "tenants", header: "Affected Tenants", value: (f) => blastRadiusFor(f).tenants.length },
        { key: "accounts", header: "Affected Accounts", value: (f) => blastRadiusFor(f).accounts },
        { key: "updatedBy", header: "Updated By", value: (f) => f.updatedBy },
        { key: "updatedAt", header: "Updated At", value: (f) => f.updatedAt },
      ],
      `feature-flags-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const disabled = flags.filter((f) => !f.enabled).length;
  const activeKillSwitches = flags.filter((f) => f.isKillSwitch && f.enabled).length;
  const enabled = flags.filter((f) => f.enabled).length;

  return (
    <Page>
      <PageContent className="space-y-6">
        {/* ══ ZONE 1: Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  activeKillSwitches > 0 || killSwitchControl !== "normal"
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    activeKillSwitches > 0 || killSwitchControl !== "normal"
                      ? "bg-rose-600 dark:bg-rose-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {activeKillSwitches > 0
                  ? `${activeKillSwitches} kill switch active`
                  : "All kill switches nominal"}
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Feature Flags
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Global, environment, and tenant-override toggles with live blast-radius computation, staged rollouts, and two-operator kill switches.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExport}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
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
          loadingLabel="Loading feature flags…"
        >
          {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
          <section
            aria-label="Feature flag metrics"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Total Flags</span>
                <Flag className="h-4 w-4 shrink-0 text-primary" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {flags.length}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Registered in control plane
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Enabled</span>
                <ToggleRight className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {enabled}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Actively serving traffic
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Disabled</span>
                <ToggleLeft className="h-4 w-4 shrink-0 text-muted-foreground" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {disabled}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Standby or rolled back
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Active Kill Switches</span>
                <AlertTriangle
                  className={cn(
                    "h-4 w-4 shrink-0",
                    activeKillSwitches > 0
                      ? "text-rose-700 dark:text-rose-400"
                      : "text-emerald-700 dark:text-emerald-400",
                  )}
                />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {activeKillSwitches}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Two-operator approval enforced
              </p>
            </div>
          </section>

          {activeKillSwitches > 0 && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-50/50 p-3 dark:bg-rose-950/20">
              <p className="flex items-center gap-2 text-sm font-medium text-rose-700 dark:text-rose-400">
                <AlertTriangle className="h-4 w-4" />
                {activeKillSwitches} kill switch{activeKillSwitches === 1 ? "" : "es"} active — platform-wide impact.
              </p>
            </div>
          )}
          {killSwitchControl !== "normal" && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-50/50 p-3 dark:bg-amber-950/20">
              <p className="flex items-center gap-2 text-sm font-medium text-amber-700 dark:text-amber-400">
                <AlertTriangle className="h-4 w-4" />
                Emergency control <strong>Feature / Kill Switches</strong> is{" "}
                {killSwitchControl === "engaged" ? "ENGAGED" : "pending approval"} — feature flags are force-disabled fleet-wide.
              </p>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            {flags.map((f) => {
              const r = blastRadiusFor(f);
              return (
                <Card
                  key={f.id}
                  className={cn(
                    f.isKillSwitch && f.enabled && "border-rose-500/40 ring-1 ring-rose-500/20",
                  )}
                >
                  <CardContent className="p-3">
                    <div className="flex items-start gap-3">
                      <div className="flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {f.enabled ? (
                            <ToggleRight className="h-4 w-4 text-emerald-500" />
                          ) : (
                            <ToggleLeft className="h-4 w-4 text-muted-foreground" />
                          )}
                          <span className="text-sm font-semibold">{f.name}</span>
                          {f.isKillSwitch && (
                            <Badge variant="outline" className="border-rose-500/30 text-[9px] text-rose-700 dark:text-rose-400">
                              KILL SWITCH
                            </Badge>
                          )}
                          {f.rollout && (
                            <Badge variant="outline" className="text-[9px] tabular-nums">
                              ROLLOUT {f.rollout.stage}%
                            </Badge>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">{f.description}</p>

                        {/* UC-P1 — blast radius, computed before the flip */}
                        <p className="mt-1.5 text-[11px] font-medium tabular-nums text-foreground/80">
                          Affects {r.tenants.length} tenant{r.tenants.length === 1 ? "" : "s"} · {r.accounts.toLocaleString()} account{r.accounts === 1 ? "" : "s"}
                        </p>

                        {f.rollout && (
                          <div className="mt-1.5 rounded-md bg-muted/50 p-2 text-[11px] text-muted-foreground">
                            <div className="flex items-center gap-1.5">
                              <Rocket className="h-3 w-3" aria-hidden />
                              <span className="tabular-nums">
                                Rollout {f.rollout.stage}% of {r.tenants.length} tenant(s)
                              </span>
                            </div>
                            <p className="mt-1">
                              Auto-rollback if: <span className="text-foreground/80">{f.rollout.criterion}</span>
                            </p>
                          </div>
                        )}

                        <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-muted-foreground">
                          <StatusBadge tone={scopeTone(f.scope)}>{f.scope}</StatusBadge>
                          <span>Updated by {f.updatedBy} · {new Date(f.updatedAt).toLocaleDateString()}</span>
                        </div>
                      </div>
                      <Switch
                        checked={f.enabled}
                        disabled={isReadOnly}
                        onCheckedChange={() =>
                          f.isKillSwitch ? openKillSwitchGate(f) : openConfirm(f, "flip")
                        }
                        aria-label={`Toggle ${f.name}`}
                      />
                    </div>

                    {/* UC-P1 — staged rollout controls */}
                    {f.rollout && f.enabled && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {ROLLOUT_STAGES.filter((p) => p > f.rollout!.stage).map((p) => (
                          <Button
                            key={p}
                            size="sm"
                            variant="outline"
                            disabled={isReadOnly}
                            className="h-6 px-2 text-[10px]"
                            onClick={() => openConfirm(f, "stage", p)}
                          >
                            Advance to {p}%
                          </Button>
                        ))}
                        {f.rollout.stage > 0 && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={isReadOnly}
                            className="h-6 px-2 text-[10px] text-destructive"
                            onClick={() => openConfirm(f, "rollback")}
                          >
                            <Undo2 className="me-1 h-3 w-3" />
                            Roll back
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={isReadOnly}
                          className="h-6 px-2 text-[10px]"
                          onClick={() => openConfirm(f, "criterion")}
                        >
                          <Pencil className="me-1 h-3 w-3" />
                          Criterion
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {/* Dangerous flag notice */}
          <div className="rounded-lg border border-amber-500/20 bg-amber-50/30 p-3 text-xs text-muted-foreground dark:bg-amber-950/10">
            <p className="font-medium text-foreground">Dangerous flags</p>
            <p className="mt-1">
              Kill switches (evaluation pause, auto-approval force-off, payment rail override) require 2FA verification and two-operator approval.
              Tenant overrides affect only the selected tenants. Environment overrides affect the current deployment environment.
              Global flags affect all tenants and all environments — staged 0/25/50/100% with an auto-rollback criterion.
            </p>
          </div>

          <ChangeHistory events={events} />
        </PageAsyncBoundary>
      </PageContent>

      {/* ----- Confirm dialog (sibling to SensitiveActionDialog — never nested) ----- */}
      {flag && radius && (
        <Dialog open onOpenChange={(o) => { if (!o) closeConfirm(); }}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>
                {confirm?.mode === "flip"
                  ? `${flag.enabled ? "Disable" : "Enable"} ${flag.name}`
                  : confirm?.mode === "stage"
                    ? `Advance rollout — ${flag.name}`
                    : confirm?.mode === "rollback"
                      ? `Roll back ${flag.name}`
                      : `Rollback criterion — ${flag.name}`}
              </DialogTitle>
              <DialogDescription>
                {confirm?.mode === "flip"
                  ? flag.enabled
                    ? "Turning this off takes effect for every tenant listed below."
                    : "Turning this on takes effect for every tenant listed below."
                  : confirm?.mode === "stage"
                    ? `Move the staged rollout to ${stageDraft}% of tenants.`
                    : confirm?.mode === "rollback"
                      ? "Pull the rollout back one stage — the reason is recorded in the audit trail."
                      : "State the condition that makes this rollout pull back automatically."}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3">
              {/* Blast radius — computed from the tenant-store */}
              <div className="rounded-md border bg-muted/40 p-3 text-xs">
                <p className="font-semibold tabular-nums">
                  Affects {radius.tenants.length} tenant{radius.tenants.length === 1 ? "" : "s"} · {radius.accounts.toLocaleString()} account{radius.accounts === 1 ? "" : "s"}
                </p>
                <p className="mt-0.5 text-muted-foreground">
                  Scope {flag.scope} · computed from the tenant store before the change.
                </p>
                <ul className="mt-2 max-h-32 space-y-1 overflow-y-auto">
                  {radius.tenants.slice(0, 8).map((t) => (
                    <li key={t.id} className="flex items-center justify-between gap-2">
                      <span className="truncate">{t.name}</span>
                      <Badge variant="outline" className="text-[9px]">{t.plan}</Badge>
                    </li>
                  ))}
                  {radius.tenants.length > 8 && (
                    <li className="text-muted-foreground">+{radius.tenants.length - 8} more tenant(s)</li>
                  )}
                  {radius.tenants.length === 0 && (
                    <li className="text-muted-foreground">
                      No tenant carries this override yet — pick tenants below.
                    </li>
                  )}
                </ul>
              </div>

              {/* tenant-override: pick who carries it */}
              {confirm?.mode === "flip" && flag.scope === "tenant-override" && (
                <div className="space-y-1.5">
                  <Label className="text-xs">Tenants carrying this override</Label>
                  <div className="max-h-32 space-y-1 overflow-y-auto rounded-md border p-2">
                    {blastRadiusFor({ id: flag.id, scope: "global" }).tenants.map((t) => (
                      <label key={t.id} className="flex cursor-pointer items-center gap-2 text-xs">
                        <Checkbox
                          checked={tenantDraft.includes(t.id)}
                          onCheckedChange={(v) =>
                            setTenantDraft((prev) =>
                              v ? [...prev, t.id] : prev.filter((x) => x !== t.id),
                            )
                          }
                        />
                        <span>{t.name}</span>
                        <span className="ms-auto text-muted-foreground">{t.plan}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {/* global: staged rollout target */}
              {confirm?.mode === "flip" && flag.enabled === false && flag.scope === "global" && (
                <div className="space-y-1.5">
                  <Label className="text-xs">Staged rollout (0 / 25 / 50 / 100% of tenants)</Label>
                  <div className="flex gap-1.5">
                    {ROLLOUT_STAGES.map((p) => (
                      <Button
                        key={p}
                        size="sm"
                        variant={stageDraft === p ? "default" : "outline"}
                        className="h-7 flex-1 text-[11px] tabular-nums"
                        onClick={() => setStageDraft(p)}
                      >
                        {p}%
                      </Button>
                    ))}
                  </div>
                </div>
              )}

              {confirm?.mode === "stage" && (
                <div className="flex gap-1.5">
                  {ROLLOUT_STAGES.filter((p) => p > flag.rollout!.stage).map((p) => (
                    <Button
                      key={p}
                      size="sm"
                      variant={stageDraft === p ? "default" : "outline"}
                      className="h-7 flex-1 text-[11px] tabular-nums"
                      onClick={() => setStageDraft(p)}
                    >
                      {p}%
                    </Button>
                  ))}
                </div>
              )}

              {(confirm?.mode === "criterion" ||
                (confirm?.mode === "stage" && flag.scope === "global") ||
                (confirm?.mode === "flip" && flag.enabled === false && flag.scope === "global")) && (
                <div className="space-y-1.5">
                  <Label className="text-xs" htmlFor="rollback-criterion">
                    Auto-rollback criterion
                  </Label>
                  <Textarea
                    id="rollback-criterion"
                    value={criterionDraft}
                    onChange={(e) => setCriterionDraft(e.target.value)}
                    placeholder="e.g. error rate above 1% for 5 minutes, or checkout conversion drops 10%"
                    className="min-h-[56px] text-xs"
                  />
                </div>
              )}

              {(confirm?.mode === "rollback" || confirm?.mode === "stage") && (
                <div className="space-y-1.5">
                  <Label className="text-xs" htmlFor="flag-reason">
                    Reason {confirm.mode === "rollback" ? "(required)" : "(optional)"}
                  </Label>
                  <Textarea
                    id="flag-reason"
                    value={reasonDraft}
                    onChange={(e) => setReasonDraft(e.target.value)}
                    placeholder={confirm.mode === "rollback" ? "Why is this being pulled back?" : "Why advance now?"}
                    className="min-h-[56px] text-xs"
                  />
                </div>
              )}
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={closeConfirm}>Cancel</Button>
              <Button onClick={submitConfirm}>
                {confirm?.mode === "flip"
                  ? flag.enabled
                    ? "Continue to 2FA"
                    : flag.scope === "global"
                      ? `Continue (${stageDraft}%)`
                      : "Continue to 2FA"
                  : confirm?.mode === "stage"
                    ? `Continue (${stageDraft}%)`
                    : confirm?.mode === "rollback"
                      ? "Continue Rollback"
                      : "Save criterion"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Unified SensitiveActionDialog — sibling to Dialog, handles 2FA + two-operator */}
      <SensitiveActionDialog
        open={pendingAction !== null}
        onOpenChange={(o) => { if (!o) setPendingAction(null); }}
        actionKey={pendingAction?.actionKey ?? "feature_flag.toggle"}
        title={pendingAction?.title ?? "Feature flag action"}
        consequence={pendingAction?.consequence ?? "Applies feature flag change."}
        blastRadius={pendingAction?.blastRadius}
        twoOperator={pendingAction?.twoOperator ?? false}
        confirmPhrase={pendingAction?.confirmPhrase}
        approvalPayload={pendingAction?.approvalPayload}
        beforeState={pendingAction?.beforeState}
        afterState={pendingAction?.afterState}
        requireReason
        onExecute={(reason) => {
          pendingAction?.execute(reason);
          setPendingAction(null);
        }}
      />
    </Page>
  );
}

/** Next staged-rollout step above the flag's current stage. */
function nextStage(f: { rollout?: { stage: RolloutStage } }): RolloutStage {
  if (!f.rollout) return 100;
  return ROLLOUT_STAGES.find((p) => p > f.rollout!.stage) ?? 100;
}
