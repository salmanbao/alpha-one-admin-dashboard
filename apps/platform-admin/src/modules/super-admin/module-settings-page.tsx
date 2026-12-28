"use client";

import { useEffect, useMemo, useState } from "react";
import { Page, PageContent } from "@/components/platform/page";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { StatusBadge } from "@/components/platform/status";
import {
  DrawerCopyButton,
  DrawerReadOnlyNotice,
  DrawerSection,
} from "@/components/platform/drawer-parts";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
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
import { moduleRegistry } from "@/lib/platform/module-registry";
import { usePlatform } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import { useKillSwitches } from "@/lib/platform/module-kill-switch-store";
import { useConsoleStore } from "@/lib/platform/console-store";
import {
  useConfigEcosystem,
  saveModuleSettingsOverride,
  clearModuleSettingsOverride,
} from "@/lib/platform/config-ecosystem-store";
import {
  isPlatformKernelModule,
  resolveModuleParams,
  validateModuleParamValue,
  type ParamValueSource,
  type ResolvedModuleParam,
} from "@/lib/platform/module-settings-schemas";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Blocks,
  Building2,
  CheckCircle2,
  Clock,
  Download,
  History,
  Lock,
  RotateCcw,
  Search,
  Settings2,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";

export type { ModuleParamSpec, ResolvedModuleParam } from "@/lib/platform/module-settings-schemas";

type ParamFilter = "all" | "modified" | "global" | "tenant" | "module";

const SOURCE_META: Record<
  ParamValueSource,
  { label: string; className: string }
> = {
  factory: {
    label: "Factory",
    className: "border-border text-muted-foreground",
  },
  inherited_global: {
    label: "Inherited from Global",
    className: "border-sky-500/40 bg-sky-500/10 text-sky-800 dark:text-sky-300",
  },
  global_override: {
    label: "Global Override",
    className: "border-primary/40 bg-primary/10 text-primary",
  },
  tenant_override: {
    label: "Tenant Override",
    className: "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300",
  },
};

