"use client";

import { useState, useEffect } from "react";
import { Page, PageHeader, PageContent } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { moduleRegistry } from "@/lib/platform/module-registry";
import { recordAudit } from "@/lib/platform/console-store";
import { Settings2, AlertTriangle, CheckCircle2, Clock, Activity, SlidersHorizontal } from "lucide-react";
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

function storageKey(moduleId: string): string {
  return `pfaas:platform:module-settings:${moduleId}`;
}

function loadModuleParams(moduleId: string, moduleName: string): { params: ModuleParam[]; savedAt: string | null } {
  const base = defaultParamsForModule(moduleId, moduleName);
  if (typeof window === "undefined") return { params: base, savedAt: null };
  try {
    const raw = window.localStorage.getItem(storageKey(moduleId));
    if (!raw) return { params: base, savedAt: null };
    const parsed = JSON.parse(raw) as { values?: Record<string, string>; savedAt?: string };
    const values = parsed.values ?? {};
    return {
      params: base.map((p) => ({
        ...p,
        value: typeof values[p.key] === "string" ? values[p.key] : p.defaultValue,
      })),
      savedAt: parsed.savedAt ?? null,
    };
  } catch {
    return { params: base, savedAt: null };
  }
}

export function ModuleSettingsPage({ params: routeParams }: { params?: Record<string, string> }) {
  const allModules = moduleRegistry.getAll();
  const [selectedModuleId, setSelectedModuleId] = useState(
    routeParams?.module ?? allModules[0]?.manifest.id ?? "",
  );
  const selectedModule = allModules.find((m) => m.manifest.id === selectedModuleId);
  const selectedModuleName = selectedModule?.manifest.name ?? selectedModuleId;

  const [moduleParams, setModuleParams] = useState<ModuleParam[]>(() =>
    loadModuleParams(selectedModuleId, selectedModuleName).params,
  );
  const [savedAt, setSavedAt] = useState<string | null>(() =>
    loadModuleParams(selectedModuleId, selectedModuleName).savedAt,
  );
  const [isDirty, setIsDirty] = useState(false);

  useEffect(() => {
    const loaded = loadModuleParams(selectedModuleId, selectedModuleName);
    setModuleParams(loaded.params);
    setSavedAt(loaded.savedAt);
    setIsDirty(false);
  }, [selectedModuleId, selectedModuleName]);

  const updateParam = (key: string, value: string) => {
    setModuleParams((prev) => prev.map((p) => (p.key === key ? { ...p, value } : p)));
    setIsDirty(true);
  };

  const handleSave = () => {
    const now = new Date().toISOString();
    const values = Object.fromEntries(moduleParams.map((p) => [p.key, p.value]));
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(storageKey(selectedModuleId), JSON.stringify({ values, savedAt: now }));
      } catch {
        /* ignore quota errors */
      }
    }
    setSavedAt(now);
    setIsDirty(false);
    recordAudit({
      actor: "Platform Admin",
      action: "module.settings.updated",
      target: selectedModuleId,
      severity: "info",
      detail: `Updated ${moduleParams.length} parameter(s) for module ${selectedModuleName}.`,
    });
    toast({ title: "Settings saved", description: `${selectedModuleName} parameters persisted and audited.` });
  };

  const handleReset = () => {
    const reset = defaultParamsForModule(selectedModuleId, selectedModuleName);
    setModuleParams(reset);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(storageKey(selectedModuleId));
      } catch {
        /* ignore */
      }
    }
    setSavedAt(null);
    setIsDirty(false);
    recordAudit({
      actor: "Platform Admin",
      action: "module.settings.reset",
      target: selectedModuleId,
      severity: "warning",
      detail: `Reset ${selectedModuleName} parameters to factory defaults.`,
    });
    toast({ title: "Defaults restored", description: `${selectedModuleName} reset to baseline defaults.` });
  };

  const modifiedCount = moduleParams.filter((p) => p.value !== p.defaultValue).length;

  return (
    <Page>
      <PageHeader
        title="Module Settings"
        description={`Configure module parameters and tenant overrides for ${selectedModule?.manifest.name ?? "selected module"}.`}
        icon={Settings2}
      />
      <PageContent>
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Module selector */}
          <Card className="lg:col-span-4">
            <CardHeader className="pb-2">
              <span className="text-sm font-medium">Select Module ({allModules.length})</span>
            </CardHeader>
            <CardContent className="max-h-[34rem] space-y-1.5 overflow-y-auto pe-1">
              {allModules.map((m) => {
                const active = m.manifest.id === selectedModuleId;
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
                      <Badge variant="outline" className="text-[9px] shrink-0">{m.manifest.id}</Badge>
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
                    <span>Changes persist per module and sync to subscribed tenants</span>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                {moduleParams.map((p) => (
                  <div key={p.key} className="rounded-md border p-3">
                    <div className="flex items-center justify-between mb-1">
                      <div>
                        <Label className="text-xs font-medium">{p.label}</Label>
                        <p className="text-[10px] text-muted-foreground font-mono">{p.key}</p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {p.value !== p.defaultValue && (
                          <Badge variant="secondary" className="text-[9px]">customized</Badge>
                        )}
                        <Badge variant="outline" className="text-[9px]">{p.scope}</Badge>
                      </div>
                    </div>
                    <p className="text-[11px] text-muted-foreground mb-2">{p.description}</p>
                    {p.type === "toggle" ? (
                      <Switch
                        checked={p.value === "true"}
                        onCheckedChange={(v) => updateParam(p.key, v ? "true" : "false")}
                      />
                    ) : p.type === "select" ? (
                      <Select value={p.value} onValueChange={(v) => updateParam(p.key, v)}>
                        <SelectTrigger className="h-8 w-full max-w-xs text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {p.options?.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    ) : (
                      <Input
                        type={p.type === "number" ? "number" : "text"}
                        className="h-8 w-36 text-xs font-mono"
                        value={p.value}
                        onChange={(e) => updateParam(p.key, e.target.value)}
                      />
                    )}
                  </div>
                ))}
                <div className="flex flex-wrap items-center gap-2 pt-2">
                  <Button size="sm" onClick={handleSave}>Save Changes</Button>
                  <Button size="sm" variant="outline" onClick={handleReset}>Reset to Defaults</Button>
                </div>
              </CardContent>
            </Card>

            {/* Scope info */}
            <div className="grid gap-4 md:grid-cols-2">
              <Card>
                <CardHeader className="pb-2"><span className="text-sm font-medium">Override Scope</span></CardHeader>
                <CardContent className="space-y-3">
                  <div className="rounded-md border p-3 text-xs">
                    <div className="flex items-center gap-2 font-medium text-foreground mb-1">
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
                      <Activity className="h-3.5 w-3.5" /> {selectedModuleName}
                    </div>
                    <p className="mt-1 text-muted-foreground">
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
                        ? "Unsaved edits in form — click Save Changes to persist and audit."
                        : "All parameter changes are persisted."}
                    </p>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </PageContent>
    </Page>
  );
}
