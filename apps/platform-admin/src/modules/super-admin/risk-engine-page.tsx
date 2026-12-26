"use client";

/**
 * Risk & Evaluation Engine — Terra Operations Control Plane.
 *   1. Per-tenant risk parameters — custom daily loss %, max drawdown %,
 *      profit target % and minimum days per tenant prop firm.
 *   2. Engine rule toggles — direct configuration of real-time evaluation rules.
 *      (Store owns recordAudit; page passes actor & reason to avoid double logging.)
 *   3. Dynamic breach thresholds — near-miss / equity-drop / critical / rapid levels.
 *   4. Status metrics — evaluations, breach events, enabled rules and decision latency.
 */

import { useEffect, useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { getTenantBreaches } from "@/lib/platform/mock-data";
import { useTenants } from "@/lib/platform/tenant-store";
import { useRiskParams, setRiskParams, DEFAULT_RISK_PARAMS, type TenantRiskParams } from "@/lib/platform/risk-defaults-store";
import {
  useRuleToggles,
  toggleRule as toggleRuleStore,
  useThresholds,
  applyThresholds as applyThresholdsStore,
  resetRiskEngineDefaults,
  type EngineRule,
  type Thresholds,
} from "@/lib/platform/risk-engine-store";
import { recordAudit } from "@/lib/platform/console-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { Page, PageContent } from "@/components/platform/page";
import { StatusBadge, formatCompact } from "@/components/platform/status";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  ShieldAlert,
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ArrowRight,
  SlidersHorizontal,
  RotateCcw,
  Zap,
  Download,
  Sparkles,
  Lock,
} from "lucide-react";

const PARAM_FIELDS: { key: keyof TenantRiskParams; label: string; unit: string; min: number; max: number; step: string }[] = [
  { key: "dailyLoss", label: "Daily loss limit", unit: "%", min: 0.1, max: 20, step: "0.5" },
  { key: "maxDd", label: "Max drawdown", unit: "%", min: 1, max: 50, step: "0.5" },
  { key: "profitTarget", label: "Profit target", unit: "%", min: 0, max: 100, step: "0.5" },
  { key: "minDays", label: "Minimum trading days", unit: "d", min: 0, max: 60, step: "1" },
];

const DEFAULT_PARAMS = DEFAULT_RISK_PARAMS;

interface ThresholdFields {
  nearMiss: string;
  equityDrop: string;
  criticalDd: string;
  rapid: string;
}

const DEFAULT_THRESHOLDS: ThresholdFields = {
  nearMiss: "80",
  equityDrop: "3",
  criticalDd: "90",
  rapid: "1.5",
};

const THRESHOLD_FIELDS: { key: keyof ThresholdFields; label: string; unit: string; hint: string }[] = [
  { key: "nearMiss", label: "Near-miss warning", unit: "%", hint: "Alert when approaching DD cap" },
  { key: "equityDrop", label: "Equity drop alert", unit: "%", hint: "Intraday equity drop trigger" },
  { key: "criticalDd", label: "Critical drawdown", unit: "%", hint: "Hard breach warning threshold" },
  { key: "rapid", label: "Rapid drawdown", unit: "%", hint: "5-minute velocity drawdown" },
];

function validateRange(value: string, min: number, max: number): boolean {
  const n = Number(value);
  return Number.isFinite(n) && n >= min && n <= max;
}