function downloadJsonFile(filename: string, payload: unknown) {
  if (typeof window === "undefined") return;
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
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
  const { user, navigate, isImpersonating } = usePlatform();
  const actor = user?.name ?? "Platform Admin";
  const isReadOnly =
    isImpersonating || getRoleWorkspaceProfile(user).accessLevel === "Read-only review";
  const tenants = useTenants().filter((t) => t.id !== "platform");
  const configEcosystem = useConfigEcosystem();
  const killSwitches = useKillSwitches();
  const consoleStore = useConsoleStore();
  const allModules = moduleRegistry.getAll();

  const fallbackModuleId = allModules[0]?.manifest.id ?? "super-admin";
  const [selectedModuleId, setSelectedModuleId] = useState(
    routeParams?.module ?? fallbackModuleId,
  );
  const [selectedTenantId, setSelectedTenantId] = useState<string>(() => {
    const initialMod = routeParams?.module ?? fallbackModuleId;
    if (isPlatformKernelModule(initialMod)) return "global";
    return routeParams?.tenant ?? "global";
  });

  // Keep module/scope synced with route query parameters
  useEffect(() => {
    if (routeParams?.module && routeParams.module !== selectedModuleId) {
      setSelectedModuleId(routeParams.module);
      if (isPlatformKernelModule(routeParams.module)) {
        setSelectedTenantId("global");
      }
    }
  }, [routeParams?.module, selectedModuleId]);

  useEffect(() => {
    if (routeParams?.tenant) {
      const mod = routeParams?.module ?? selectedModuleId;
      setSelectedTenantId(isPlatformKernelModule(mod) ? "global" : routeParams.tenant);
    }
  }, [routeParams?.tenant, routeParams?.module, selectedModuleId]);

  const isKernel = isPlatformKernelModule(selectedModuleId);
  const effectiveTenantId = isKernel ? "global" : selectedTenantId;

  const selectedModule = allModules.find((m) => m.manifest.id === selectedModuleId);
  const selectedModuleName = selectedModule?.manifest.name ?? selectedModuleId;
  const selectedTenantName =
    effectiveTenantId === "global"
      ? isKernel
        ? "Global Platform Console"
        : "Global Platform Default"
      : tenants.find((t) => t.id === effectiveTenantId)?.name ?? effectiveTenantId;

  const killSwitchRecord = killSwitches.find(
    (k) => k.moduleId === selectedModuleId && k.disabled,
  );
  const isKilled = !isKernel && Boolean(killSwitchRecord);

  // Module sidebar & parameter filters
  const [moduleQuery, setModuleQuery] = useState("");
  const [overridesOnly, setOverridesOnly] = useState(false);
  const [paramQuery, setParamQuery] = useState("");
  const [paramFilter, setParamFilter] = useState<ParamFilter>("all");
  const [inspectorOpen, setInspectorOpen] = useState(false);

  const [resolved, setResolved] = useState(() =>
    resolveModuleParams(
      selectedModuleId,
      selectedModuleName,
      effectiveTenantId,
      configEcosystem.moduleSettings,
    ),
  );
  const [draftParams, setDraftParams] = useState<ResolvedModuleParam[]>(resolved.params);
  const [baselineValues, setBaselineValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(resolved.params.map((p) => [p.key, p.value])),
  );
  const [isDirty, setIsDirty] = useState(false);
  const [pendingAction, setPendingAction] = useState<PendingActionState | null>(null);

  const activeOverride = configEcosystem.moduleSettings[`${selectedModuleId}:${effectiveTenantId}`];
  const globalOverride = configEcosystem.moduleSettings[`${selectedModuleId}:global`];

  useEffect(() => {
    const next = resolveModuleParams(
      selectedModuleId,
      selectedModuleName,
      effectiveTenantId,
      configEcosystem.moduleSettings,
    );
    setResolved(next);
    setDraftParams(next.params);
    setBaselineValues(Object.fromEntries(next.params.map((p) => [p.key, p.value])));
    setIsDirty(false);
  }, [
    selectedModuleId,
    selectedModuleName,
    effectiveTenantId,
    activeOverride?.updatedAt,
    globalOverride?.updatedAt,
    configEcosystem.moduleSettings,
  ]);

  const overrideCountsByModule = useMemo(() => {
    const counts = new Map<string, number>();
    for (const ov of Object.values(configEcosystem.moduleSettings)) {
      counts.set(ov.moduleId, (counts.get(ov.moduleId) ?? 0) + 1);
    }
    return counts;
  }, [configEcosystem.moduleSettings]);

  const filteredModules = useMemo(() => {
    const q = moduleQuery.trim().toLowerCase();
    return allModules.filter((m) => {
      const id = m.manifest.id;
      if (overridesOnly && (overrideCountsByModule.get(id) ?? 0) === 0) return false;
      if (!q) return true;
      return (
        m.manifest.name.toLowerCase().includes(q) ||
        id.toLowerCase().includes(q) ||
        (m.manifest.category ?? "").toLowerCase().includes(q)
      );
    });
  }, [allModules, moduleQuery, overridesOnly, overrideCountsByModule]);

  const validationErrors = useMemo(() => {
    const errs: Record<string, string> = {};
    for (const p of draftParams) {
      const err = validateModuleParamValue(p, p.value);
      if (err) errs[p.key] = err;
    }
    return errs;
  }, [draftParams]);

  const hasValidationErrors = Object.keys(validationErrors).length > 0;

  const filteredParams = useMemo(() => {
    const q = paramQuery.trim().toLowerCase();
    return draftParams.filter((p) => {
      const isModified = p.value !== p.defaultValue;
      if (paramFilter === "modified" && !isModified) return false;
      if (paramFilter === "global" && p.scope !== "global") return false;
      if (paramFilter === "tenant" && p.scope !== "tenant") return false;
      if (paramFilter === "module" && p.scope !== "module") return false;
      if (!q) return true;
      return (
        p.label.toLowerCase().includes(q) ||
        p.key.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.group.toLowerCase().includes(q)
      );
    });
  }, [draftParams, paramFilter, paramQuery]);

  const groupedParams = useMemo(() => {
    const map = new Map<string, ResolvedModuleParam[]>();
    for (const p of filteredParams) {
      const list = map.get(p.group) ?? [];
      list.push(p);
      map.set(p.group, list);
    }
    return Array.from(map.entries());
  }, [filteredParams]);

  const moduleOverrideScopes = useMemo(
    () =>
      Object.values(configEcosystem.moduleSettings).filter(
        (ov) => ov.moduleId === selectedModuleId,
      ),
    [configEcosystem.moduleSettings, selectedModuleId],
  );

  const moduleSettingsAudit = useMemo(
    () =>
      consoleStore.audit
        .filter(
          (ev) =>
            ev.action.startsWith("module_settings.") &&
            (ev.target?.startsWith(`${selectedModuleId}:`) ?? false),
        )
        .slice(0, 20),
    [consoleStore.audit, selectedModuleId],
  );

  const handleSelectModule = (moduleId: string) => {
    setSelectedModuleId(moduleId);
    const nextTenant = isPlatformKernelModule(moduleId) ? "global" : effectiveTenantId;
    setSelectedTenantId(nextTenant);
    navigate("module-settings", {
      module: moduleId,
      ...(nextTenant !== "global" ? { tenant: nextTenant } : {}),
    });
  };

  const updateParam = (key: string, value: string) => {
    if (isReadOnly) return;
    setDraftParams((prev) => prev.map((p) => (p.key === key ? { ...p, value } : p)));
    setIsDirty(true);
  };

  const revertParam = (key: string) => {
    if (isReadOnly) return;
    setDraftParams((prev) =>
      prev.map((p) =>
        p.key === key ? { ...p, value: p.inheritedValue } : p,
      ),
    );
    setIsDirty(true);
  };

  const discardEdits = () => {
    setDraftParams(resolved.params);
    setIsDirty(false);
    toast({ title: "Unsaved edits discarded", description: `Restored ${selectedModuleName} draft to saved state.` });
  };

  const toTypedValues = (params: ResolvedModuleParam[]): Record<string, string | number | boolean> =>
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
    if (hasValidationErrors) {
      toast({
        title: "Fix validation errors before saving",
        description: `${Object.keys(validationErrors).length} parameter(s) have invalid values.`,
        variant: "destructive",
      });
      return;
    }
    const beforeState: Record<string, unknown> = {};
    const afterState: Record<string, unknown> = {};
    for (const p of draftParams) {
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
        effectiveTenantId === "global"
          ? `Updates platform-wide default parameters for ${selectedModuleName} via Config Ecosystem store.`
          : `Writes a tenant-scoped override for ${selectedTenantName} on module ${selectedModuleName}.`,
      beforeState,
      afterState,
      values: toTypedValues(draftParams),
    });
  };

  const requestReset = () => {
    if (isReadOnly) return;
    if (!resolved.hasScopeOverride) {
      toast({
        title: "No override to clear",
        description: `${selectedModuleName} (${selectedTenantName}) is already inheriting baseline values.`,
      });
      return;
    }
    const beforeState: Record<string, unknown> = {};
    const afterState: Record<string, unknown> = {};
    for (const p of resolved.params) {
      if (p.value !== p.inheritedValue) {
        beforeState[p.key] = p.value;
        afterState[p.key] = p.inheritedValue;
      }
    }
    setPendingAction({
      mode: "reset",
      title: `Reset ${selectedModuleName} override (${selectedTenantName})`,
      consequence:
        effectiveTenantId === "global"
          ? `Removes the persisted global override for ${selectedModuleName}, reverting all parameters to factory defaults.`
          : `Removes the tenant override for ${selectedTenantName}, reverting to inherited global/factory defaults.`,
      beforeState,
      afterState,
      values: {},
    });
  };

  const handleExecutePending = (reason: string) => {
    if (!pendingAction) return;
    if (pendingAction.mode === "reset") {
      clearModuleSettingsOverride(selectedModuleId, effectiveTenantId, actor, reason);
      toast({
        title: "Override cleared",
        description: `${selectedModuleName} (${selectedTenantName}) reverted to inherited/factory defaults.`,
      });
    } else {
      saveModuleSettingsOverride(
        selectedModuleId,
        effectiveTenantId,
        pendingAction.values,
        actor,
        reason,
      );
      toast({
        title: "Settings saved",
        description: `${selectedModuleName} (${selectedTenantName}) persisted to Config Ecosystem store and audited.`,
      });
    }
    setIsDirty(false);
    setPendingAction(null);
  };

  const handleExportCsv = () => {
    exportToCsv(
      draftParams,
      [
        { key: "module", header: "Module", value: () => selectedModuleId },
        { key: "tenant", header: "Scope Target", value: () => effectiveTenantId },
        { key: "group", header: "Group", value: (p) => p.group },
        { key: "key", header: "Parameter Key", value: (p) => p.key },
        { key: "label", header: "Label", value: (p) => p.label },
        { key: "scope", header: "Scope", value: (p) => p.scope },
        { key: "source", header: "Value Source", value: (p) => SOURCE_META[p.source].label },
        { key: "value", header: "Current Value", value: (p) => p.value },
        { key: "inheritedValue", header: "Inherited Value", value: (p) => p.inheritedValue },
        { key: "defaultValue", header: "Factory Default", value: (p) => p.defaultValue },
      ],
      `module-settings-${selectedModuleId}-${effectiveTenantId}-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const effectivePayload = useMemo(
    () => ({
      moduleId: selectedModuleId,
      scope: effectiveTenantId,
      isPlatformKernel: isKernel,
      values: toTypedValues(draftParams),
    }),
    [selectedModuleId, effectiveTenantId, isKernel, draftParams],
  );

  const handleExportJson = () => {
    downloadJsonFile(
      `module-settings-${selectedModuleId}-${effectiveTenantId}.json`,
      {
        exportedAt: new Date().toISOString(),
        ...effectivePayload,
      },
    );
    toast({
      title: "JSON exported",
      description: `Downloaded module-settings-${selectedModuleId}-${effectiveTenantId}.json`,
    });
  };

  const modifiedCount = useMemo(
    () => draftParams.filter((p) => p.value !== p.defaultValue).length,
    [draftParams],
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
              {isKernel ? (
                <Badge variant="default" className="gap-1 text-[10px]">
                  <Shield className="h-3 w-3" /> Platform Kernel
                </Badge>
              ) : null}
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
                Module Settings — {selectedModuleName}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {isKernel
                  ? "Configure global control-plane governance parameters for the Super Admin console."
                  : `Configure global defaults and per-tenant parameter overrides for ${selectedModuleName}.`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("module-detail", { module: selectedModuleId })}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Module Detail
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("module-catalog")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Blocks className="h-3.5 w-3.5" /> Service Catalog
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setInspectorOpen(true)}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <History className="h-3.5 w-3.5" /> Overrides &amp; Audit
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportJson}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" /> JSON
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" /> CSV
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

        {isReadOnly ? (
          <DrawerReadOnlyNotice message="Read-only mode active — editing, saving, reverting, or clearing module settings is disabled." />
        ) : null}

        {isKilled ? (
          <div className="flex flex-col gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-900 dark:text-rose-200 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <div>
                <p className="font-semibold">Fleet Kill Switch is currently engaged for {selectedModuleName}</p>
                <p className="mt-0.5">
                  You can stage parameter changes now, but they will not take effect for tenants until the kill switch is released.
                </p>
              </div>
            </div>
            <Button
              size="sm"
              variant="outline"
              className="h-7 shrink-0 border-rose-500/40 bg-background text-xs text-rose-700 dark:text-rose-300"
              onClick={() => navigate("module-detail", { module: selectedModuleId })}
            >
              Open Module Detail
            </Button>
          </div>
        ) : null}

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
              Dedicated domain schemas active
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Customized Values</span>
              <SlidersHorizontal className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {modifiedCount} / {draftParams.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Differing from factory baseline
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Persisted Overrides</span>
              <Activity className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {totalPersistedOverrides}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {moduleOverrideScopes.length} scope(s) on {selectedModuleName}
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Change Buffer</span>
              <Clock className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            <p
              className={cn(
                "mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums",
                hasValidationErrors
                  ? "text-rose-700 dark:text-rose-400"
                  : isDirty
                    ? "text-amber-700 dark:text-amber-400"
                    : "text-foreground",
              )}
            >
              {hasValidationErrors ? "Invalid" : isDirty ? "Dirty" : "Clean"}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {resolved.savedAt ? `Saved by ${resolved.savedBy ?? actor}` : "Using inherited/factory defaults"}
            </p>
          </div>
        </section>

        <div className="grid gap-4 lg:grid-cols-12">
          {/* Module & Scope selector */}
          <Card className="h-fit lg:col-span-4">
            <CardHeader className="space-y-3 pb-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Target Scope</Label>
                {isKernel ? (
                  <div className="rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-xs">
                    <p className="flex items-center gap-1.5 font-semibold text-foreground">
                      <Shield className="h-3.5 w-3.5 text-primary" /> Global Platform Console
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      Platform Kernel — global scope only (cannot be overridden per tenant).
                    </p>
                  </div>
                ) : (
                  <Select value={effectiveTenantId} onValueChange={setSelectedTenantId}>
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
                )}
              </div>

              <div className="space-y-2 border-t pt-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">Modules ({filteredModules.length})</span>
                  <button
                    type="button"
                    aria-pressed={overridesOnly}
                    onClick={() => setOverridesOnly((v) => !v)}
                    className={cn(
                      "rounded-full border px-2 py-0.5 text-[10px] font-medium transition-colors",
                      overridesOnly
                        ? "border-primary/40 bg-primary/10 text-primary"
                        : "border-border text-muted-foreground hover:text-foreground",
                    )}
                  >
                    Overrides only
                  </button>
                </div>
                <div className="relative">
                  <Search className="pointer-events-none absolute start-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    value={moduleQuery}
                    onChange={(e) => setModuleQuery(e.target.value)}
                    placeholder="Filter modules…"
                    aria-label="Filter modules"
                    className="h-7 ps-8 text-xs"
                  />
                </div>
              </div>
            </CardHeader>
            <CardContent className="scrollbar-thin max-h-[34rem] space-y-1.5 overflow-y-auto pe-1">
              {filteredModules.length === 0 ? (
                <p className="rounded-md border border-dashed py-6 text-center text-xs text-muted-foreground">
                  No matching modules.
                </p>
              ) : (
                filteredModules.map((m) => {
                  const id = m.manifest.id;
                  const active = id === selectedModuleId;
                  const ovCount = overrideCountsByModule.get(id) ?? 0;
                  const hasScopeOv = Boolean(
                    configEcosystem.moduleSettings[`${id}:${isPlatformKernelModule(id) ? "global" : effectiveTenantId}`],
                  );
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleSelectModule(id)}
                      className={cn(
                        "flex w-full items-center justify-between gap-2 rounded-md border p-2.5 text-start transition-colors",
                        active
                          ? "border-primary bg-primary/5 ring-1 ring-primary/20"
                          : "hover:bg-muted",
                      )}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-sm font-medium">{m.manifest.name}</span>
                          {isPlatformKernelModule(id) ? (
                            <Badge variant="default" className="h-4 px-1 text-[9px]">Kernel</Badge>
                          ) : null}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5">
                          <span className="truncate font-mono text-[10px] text-muted-foreground">
                            {id}
                          </span>
                          {ovCount > 0 ? (
                            <Badge
                              variant={hasScopeOv ? "secondary" : "outline"}
                              className="h-4 px-1 text-[9px] tabular-nums"
                            >
                              {ovCount} override{ovCount === 1 ? "" : "s"}
                            </Badge>
                          ) : null}
                        </div>
                      </div>
                      {active ? <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" /> : null}
                    </button>
                  );
                })
              )}
            </CardContent>
          </Card>

          <div className="space-y-4 lg:col-span-8">
            {/* Related governance links for Platform Kernel */}
            {isKernel ? (
              <Card>
                <CardHeader className="pb-2">
                  <span className="text-sm font-semibold">Related Control-Plane Consoles</span>
                </CardHeader>
                <CardContent className="flex flex-wrap gap-2">
                  {[
                    { label: "Approval Center", view: "approval-center" },
                    { label: "Platform Roles", view: "platform-roles" },
                    { label: "Security Overview", view: "security-overview" },
                    { label: "Emergency Controls", view: "emergency-controls" },
                    { label: "Platform Audit", view: "platform-audit" },
                  ].map((link) => (
                    <Button
                      key={link.view}
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      onClick={() => navigate(link.view)}
                    >
                      {link.label}
                    </Button>
                  ))}
                </CardContent>
              </Card>
            ) : null}

            {/* Parameter editor */}
            <Card>
              <CardHeader className="space-y-3 pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold">
                    Parameter Overrides — {selectedModuleName}
                  </span>
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                    <span>Diff preview &amp; 2FA required on save</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative min-w-[180px] flex-1">
                    <Search className="pointer-events-none absolute start-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                    <Input
                      value={paramQuery}
                      onChange={(e) => setParamQuery(e.target.value)}
                      placeholder="Filter parameters by name, key, or group…"
                      className="h-7 ps-8 text-xs"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {(["all", "modified", "global", "tenant", "module"] as ParamFilter[]).map((f) => (
                      <Button
                        key={f}
                        size="sm"
                        variant={paramFilter === f ? "secondary" : "ghost"}
                        className="h-7 px-2 text-[11px] capitalize"
                        onClick={() => setParamFilter(f)}
                      >
                        {f}
                      </Button>
                    ))}
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-5">
                {groupedParams.length === 0 ? (
                  <p className="rounded-md border border-dashed py-6 text-center text-xs text-muted-foreground">
                    No parameters match the current filter.
                  </p>
                ) : (
                  groupedParams.map(([groupName, groupItems]) => (
                    <div key={groupName} className="space-y-2.5">
                      <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        {groupName}
                      </h3>
                      {groupItems.map((p) => {
                        const err = validationErrors[p.key];
                        const srcMeta = SOURCE_META[p.source];
                        const differsFromInherited = p.value !== p.inheritedValue;
                        return (
                          <div
                            key={p.key}
                            className={cn(
                              "rounded-md border p-3 transition-colors",
                              err && "border-rose-500/50 bg-rose-500/[0.03]",
                            )}
                          >
                            <div className="mb-1 flex flex-wrap items-start justify-between gap-2">
                              <div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <Label className="text-xs font-medium">{p.label}</Label>
                                  {p.unit ? (
                                    <span className="font-mono text-[10px] text-muted-foreground">
                                      ({p.unit})
                                    </span>
                                  ) : null}
                                </div>
                                <p className="font-mono text-[10px] text-muted-foreground">
                                  {p.key}
                                  {p.min !== undefined || p.max !== undefined
                                    ? ` · bounds [${p.min ?? "−∞"}..${p.max ?? "∞"}]`
                                    : ""}
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Badge
                                  variant="outline"
                                  className={cn("text-[9px]", srcMeta.className)}
                                >
                                  {srcMeta.label}
                                </Badge>
                                <Badge variant="outline" className="text-[9px]">
                                  {p.scope}
                                </Badge>
                                {differsFromInherited ? (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    disabled={isReadOnly}
                                    className="h-5 gap-1 px-1.5 text-[10px]"
                                    onClick={() => revertParam(p.key)}
                                  >
                                    <RotateCcw className="h-2.5 w-2.5" />
                                    Revert
                                  </Button>
                                ) : null}
                              </div>
                            </div>
                            <p className="mb-2 text-[11px] text-muted-foreground">{p.description}</p>
                            {p.type === "toggle" ? (
                              <Switch
                                checked={p.value === "true"}
                                disabled={isReadOnly}
                                aria-label={p.label}
                                onCheckedChange={(v) => updateParam(p.key, v ? "true" : "false")}
                              />
                            ) : p.type === "select" ? (
                              <Select
                                value={p.value}
                                disabled={isReadOnly}
                                onValueChange={(v) => updateParam(p.key, v)}
                              >
                                <SelectTrigger className="h-8 w-full max-w-xs text-xs">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {p.options?.map((o) => (
                                    <SelectItem key={o} value={o}>
                                      {o}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            ) : (
                              <Input
                                type={p.type === "number" ? "number" : "text"}
                                disabled={isReadOnly}
                                min={p.min}
                                max={p.max}
                                className={cn(
                                  "h-8 w-40 font-mono text-xs tabular-nums",
                                  err && "border-rose-500",
                                )}
                                value={p.value}
                                onChange={(e) => updateParam(p.key, e.target.value)}
                              />
                            )}
                            {err ? (
                              <p className="mt-1.5 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                                {err}
                              </p>
                            ) : differsFromInherited ? (
                              <p className="mt-1.5 font-mono text-[10px] text-muted-foreground">
                                Inherited value: {p.inheritedValue}
                              </p>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  ))
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      disabled={isReadOnly || !isDirty || hasValidationErrors}
                      onClick={requestSave}
                    >
                      Save Changes
                    </Button>
                    {isDirty ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={isReadOnly}
                        onClick={discardEdits}
                      >
                        Discard Edits
                      </Button>
                    ) : null}
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={isReadOnly || !resolved.hasScopeOverride}
                    onClick={requestReset}
                  >
                    <RotateCcw className="me-1.5 h-3.5 w-3.5" />
                    Reset Scope to Defaults
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* Scope hierarchy & state cards */}
            <div className="grid gap-4 md:grid-cols-2">
              <Card>
                <CardHeader className="pb-2">
                  <span className="text-sm font-medium">3-Tier Override Hierarchy</span>
                </CardHeader>
                <CardContent className="text-xs">
                  <div className="rounded-md border p-3">
                    <div className="mb-1.5 flex items-center gap-2 font-medium text-foreground">
                      <SlidersHorizontal className="h-3.5 w-3.5" /> Resolution order
                    </div>
                    <ol className="space-y-1 text-muted-foreground">
                      <li>1. Factory schema default (lowest priority)</li>
                      <li>2. Global platform override ({selectedModuleId}:global)</li>
                      <li>
                        3. Tenant override (
                        {isKernel ? "disabled for Platform Kernel" : `${selectedModuleId}:<tenantId>`})
                      </li>
                    </ol>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <span className="text-sm font-medium">Sync &amp; Override State</span>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div className="rounded-md border bg-muted/20 p-3">
                    <div className="flex items-center gap-2 font-medium text-foreground">
                      <Activity className="h-3.5 w-3.5" /> {selectedModuleName} · {selectedTenantName}
                    </div>
                    <p className="mt-1 text-muted-foreground tabular-nums">
                      {modifiedCount} customized value(s).{" "}
                      {resolved.savedAt
                        ? `Last saved ${new Date(resolved.savedAt).toLocaleString()}.`
                        : "Using inherited/factory defaults."}
                    </p>
                  </div>
                  <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-muted-foreground">
                    <div className="flex items-center gap-2 font-medium text-foreground">
                      <Clock className="h-3.5 w-3.5" /> Change buffer
                    </div>
                    <p className="mt-1">
                      {hasValidationErrors
                        ? "Resolve inline validation errors before saving."
                        : isDirty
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

      {/* ══ Overrides & Audit Inspector Drawer ══ */}
      <Sheet open={inspectorOpen} onOpenChange={setInspectorOpen}>
        <SheetContent size="lg">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2">
              <History className="h-4 w-4 text-primary" />
              Overrides &amp; Audit — {selectedModuleName}
            </SheetTitle>
            <SheetDescription>
              Inspect all persisted override scopes, effective JSON payload, and recent settings audit events.
            </SheetDescription>
          </SheetHeader>

          <SheetBody className="space-y-5 text-xs">
            <DrawerSection
              title="Persisted Override Scopes"
              badge={
                <Badge variant="outline" className="text-[10px] tabular-nums">
                  {moduleOverrideScopes.length}
                </Badge>
              }
            >
              {moduleOverrideScopes.length === 0 ? (
                <p className="rounded-lg border border-dashed p-3 text-muted-foreground">
                  No overrides stored for {selectedModuleName} yet.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {moduleOverrideScopes.map((ov) => {
                    const label =
                      ov.tenantId === "global"
                        ? "Global Platform Default"
                        : tenants.find((t) => t.id === ov.tenantId)?.name ?? ov.tenantId;
                    const isCurrent = ov.tenantId === effectiveTenantId;
                    return (
                      <div
                        key={`${ov.moduleId}:${ov.tenantId}`}
                        className={cn(
                          "flex items-center justify-between gap-2 rounded-md border px-3 py-2",
                          isCurrent && "border-primary/40 bg-primary/5",
                        )}
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-foreground">{label}</p>
                          <p className="text-[10px] text-muted-foreground">
                            {Object.keys(ov.values).length} params · {ov.updatedBy} ·{" "}
                            {new Date(ov.updatedAt).toLocaleString()}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant={isCurrent ? "secondary" : "outline"}
                          className="h-6 px-2 text-[11px]"
                          onClick={() => {
                            setSelectedTenantId(ov.tenantId);
                            setInspectorOpen(false);
                          }}
                        >
                          {isCurrent ? "Active" : "Switch Scope"}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              )}
            </DrawerSection>

            <DrawerSection
              title="Effective JSON Payload"
              action={
                <DrawerCopyButton
                  value={JSON.stringify(effectivePayload, null, 2)}
                  label="Copy JSON"
                  toastTitle="Settings JSON copied"
                  variant="ghost"
                  className="h-6 px-2 text-[10px]"
                />
              }
            >
              <pre className="scrollbar-thin max-h-60 overflow-auto rounded-md border bg-muted/40 p-3 font-mono text-[11px]">
                {JSON.stringify(effectivePayload, null, 2)}
              </pre>
            </DrawerSection>

            <DrawerSection
              title="Recent Settings Audit Trail"
              badge={
                <Badge variant="outline" className="text-[10px] tabular-nums">
                  {moduleSettingsAudit.length}
                </Badge>
              }
            >
              {moduleSettingsAudit.length === 0 ? (
                <p className="rounded-lg border border-dashed p-3 text-muted-foreground">
                  No `module_settings.*` events logged for {selectedModuleName} yet.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {moduleSettingsAudit.map((ev) => (
                    <div key={ev.id} className="space-y-1 rounded-md border bg-muted/20 p-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-foreground">{ev.action}</span>
                        <StatusBadge tone={ev.severity === "warning" ? "warning" : "info"}>
                          {ev.severity}
                        </StatusBadge>
                      </div>
                      {ev.detail ? (
                        <p className="text-muted-foreground">{ev.detail}</p>
                      ) : null}
                      <p className="text-[10px] text-muted-foreground">
                        {ev.actor} · {new Date(ev.at).toLocaleString()}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </DrawerSection>
          </SheetBody>

          <SheetFooter className="sm:justify-between">
            <Button variant="outline" size="sm" onClick={() => setInspectorOpen(false)}>
              Close
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setInspectorOpen(false);
                navigate("platform-audit");
              }}
            >
              Open Platform Audit
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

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
          `${Object.keys(pendingAction?.afterState ?? {}).length} parameter(s) affected`,
        ]}
        tenantId={effectiveTenantId === "global" ? undefined : effectiveTenantId}
        approvalPayload={{
          moduleId: selectedModuleId,
          tenantId: effectiveTenantId,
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
