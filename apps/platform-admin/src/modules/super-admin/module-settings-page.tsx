"use client";

import { useState, useEffect, useMemo } from "react";
import { Page, PageContent } from "@/components/platform/page";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { moduleRegistry } from "@/lib/platform/module-registry";
import { usePlatform } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  useConfigEcosystem,
  saveModuleSettingsOverride,
  type ModuleSettingsOverride,
} from "@/lib/platform/config-ecosystem-store";
import {
  Settings2,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Activity,
  SlidersHorizontal,
  Download,
  Lock,
  Sparkles,
  Building2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";

export interface ModuleParamSpec {
  key: string;
  label: string;
  type: "text" | "number" | "toggle" | "select";
  defaultValue: string;
  options?: string[];
  description: string;
  scope: "global" | "tenant" | "module";
}

export type ModuleParam = ModuleParamSpec & { value: string };

const MODULE_SCHEMAS: Record<string, ModuleParamSpec[]> = {
  trading: [
    { key: "default_leverage", label: "Default Leverage", type: "select", defaultValue: "100", options: ["10", "25", "50", "100", "200"], description: "Default leverage applied to new prop trading accounts.", scope: "tenant" },
    { key: "max_open_lots", label: "Max Open Lots", type: "number", defaultValue: "50", description: "Hard ceiling on concurrent open lot exposure per account.", scope: "tenant" },
    { key: "bridge_auto_sync", label: "Execution Bridge Auto-Sync", type: "toggle", defaultValue: "true", description: "Continuously sync fills and margin snapshots from execution servers.", scope: "module" },
    { key: "slippage_guard_bps", label: "Slippage Guard (bps)", type: "number", defaultValue: "25", description: "Reject market orders exceeding slippage guard threshold.", scope: "global" },
  ],
  challenges: [
    { key: "profit_target_phase1_pct", label: "Phase 1 Profit Target (%)", type: "number", defaultValue: "8", description: "Default profit target required to advance from Phase 1.", scope: "tenant" },
    { key: "profit_target_phase2_pct", label: "Phase 2 Profit Target (%)", type: "number", defaultValue: "5", description: "Default profit target required to graduate Phase 2.", scope: "tenant" },
    { key: "free_retry_window_days", label: "Free Retry Window (days)", type: "number", defaultValue: "14", description: "Eligibility window for zero-breach positive-balance free retries.", scope: "module" },
    { key: "coupons_enabled", label: "Commercial Coupons Enabled", type: "toggle", defaultValue: "true", description: "Allow firm operators to issue checkout promo codes.", scope: "module" },
  ],
  risk: [
    { key: "max_daily_drawdown_pct", label: "Max Daily Drawdown (%)", type: "number", defaultValue: "5", description: "Maximum daily drawdown percentage before hard breach trigger.", scope: "tenant" },
    { key: "max_total_drawdown_pct", label: "Max Total Drawdown (%)", type: "number", defaultValue: "10", description: "Absolute max drawdown before account termination.", scope: "tenant" },
    { key: "news_trading_window_min", label: "News Restriction Window (min)", type: "number", defaultValue: "2", description: "Minutes before and after tier-1 news releases restricted.", scope: "global" },
    { key: "auto_breach_flatten", label: "Auto-Flatten on Hard Breach", type: "toggle", defaultValue: "true", description: "Immediately close open positions when a hard breach occurs.", scope: "module" },
  ],
  payouts: [
    { key: "auto_approval_threshold_usd", label: "Auto-Approval Threshold ($)", type: "number", defaultValue: "1000", description: "Clean payouts below this amount skip manual dual-signoff.", scope: "global" },
    { key: "min_payout_days", label: "Minimum Funded Trading Days", type: "number", defaultValue: "5", description: "Minimum active trading days before first withdrawal eligibility.", scope: "tenant" },
    { key: "default_profit_split_pct", label: "Default Trader Split (%)", type: "select", defaultValue: "80", options: ["70", "75", "80", "85", "90"], description: "Baseline trader profit split percentage.", scope: "tenant" },
    { key: "aml_hold_on_mismatch", label: "Hold on Beneficiary Mismatch", type: "toggle", defaultValue: "true", description: "Automatically escalate beneficiary name mismatches to compliance.", scope: "module" },
  ],
  economics: [
    { key: "exposure_var_limit_usd", label: "Firm Exposure VaR Cap ($)", type: "number", defaultValue: "250000", description: "Alert threshold for aggregate live funded capital at risk.", scope: "global" },
    { key: "stress_shock_sigma", label: "Stress Test Shock (sigma)", type: "select", defaultValue: "3", options: ["2", "3", "4", "5"], description: "Default standard deviation shock for exposure stress tests.", scope: "module" },
    { key: "cohort_attribution_mode", label: "Cohort Attribution Model", type: "select", defaultValue: "first_touch", options: ["first_touch", "last_touch", "weighted"], description: "Attribution rule used for marketing ROI vs payout ratios.", scope: "tenant" },
  ],
  kyc: [
    { key: "liveness_required", label: "Biometric Liveness Check", type: "toggle", defaultValue: "true", description: "Require video/selfie liveness during identity onboarding.", scope: "global" },
    { key: "sanctions_rescreen_hours", label: "Sanctions Rescreen Cadence (h)", type: "number", defaultValue: "24", description: "Interval between automated PEP/OFAC watchlist refreshes.", scope: "global" },
    { key: "str_sla_hours", label: "STR Escalation SLA (hours)", type: "number", defaultValue: "48", description: "Maximum triage window before STR regulatory escalation.", scope: "tenant" },
  ],
  ai: [
    { key: "daily_token_quota_k", label: "Tenant Daily Token Quota (K)", type: "number", defaultValue: "500", description: "Default daily AI insight generation budget per firm.", scope: "global" },
    { key: "confidence_floor", label: "Risk Signal Confidence Floor", type: "select", defaultValue: "0.80", options: ["0.70", "0.75", "0.80", "0.85", "0.90"], description: "Minimum model confidence before surfacing automated anomaly alerts.", scope: "module" },
    { key: "pii_redaction", label: "Strict PII Redaction", type: "toggle", defaultValue: "true", description: "Strip trader emails and document IDs before prompt dispatch.", scope: "global" },
  ],
  marketing: [
    { key: "daily_send_cap", label: "Daily Email/SMS Send Cap", type: "number", defaultValue: "25000", description: "Rate cap enforced before billing overage applies.", scope: "tenant" },
    { key: "quiet_hours_enforced", label: "Enforce Recipient Quiet Hours", type: "toggle", defaultValue: "true", description: "Pause outbound SMS/push between 21:00 and 08:00 local time.", scope: "global" },
    { key: "suppression_sync", label: "Global Suppression Sync", type: "toggle", defaultValue: "true", description: "Sync unsubscribes and bounce lists into platform consent ledger.", scope: "module" },
  ],
};

function defaultParamsForModule(moduleId: string, moduleName: string): ModuleParam[] {
  const schema = MODULE_SCHEMAS[moduleId] ?? [
    { key: `${moduleId}_enabled`, label: `${moduleName} Enabled`, type: "toggle", defaultValue: "true", description: `Master toggle controlling ${moduleName} availability across subscribed tenants.`, scope: "module" },
    { key: `${moduleId}_sync_interval_sec`, label: "Telemetry Sync Interval (sec)", type: "number", defaultValue: "60", description: `Polling/heartbeat cadence for ${moduleName} background workers.`, scope: "global" },
    { key: `${moduleId}_audit_level`, label: "Audit Logging Level", type: "select", defaultValue: "standard", options: ["minimal", "standard", "verbose"], description: `Granularity of immutable audit events emitted by ${moduleName}.`, scope: "tenant" },
  ];
  return schema.map((s) => ({ ...s, value: s.defaultValue }));
}

function hydrateFromStore(
  moduleId: string,
  moduleName: string,
  tenantId: string,
  storeMap: Record<string, ModuleSettingsOverride>,
): { params: ModuleParam[]; savedAt: string | null; savedBy: string | null } {
  const base = defaultParamsForModule(moduleId, moduleName);
  const override = storeMap[`${moduleId}:${tenantId}`];
  if (!override) {
    return { params: base, savedAt: null, savedBy: null };
  }
  return {
    params: base.map((p) => {
      const stored = override.values[p.key];
      return {
        ...p,
        value: stored !== undefined ? String(stored) : p.defaultValue,
      };
    }),
    savedAt: override.updatedAt,
    savedBy: override.updatedBy,
  };
}

interface PendingActionState {
  mode: "save" | "reset";
  title: string;
  consequence: string;
  beforeState: Record<string, unknown>;
  afterState: Record<string, unknown>;
  values: Record<string, string | number | boolean>;
}

export function ModuleSettingsPage({ params: routeParams }: { params?: Record<string, string> }) {
  const { user, navigate } = usePlatform();
  const actor = user?.name ?? "Platform Admin";
  const isReadOnly = getRoleWorkspaceProfile(user).accessLevel === "Read-only review";
  const tenants = useTenants().filter((t) => t.id !== "platform");
  const configEcosystem = useConfigEcosystem();
  const allModules = moduleRegistry.getAll();

  const [selectedModuleId, setSelectedModuleId] = useState(
    routeParams?.module ?? allModules[0]?.manifest.id ?? "",
  );
  const [selectedTenantId, setSelectedTenantId] = useState<string>("global");

  const selectedModule = allModules.find((m) => m.manifest.id === selectedModuleId);
  const selectedModuleName = selectedModule?.manifest.name ?? selectedModuleId;
  const selectedTenantName =
    selectedTenantId === "global"
      ? "Global Platform Default"
      : tenants.find((t) => t.id === selectedTenantId)?.name ?? selectedTenantId;

  const [moduleParams, setModuleParams] = useState<ModuleParam[]>(() =>
    hydrateFromStore(selectedModuleId, selectedModuleName, "global", configEcosystem.moduleSettings).params,
  );
  const [baselineValues, setBaselineValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      hydrateFromStore(selectedModuleId, selectedModuleName, "global", configEcosystem.moduleSettings).params.map((p) => [
        p.key,
        p.value,
      ]),
    ),
  );
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [savedBy, setSavedBy] = useState<string | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [pendingAction, setPendingAction] = useState<PendingActionState | null>(null);

  const overrideKey = `${selectedModuleId}:${selectedTenantId}`;
  const activeOverride = configEcosystem.moduleSettings[overrideKey];

  useEffect(() => {
    const loaded = hydrateFromStore(
      selectedModuleId,
      selectedModuleName,
      selectedTenantId,
      configEcosystem.moduleSettings,
    );
    setModuleParams(loaded.params);
    setBaselineValues(Object.fromEntries(loaded.params.map((p) => [p.key, p.value])));
    setSavedAt(loaded.savedAt);
    setSavedBy(loaded.savedBy);
    setIsDirty(false);
    // Sync when switching module/tenant or when store changes externally and form isn't dirty
  }, [selectedModuleId, selectedModuleName, selectedTenantId, activeOverride?.updatedAt]);

  const updateParam = (key: string, value: string) => {
    if (isReadOnly) return;
    setModuleParams((prev) => prev.map((p) => (p.key === key ? { ...p, value } : p)));
    setIsDirty(true);
  };

  const toTypedValues = (params: ModuleParam[]): Record<string, string | number | boolean> =>
    Object.fromEntries(
      params.map((p) => {
        if (p.type === "toggle") return [p.key, p.value === "true"];
        if (p.type === "number") {
          const num = Number(p.value);
          return [p.key, Number.isFinite(num) ? num : p.value];
        }
        return [p.key, p.value];
      }),
    );

  const requestSave = () => {
    if (isReadOnly) return;
    const afterMap = toTypedValues(moduleParams);
    const beforeState: Record<string, unknown> = {};
    const afterState: Record<string, unknown> = {};
    for (const p of moduleParams) {
      if (baselineValues[p.key] !== p.value) {
        beforeState[p.key] = baselineValues[p.key] ?? p.defaultValue;
        afterState[p.key] = p.value;
      }
    }
    if (Object.keys(afterState).length === 0) {
      toast({ title: "No changes to save", description: "Edit at least one parameter before saving." });
      return;
    }
    setPendingAction({
      mode: "save",
      title: `Save ${selectedModuleName} settings (${selectedTenantName})`,
      consequence:
        selectedTenantId === "global"
          ? `Updates platform-wide default parameters for ${selectedModuleName} via Config Ecosystem store.`
          : `Writes a tenant-scoped override for ${selectedTenantName} on module ${selectedModuleName}.`,
      beforeState,
      afterState,
      values: afterMap,
    });
  };

  const requestReset = () => {
    if (isReadOnly) return;
    const reset = defaultParamsForModule(selectedModuleId, selectedModuleName);
    const beforeState: Record<string, unknown> = {};
    const afterState: Record<string, unknown> = {};
    for (const p of reset) {
      const current = moduleParams.find((c) => c.key === p.key)?.value ?? p.defaultValue;
      if (current !== p.defaultValue) {
        beforeState[p.key] = current;
        afterState[p.key] = p.defaultValue;
      }
    }
    if (Object.keys(afterState).length === 0) {
      toast({ title: "Already at defaults", description: `${selectedModuleName} matches factory values.` });
      return;
    }
    setPendingAction({
      mode: "reset",
      title: `Reset ${selectedModuleName} to factory defaults`,
      consequence: `Restores all parameters for ${selectedModuleName} (${selectedTenantName}) back to canonical baseline values.`,
      beforeState,
      afterState,
      values: toTypedValues(reset),
    });
  };

  const handleExecutePending = (reason: string) => {
    if (!pendingAction) return;
    const rec = saveModuleSettingsOverride(
      selectedModuleId,
      selectedTenantId,
      pendingAction.values,
      actor,
      reason,
    );
    const reloaded = hydrateFromStore(
      selectedModuleId,
      selectedModuleName,
      selectedTenantId,
      { ...configEcosystem.moduleSettings, [`${selectedModuleId}:${selectedTenantId}`]: rec },
    );
    setModuleParams(reloaded.params);
    setBaselineValues(Object.fromEntries(reloaded.params.map((p) => [p.key, p.value])));
    setSavedAt(rec.updatedAt);
    setSavedBy(rec.updatedBy);
    setIsDirty(false);
    toast({
      title: pendingAction.mode === "reset" ? "Defaults restored" : "Settings saved",
      description: `${selectedModuleName} (${selectedTenantName}) persisted to Config Ecosystem store and audited.`,
    });
    setPendingAction(null);
  };

  const handleExport = () => {
    exportToCsv(
      moduleParams,
      [
        { key: "module", header: "Module", value: () => selectedModuleId },
        { key: "tenant", header: "Scope Target", value: () => selectedTenantId },
        { key: "key", header: "Parameter Key", value: (p) => p.key },
        { key: "label", header: "Label", value: (p) => p.label },
        { key: "scope", header: "Scope", value: (p) => p.scope },
        { key: "value", header: "Current Value", value: (p) => p.value },
        { key: "defaultValue", header: "Factory Default", value: (p) => p.defaultValue },
      ],
      `module-settings-${selectedModuleId}-${selectedTenantId}-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const modifiedCount = useMemo(
    () => moduleParams.filter((p) => p.value !== p.defaultValue).length,
    [moduleParams],
  );
  const totalPersistedOverrides = Object.keys(configEcosystem.moduleSettings).length;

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
                  isDirty
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    isDirty ? "bg-amber-600 dark:bg-amber-400" : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {isDirty ? "Unsaved parameter edits" : "Synced to Config Ecosystem store"}
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
              <Badge variant="outline" className="gap-1 text-[10px]">
                <Building2 className="h-3 w-3" /> {selectedTenantName}
              </Badge>
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Module Settings
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Configure global defaults and per-tenant parameter overrides for {selectedModuleName}.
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

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Module settings metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Configurable Modules</span>
              <Settings2 className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {allModules.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Active schema definitions
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Active Overrides</span>
              <SlidersHorizontal className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {modifiedCount} / {moduleParams.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Modified on {selectedModuleName}
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Persisted Entries</span>
              <Activity className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {totalPersistedOverrides}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Stored in Config Ecosystem registry
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Change Buffer</span>
              <Clock className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {isDirty ? "Dirty" : "Clean"}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {savedAt ? `Saved by ${savedBy ?? actor}` : "Using baseline defaults"}
            </p>
          </div>
        </section>

        <div className="grid gap-4 lg:grid-cols-12">
          {/* Module & Scope selector */}
          <Card className="lg:col-span-4">
            <CardHeader className="space-y-3 pb-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Target Scope</Label>
                <Select value={selectedTenantId} onValueChange={setSelectedTenantId}>
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue placeholder="Select scope" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="global">Global Platform Default</SelectItem>
                    {tenants.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name} ({t.plan})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <span className="text-sm font-medium">Select Module ({allModules.length})</span>
            </CardHeader>
            <CardContent className="max-h-[34rem] space-y-1.5 overflow-y-auto pe-1">
              {allModules.map((m) => {
                const active = m.manifest.id === selectedModuleId;
                const hasOverride = Boolean(configEcosystem.moduleSettings[`${m.manifest.id}:${selectedTenantId}`]);
                return (
                  <button
                    key={m.manifest.id}
                    type="button"
                    onClick={() => setSelectedModuleId(m.manifest.id)}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 rounded-md border p-2.5 text-start transition-colors",
                      active ? "border-primary bg-primary/5 ring-1 ring-primary/20" : "hover:bg-muted",
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="truncate text-sm font-medium">{m.manifest.name}</span>
                      <Badge variant="outline" className="shrink-0 text-[9px]">{m.manifest.id}</Badge>
                      {hasOverride ? (
                        <Badge variant="secondary" className="shrink-0 text-[9px]">override</Badge>
                      ) : null}
                    </div>
                    {active && <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />}
                  </button>
                );
              })}
            </CardContent>
          </Card>

          <div className="space-y-4 lg:col-span-8">
            {/* Parameter editor */}
            <Card>
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-medium">
                    Parameter Overrides — {selectedModuleName}
                  </span>
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                    <span>Saved via Config Ecosystem store with diff preview &amp; 2FA</span>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                {moduleParams.map((p) => (
                  <div key={p.key} className="rounded-md border p-3">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <div>
                        <Label className="text-xs font-medium">{p.label}</Label>
                        <p className="font-mono text-[10px] text-muted-foreground">{p.key}</p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {p.value !== p.defaultValue && (
                          <Badge variant="secondary" className="text-[9px]">customized</Badge>
                        )}
                        <Badge variant="outline" className="text-[9px]">{p.scope}</Badge>
                      </div>
                    </div>
                    <p className="mb-2 text-[11px] text-muted-foreground">{p.description}</p>
                    {p.type === "toggle" ? (
                      <Switch
                        checked={p.value === "true"}
                        disabled={isReadOnly}
                        onCheckedChange={(v) => updateParam(p.key, v ? "true" : "false")}
                      />
                    ) : p.type === "select" ? (
                      <Select
                        value={p.value}
                        disabled={isReadOnly}
                        onValueChange={(v) => updateParam(p.key, v)}
                      >
                        <SelectTrigger className="h-8 w-full max-w-xs text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {p.options?.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    ) : (
                      <Input
                        type={p.type === "number" ? "number" : "text"}
                        disabled={isReadOnly}
                        className="h-8 w-36 font-mono text-xs tabular-nums"
                        value={p.value}
                        onChange={(e) => updateParam(p.key, e.target.value)}
                      />
                    )}
                  </div>
                ))}
                <div className="flex flex-wrap items-center gap-2 pt-2">
                  <Button size="sm" disabled={isReadOnly || !isDirty} onClick={requestSave}>
                    Save Changes
                  </Button>
                  <Button size="sm" variant="outline" disabled={isReadOnly} onClick={requestReset}>
                    Reset to Defaults
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* Scope info */}
            <div className="grid gap-4 md:grid-cols-2">
              <Card>
                <CardHeader className="pb-2"><span className="text-sm font-medium">Override Scope</span></CardHeader>
                <CardContent className="space-y-3">
                  <div className="rounded-md border p-3 text-xs">
                    <div className="mb-1 flex items-center gap-2 font-medium text-foreground">
                      <SlidersHorizontal className="h-3.5 w-3.5" /> Override hierarchy
                    </div>
                    <ul className="space-y-1 text-muted-foreground">
                      <li>· Module defaults (lowest priority)</li>
                      <li>· Global defaults (platform-wide)</li>
                      <li>· Tenant overrides (per-tenant)</li>
                      <li>· Module-level toggles (highest priority)</li>
                    </ul>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2"><span className="text-sm font-medium">Sync &amp; Override State</span></CardHeader>
                <CardContent className="space-y-3">
                  <div className="rounded-md border bg-muted/20 p-3 text-xs">
                    <div className="flex items-center gap-2 font-medium text-foreground">
                      <Activity className="h-3.5 w-3.5" /> {selectedModuleName} · {selectedTenantName}
                    </div>
                    <p className="mt-1 text-muted-foreground tabular-nums">
                      {modifiedCount} custom override(s) active.
                      {savedAt ? ` Last saved ${new Date(savedAt).toLocaleString()}.` : " Using factory defaults."}
                    </p>
                  </div>
                  <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-muted-foreground">
                    <div className="flex items-center gap-2 font-medium text-foreground">
                      <Clock className="h-3.5 w-3.5" /> Change buffer
                    </div>
                    <p className="mt-1">
                      {isDirty
                        ? "Unsaved edits in form — click Save Changes to review diff, verify 2FA, and persist."
                        : "All parameter changes are persisted in Config Ecosystem store."}
                    </p>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </PageContent>

      <SensitiveActionDialog
        open={pendingAction !== null}
        onOpenChange={(open) => {
          if (!open) setPendingAction(null);
        }}
        actionKey="module_settings.save"
        title={pendingAction?.title ?? "Save module settings"}
        consequence={pendingAction?.consequence ?? "Persists module parameter changes."}
        blastRadius={[
          `Module: ${selectedModuleName} (${selectedModuleId})`,
          `Scope target: ${selectedTenantName}`,
          `${Object.keys(pendingAction?.afterState ?? {}).length} parameter(s) modified`,
        ]}
        tenantId={selectedTenantId === "global" ? undefined : selectedTenantId}
        approvalPayload={{
          moduleId: selectedModuleId,
          tenantId: selectedTenantId,
          values: pendingAction?.values ?? {},
        }}
        beforeState={pendingAction?.beforeState}
        afterState={pendingAction?.afterState}
        requireReason
        onExecute={handleExecutePending}
      />
    </Page>
  );
}