export function RiskEnginePage() {
  const { navigate, user } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const actor = user?.name ?? "operator";

  const rosterTenants = useTenants();
  const appliedParams = useRiskParams();
  const appliedRules: EngineRule[] = useRuleToggles();
  const appliedThresholds: Thresholds = useThresholds();

  const [selectedTenant, setSelectedTenant] = useState(rosterTenants[0]?.id ?? "");
  const [draftParams, setDraftParams] = useState<Record<string, TenantRiskParams>>({});
  const [thresholdDraft, setThresholdDraft] = useState<ThresholdFields>(() => ({
    nearMiss: appliedThresholds.nearMiss ?? DEFAULT_THRESHOLDS.nearMiss,
    equityDrop: appliedThresholds.equityDrop ?? DEFAULT_THRESHOLDS.equityDrop,
    criticalDd: appliedThresholds.criticalDd ?? DEFAULT_THRESHOLDS.criticalDd,
    rapid: appliedThresholds.rapid ?? DEFAULT_THRESHOLDS.rapid,
  }));
  const [resetAllOpen, setResetAllOpen] = useState(false);

  const thresholdsDirty = useMemo(() => {
    return (Object.keys(DEFAULT_THRESHOLDS) as (keyof ThresholdFields)[]).some(
      (k) => thresholdDraft[k] !== appliedThresholds[k],
    );
  }, [thresholdDraft, appliedThresholds]);

  // Keep draft synced when external store resets/updates and user hasn't edited
  useEffect(() => {
    setThresholdDraft({
      nearMiss: appliedThresholds.nearMiss ?? DEFAULT_THRESHOLDS.nearMiss,
      equityDrop: appliedThresholds.equityDrop ?? DEFAULT_THRESHOLDS.equityDrop,
      criticalDd: appliedThresholds.criticalDd ?? DEFAULT_THRESHOLDS.criticalDd,
      rapid: appliedThresholds.rapid ?? DEFAULT_THRESHOLDS.rapid,
    });
  }, [
    appliedThresholds.nearMiss,
    appliedThresholds.equityDrop,
    appliedThresholds.criticalDd,
    appliedThresholds.rapid,
  ]);

  const tenant = rosterTenants.find((t) => t.id === selectedTenant) ?? rosterTenants[0];
  const effectiveParams = (id: string): TenantRiskParams =>
    draftParams[id] ?? appliedParams[id] ?? DEFAULT_PARAMS;

  const paramsDirty = useMemo(() => {
    if (!tenant) return false;
    const draft = draftParams[tenant.id];
    if (!draft) return false;
    const base = appliedParams[tenant.id] ?? DEFAULT_PARAMS;
    return (Object.keys(base) as (keyof TenantRiskParams)[]).some((k) => draft[k] !== base[k]);
  }, [tenant, draftParams, appliedParams]);

  const editParam = (key: keyof TenantRiskParams, value: string) => {
    if (!tenant || isReadOnly) return;
    setDraftParams((prev) => ({
      ...prev,
      [tenant.id]: { ...(prev[tenant.id] ?? appliedParams[tenant.id] ?? DEFAULT_PARAMS), [key]: value },
    }));
  };

  const applyParams = () => {
    if (!tenant || isReadOnly) return;
    const draft = draftParams[tenant.id];
    if (!draft) return;
    const bad = PARAM_FIELDS.find((f) => !validateRange(draft[f.key], f.min, f.max));
    if (bad) {
      toast({
        variant: "destructive",
        title: "Invalid risk parameter",
        description: `${bad.label} must be between ${bad.min}${bad.unit} and ${bad.max}${bad.unit}.`,
      });
      return;
    }
    setRiskParams(tenant.id, draft);
    // risk-defaults-store does not audit internally, so record once here.
    recordAudit({
      actor,
      action: "risk.params_applied",
      target: tenant.name,
      tenantId: tenant.id,
      severity: "info",
      detail: Object.keys(draft).map((k) => `${PARAM_FIELDS.find((f) => f.key === k)?.label}: ${draft[k as keyof TenantRiskParams]}`).join(" · "),
    });
    setDraftParams((prev) => {
      const next = { ...prev };
      delete next[tenant.id];
      return next;
    });
    toast({
      title: "Risk parameters applied",
      description: `${tenant.name} — saved and used by new evaluations.`,
    });
  };

  const discardParams = () => {
    if (!tenant) return;
    setDraftParams((prev) => {
      const next = { ...prev };
      delete next[tenant.id];
      return next;
    });
  };

  const handleToggleRule = (rule: EngineRule, enabled: boolean) => {
    if (isReadOnly) return;
    // risk-engine-store records the single audit event with actor + reason.
    toggleRuleStore(rule, enabled, actor, "Operator toggle in Risk & Evaluation Engine");
    if (!enabled && rule.critical) {
      toast({
        variant: "destructive",
        title: "Critical rule disabled",
        description: `${rule.name} is off — breaches it normally catch will slip through until it's re-enabled.`,
      });
    } else {
      toast({
        title: enabled ? "Rule enabled" : "Rule disabled",
        description: `${rule.name} · ${rule.scope} scope · applies from the next evaluation cycle.`,
      });
    }
  };

  const handleApplyThresholds = () => {
    if (isReadOnly) return;
    const bad = (Object.keys(DEFAULT_THRESHOLDS) as (keyof ThresholdFields)[]).some(
      (k) => !validateRange(thresholdDraft[k], 0.5, 100),
    );
    if (bad) {
      toast({
        variant: "destructive",
        title: "Invalid threshold",
        description: "All threshold values must be between 0.5% and 100%.",
      });
      return;
    }
    // risk-engine-store records the single audit event with actor + reason.
    const result = applyThresholdsStore(
      thresholdDraft as Thresholds,
      actor,
      "Updated via Risk & Evaluation Engine",
    );
    toast(result);
  };

  const handleResetDefaults = () => {
    if (isReadOnly) return;
    resetRiskEngineDefaults(actor);
    toast({
      title: "Risk engine reset",
      description: "Engine rules and breach thresholds reverted to platform defaults.",
    });
    setResetAllOpen(false);
  };

  const handleExportCsv = () => {
    exportToCsv(
      appliedRules,
      [
        { key: "id", header: "Rule ID", value: (r) => r.id },
        { key: "name", header: "Rule Name", value: (r) => r.name },
        { key: "scope", header: "Scope", value: (r) => r.scope },
        { key: "critical", header: "Critical", value: (r) => (r.critical ? "yes" : "no") },
        { key: "enabled", header: "Enabled", value: (r) => (r.enabled ? "yes" : "no") },
        { key: "description", header: "Description", value: (r) => r.description },
      ],
      "risk-engine-rules.csv",
    );
  };

  const isCustom = (id: string) => Boolean(appliedParams[id]);

  const breachEvents = useMemo(
    () => rosterTenants.reduce((s, t) => s + getTenantBreaches(t.id).length, 0),
    [rosterTenants],
  );
  const enabledRules = appliedRules.filter((r) => r.enabled).length;
  const criticalOff = appliedRules.filter((r) => r.critical && !r.enabled).length;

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
                  criticalOff > 0
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    criticalOff > 0
                      ? "bg-rose-600 dark:bg-rose-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {criticalOff > 0
                  ? `${criticalOff} critical rule${criticalOff === 1 ? "" : "s"} disabled`
                  : `All ${enabledRules}/${appliedRules.length} rules armed`}
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Risk &amp; Evaluation Engine
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Configure per-tenant risk parameters, real-time evaluation rules, and dynamic breach thresholds with single-write audit logging.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("audit-log")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Activity className="h-3.5 w-3.5" />
              Audit Log
              <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Risk engine status metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Evaluations (24h)</span>
              <Zap className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatCompact(184392)}
            </p>
            <p className="mt-1 text-[11px] text-emerald-700 dark:text-emerald-400 tabular-nums">
              +7% vs prior 24h window
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Breach Events (24h)</span>
              <ShieldAlert className="h-4 w-4 shrink-0 text-rose-700 dark:text-rose-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatCompact(breachEvents)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
              Across {rosterTenants.length} active prop firms
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Engine Rules Enabled</span>
              <CheckCircle2
                className={cn(
                  "h-4 w-4 shrink-0",
                  criticalOff > 0 ? "text-rose-700 dark:text-rose-400" : "text-emerald-700 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {enabledRules} / {appliedRules.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
              {criticalOff > 0 ? `${criticalOff} critical disabled` : "Full critical coverage"}
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Median Decision Latency</span>
              <Clock className="h-4 w-4 shrink-0 text-sky-700 dark:text-sky-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              38 ms
            </p>
            <p className="mt-1 text-[11px] text-emerald-700 dark:text-emerald-400 tabular-nums">
              -5% vs 7-day baseline
            </p>
          </div>
        </section>

        {criticalOff > 0 && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-rose-300 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              {criticalOff} critical rule{criticalOff === 1 ? " is" : "s are"} disabled — the engine is not enforcing full coverage. Re-enable {criticalOff === 1 ? "it" : "them"} below.
            </p>
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-2">
          {/* Per-tenant risk parameters */}
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-serif text-base font-semibold">Per-Tenant Risk Parameters</h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Custom drawdown, profit target and minimum days per prop firm.
                  </p>
                </div>
                <SlidersHorizontal className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="risk-tenant">Tenant prop firm</Label>
                <Select value={selectedTenant} onValueChange={setSelectedTenant}>
                  <SelectTrigger id="risk-tenant" aria-label="Tenant prop firm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {rosterTenants.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        <span className="flex items-center gap-2">
                          {t.name}
                          {isCustom(t.id) && (
                            <Badge variant="outline" className="text-[9px]">custom</Badge>
                          )}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                {PARAM_FIELDS.map((f) => (
                  <div key={f.key} className="space-y-1.5">
                    <Label htmlFor={`param-${f.key}`}>{f.label}</Label>
                    <div className="flex items-center gap-1.5">
                      <Input
                        id={`param-${f.key}`}
                        type="number"
                        inputMode="decimal"
                        min={f.min}
                        max={f.max}
                        step={f.step}
                        disabled={isReadOnly}
                        value={tenant ? effectiveParams(tenant.id)[f.key] : ""}
                        onChange={(e) => editParam(f.key, e.target.value)}
                        className="h-9 tabular-nums"
                      />
                      <span className="w-4 text-xs text-muted-foreground">{f.unit}</span>
                    </div>
                    <p className="text-[10px] text-muted-foreground tabular-nums">
                      {f.min}–{f.max}{f.unit}
                    </p>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between gap-2">
                <StatusBadge tone={isCustom(tenant?.id ?? "") ? "info" : "muted"}>
                  {isCustom(tenant?.id ?? "") ? "Custom parameters" : "Platform default"}
                </StatusBadge>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={isReadOnly || !paramsDirty}
                    onClick={discardParams}
                  >
                    <RotateCcw className="me-1.5 h-3.5 w-3.5" /> Discard
                  </Button>
                  <Button
                    variant="default"
                    size="sm"
                    disabled={isReadOnly || !paramsDirty}
                    onClick={applyParams}
                  >
                    Apply
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Engine rule toggles */}
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-serif text-base font-semibold">Engine Rule Toggles</h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Enable or disable real-time evaluation rules. Each change writes a single audit event.
                  </p>
                </div>
                <SlidersHorizontal className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              {appliedRules.map((rule) => (
                <div
                  key={rule.id}
                  className="flex items-center justify-between gap-3 border-b border-border py-2 last:border-b-0"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium">{rule.name}</span>
                      {rule.critical ? (
                        <Badge variant="destructive" className="text-[10px]">Critical</Badge>
                      ) : null}
                      <Badge variant="outline" className="text-[10px]">{rule.scope}</Badge>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">{rule.description}</p>
                  </div>
                  <Switch
                    checked={rule.enabled}
                    disabled={isReadOnly}
                    onCheckedChange={(enabled) => handleToggleRule(rule, enabled)}
                    aria-label={`Toggle ${rule.name}`}
                  />
                </div>
              ))}
            </CardContent>
          </Card>

          {/* Dynamic breach thresholds */}
          <Card className="lg:col-span-2">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-serif text-base font-semibold">Breach Thresholds</h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Near-miss, equity-drop, critical, and rapid drawdown levels — applied live and audited once per apply.
                  </p>
                </div>
                <SlidersHorizontal className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {THRESHOLD_FIELDS.map((field) => (
                  <div key={field.key} className="space-y-1.5">
                    <Label htmlFor={`thresh-${field.key}`}>{field.label}</Label>
                    <div className="flex items-center gap-1.5">
                      <Input
                        id={`thresh-${field.key}`}
                        type="number"
                        inputMode="decimal"
                        min={0.5}
                        max={100}
                        step="0.5"
                        disabled={isReadOnly}
                        value={thresholdDraft[field.key]}
                        onChange={(e) =>
                          setThresholdDraft({
                            ...thresholdDraft,
                            [field.key]: e.target.value,
                          })
                        }
                        className="h-9 tabular-nums"
                      />
                      <span className="w-4 text-xs text-muted-foreground">{field.unit}</span>
                    </div>
                    <p className="text-[10px] text-muted-foreground">{field.hint}</p>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Button
                  variant="default"
                  size="sm"
                  disabled={isReadOnly || !thresholdsDirty}
                  onClick={handleApplyThresholds}
                >
                  Apply Thresholds
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isReadOnly}
                  onClick={() => setResetAllOpen(true)}
                >
                  <RotateCcw className="me-1.5 h-3.5 w-3.5" />
                  Reset Engine Defaults
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        <AlertDialog open={resetAllOpen} onOpenChange={setResetAllOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Reset risk engine to platform defaults?</AlertDialogTitle>
              <AlertDialogDescription>
                All engine rule toggles and breach thresholds revert to default values. A warning audit record is written automatically.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={handleResetDefaults}>
                Reset defaults
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </PageContent>
    </Page>
  );
}
