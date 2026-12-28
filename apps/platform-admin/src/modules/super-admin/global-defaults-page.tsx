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
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "@/hooks/use-toast";
import { usePlatform } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import { useConsoleStore, recordAudit } from "@/lib/platform/console-store";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import { challengeTypeLabel, getPhaseConfigs } from "@/lib/platform/challenge-catalog";
import {
  DOWNSTREAM_CONSUMERS,
  GLOBAL_DEFAULTS_STORAGE_KEY,
  GLOBAL_DEFAULT_CATEGORIES,
  GLOBAL_DEFAULT_SPECS,
  INITIAL_GLOBAL_DEFAULTS,
  POLICY_PRESETS,
  applyPolicyPreset,
  computeFleetDriftAgainstDefaults,
  mergeStoredGlobalDefaults,
  persistGlobalDefaults,
  validateAllGlobalDefaults,
  type GlobalDefaultEntry,
  type GlobalDefaultSpec,
  type GlobalDefaultValues,
  type PolicyPreset,
} from "@/lib/platform/global-defaults-catalog";
import { cn } from "@/lib/utils";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Building2,
  Download,
  Eye,
  GitCompare,
  History,
  Lock,
  Plus,
  RotateCcw,
  Save,
  Search,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Target,
  Unlock,
} from "lucide-react";

type DefaultsTab = "policies" | "drift" | "preview" | "history";
type StatusFilter = "all" | "customized" | "unsaved" | "locked" | "overridable";

interface PendingCommit {
  mode: "save" | "factory_reset";
  title: string;
  consequence: string;
  nextValues: GlobalDefaultValues;
  beforeState: Record<string, unknown>;
  afterState: Record<string, unknown>;
  summaryLines: string[];
}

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

function formatEntryValue(d: GlobalDefaultSpec, state: GlobalDefaultEntry): string {
  const val = d.isToggle ? (state.toggle ? "on" : "off") : state.value;
  return `${val}${!d.isToggle && d.unit ? ` ${d.unit}` : ""}`;
}

export function GlobalDefaultsPage() {
  const { user, pushNotification, navigate, isImpersonating } = usePlatform();
  const isReadOnly =
    isImpersonating || getRoleWorkspaceProfile(user).accessLevel === "Read-only review";
  const allTenants = useTenants();
  const liveTenants = useMemo(
    () => allTenants.filter((t) => t.id !== "platform"),
    [allTenants],
  );
  const consoleStore = useConsoleStore();

  const [values, setValues] = useState<GlobalDefaultValues>(INITIAL_GLOBAL_DEFAULTS);
  const [saved, setSaved] = useState<GlobalDefaultValues>(INITIAL_GLOBAL_DEFAULTS);
  const [activeTab, setActiveTab] = useState<DefaultsTab>("policies");
  const [categoryFilter, setCategoryFilter] = useState<string>("All");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedPreset, setSelectedPreset] = useState<string>("none");
  const [historyQuery, setHistoryQuery] = useState<string>("");
  const [inspectId, setInspectId] = useState<string | null>(null);
  const [pendingCommit, setPendingCommit] = useState<PendingCommit | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(GLOBAL_DEFAULTS_STORAGE_KEY);
      if (raw) {
        const merged = mergeStoredGlobalDefaults(JSON.parse(raw));
        setValues(merged);
        setSaved(merged);
      }
    } catch {
      /* ignore malformed storage */
    }
  }, []);

  const validationErrors = useMemo(() => validateAllGlobalDefaults(values), [values]);
  const validationErrorCount = Object.keys(validationErrors).length;
  const hasValidationErrors = validationErrorCount > 0;

  const changedIds = useMemo(
    () =>
      GLOBAL_DEFAULT_SPECS.filter(
        (d) =>
          values[d.id].value !== saved[d.id].value ||
          values[d.id].toggle !== saved[d.id].toggle ||
          values[d.id].locked !== saved[d.id].locked,
      ).map((d) => d.id),
    [values, saved],
  );
  const dirty = changedIds.length > 0;
  const changedCount = changedIds.length;

  const differsFromFactory = useMemo(
    () => JSON.stringify(saved) !== JSON.stringify(INITIAL_GLOBAL_DEFAULTS),
    [saved],
  );

  const customizedFromFactoryIds = useMemo(
    () =>
      new Set(
        GLOBAL_DEFAULT_SPECS.filter(
          (d) =>
            saved[d.id].value !== INITIAL_GLOBAL_DEFAULTS[d.id].value ||
            saved[d.id].toggle !== INITIAL_GLOBAL_DEFAULTS[d.id].toggle ||
            saved[d.id].locked !== INITIAL_GLOBAL_DEFAULTS[d.id].locked,
        ).map((d) => d.id),
      ),
    [saved],
  );

  const lockedCount = useMemo(
    () => GLOBAL_DEFAULT_SPECS.filter((d) => values[d.id].locked).length,
    [values],
  );

  const fleetDrift = useMemo(
    () => computeFleetDriftAgainstDefaults(liveTenants, values),
    [liveTenants, values],
  );

  const phaseConfigs = useMemo(() => getPhaseConfigs(), []);
  const liveDailyLimit = Number(values.d6?.value) || 5;
  const liveMaxLimit = Number(values.d7?.value) || 10;

  const phaseDriftRows = useMemo(
    () =>
      phaseConfigs.map((phase) => {
        const dailyAligned = phase.dailyDrawdownPct === liveDailyLimit;
        const maxAligned = phase.maxDrawdownPct === liveMaxLimit;
        return {
          phase,
          typeLabel: challengeTypeLabel(phase.challengeTypeId),
          dailyAligned,
          maxAligned,
          aligned: dailyAligned && maxAligned,
        };
      }),
    [phaseConfigs, liveDailyLimit, liveMaxLimit],
  );

  const fleetAlignmentStats = useMemo(() => {
    const tenantAligned = fleetDrift.reduce((s, r) => s + r.alignedCount, 0);
    const tenantTotal = fleetDrift.reduce((s, r) => s + r.totalChecks, 0);
    const lockedViolationCount = fleetDrift.reduce((s, r) => s + r.lockedViolations.length, 0);
    const phasesAligned = phaseDriftRows.filter((p) => p.aligned).length;
    const totalChecks = tenantTotal + phaseDriftRows.length;
    const totalAligned = tenantAligned + phasesAligned;
    const pct = totalChecks > 0 ? Math.round((totalAligned / totalChecks) * 100) : 100;
    return { pct, tenantAligned, tenantTotal, phasesAligned, phaseTotal: phaseDriftRows.length, lockedViolationCount };
  }, [fleetDrift, phaseDriftRows]);

  const visibleDefaults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return GLOBAL_DEFAULT_SPECS.filter((d) => {
      if (categoryFilter !== "All" && d.category !== categoryFilter) return false;
      if (statusFilter === "customized" && !customizedFromFactoryIds.has(d.id)) return false;
      if (statusFilter === "unsaved" && !changedIds.includes(d.id)) return false;
      if (statusFilter === "locked" && !values[d.id].locked) return false;
      if (statusFilter === "overridable" && values[d.id].locked) return false;
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.id.toLowerCase().includes(q) ||
        d.description.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q) ||
        (d.consumers ?? []).some((c) => c.label.toLowerCase().includes(q))
      );
    });
  }, [categoryFilter, statusFilter, searchQuery, customizedFromFactoryIds, changedIds, values]);

  const visibleCategories = useMemo(
    () => GLOBAL_DEFAULT_CATEGORIES.filter((c) => visibleDefaults.some((d) => d.category === c)),
    [visibleDefaults],
  );

  const auditRows = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    return consoleStore.audit
      .filter((ev) => ev.action.startsWith("global_defaults."))
      .filter((ev) => {
        if (!q) return true;
        return (
          ev.action.toLowerCase().includes(q) ||
          ev.actor.toLowerCase().includes(q) ||
          (ev.detail ?? "").toLowerCase().includes(q)
        );
      })
      .slice(0, 40);
  }, [consoleStore.audit, historyQuery]);

  const onboardingPreviewPayload = useMemo(
    () => ({
      storageKey: GLOBAL_DEFAULTS_STORAGE_KEY,
      createTenantHydration: {
        plan: values.d1.value,
        currency: values.d2.value,
        timezone: values.d3.value,
        firmType: values.d15.value,
        region: values.d16.value,
        trialDays: Number(values.d17.value) || 0,
        billingCycle: values.d18.value,
        drawdownModel: values.d19.value,
        defaultReleaseRing: values.d32.value,
      },
      platformGovernanceMirror: {
        requireAdmin2fa: values.d11.toggle,
        maxDailyDrawdownPct: Number(values.d6.value) || 5,
        minPayoutUsd: Number(values.d8.value) || 50,
        defaultPlan: values.d1.value,
      },
      lockedPolicyIds: GLOBAL_DEFAULT_SPECS.filter((d) => values[d.id].locked).map((d) => d.id),
    }),
    [values],
  );

  const inspectedSpec = inspectId
    ? GLOBAL_DEFAULT_SPECS.find((d) => d.id === inspectId) ?? null
    : null;

  const setValue = (id: string, patch: Partial<GlobalDefaultEntry>) => {
    if (isReadOnly) return;
    setValues((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  };

  const revertSingleToFactory = (id: string) => {
    if (isReadOnly) return;
    setValues((prev) => ({ ...prev, [id]: { ...INITIAL_GLOBAL_DEFAULTS[id] } }));
  };

  const handleApplyPreset = () => {
    if (isReadOnly || selectedPreset === "none") return;
    const preset = POLICY_PRESETS.find((p) => p.id === selectedPreset);
    if (!preset) return;
    setValues((prev) => applyPolicyPreset(prev, preset.id as PolicyPreset["id"]));
    toast({
      title: `Applied "${preset.label}" preset`,
      description: "Review draft changes and click Save defaults to commit.",
    });
  };

  const handleLockSecurityAndRisk = () => {
    if (isReadOnly) return;
    setValues((prev) => {
      const next = { ...prev };
      for (const spec of GLOBAL_DEFAULT_SPECS) {
        if (spec.category === "Security" || spec.category === "Risk") {
          next[spec.id] = { ...next[spec.id], locked: true };
        }
      }
      return next;
    });
    toast({
      title: "Security & Risk policies locked in draft",
      description: "Save defaults to enforce non-overridable locks.",
    });
  };

  const formatEntryAudit = (d: GlobalDefaultSpec, state: GlobalDefaultEntry) =>
    `${formatEntryValue(d, state)} (${state.locked ? "locked" : "overridable"})`;

  const requestSave = () => {
    if (isReadOnly || !dirty) return;
    if (hasValidationErrors) {
      toast({
        title: "Fix validation errors before saving",
        description: `${validationErrorCount} setting${validationErrorCount === 1 ? "" : "s"} need attention.`,
        variant: "destructive",
      });
      return;
    }
    const beforeState: Record<string, unknown> = {};
    const afterState: Record<string, unknown> = {};
    const summaryLines: string[] = [];
    for (const d of GLOBAL_DEFAULT_SPECS) {
      if (!changedIds.includes(d.id)) continue;
      beforeState[d.name] = formatEntryAudit(d, saved[d.id]);
      afterState[d.name] = formatEntryAudit(d, values[d.id]);
      const lockNote =
        values[d.id].locked !== saved[d.id].locked
          ? ` [${values[d.id].locked ? "locked" : "overridable"}]`
          : "";
      summaryLines.push(
        `${d.name}: ${formatEntryValue(d, saved[d.id])} to ${formatEntryValue(d, values[d.id])}${lockNote}`,
      );
    }
    setPendingCommit({
      mode: "save",
      title: `Save ${summaryLines.length} global default${summaryLines.length === 1 ? "" : "s"}`,
      consequence:
        "Persists updated defaults for newly onboarded tenants and updates live risk-default checks in Challenge Programs.",
      nextValues: values,
      beforeState,
      afterState,
      summaryLines,
    });
  };

  const requestFactoryReset = () => {
    if (isReadOnly || !differsFromFactory) return;
    const beforeState: Record<string, unknown> = {};
    const afterState: Record<string, unknown> = {};
    const summaryLines: string[] = [];
    for (const d of GLOBAL_DEFAULT_SPECS) {
      const s = saved[d.id];
      const f = INITIAL_GLOBAL_DEFAULTS[d.id];
      if (s.value !== f.value || s.toggle !== f.toggle || s.locked !== f.locked) {
        beforeState[d.name] = formatEntryAudit(d, s);
        afterState[d.name] = formatEntryAudit(d, f);
        summaryLines.push(`${d.name} reset to factory default`);
      }
    }
    setPendingCommit({
      mode: "factory_reset",
      title: "Restore all global defaults to factory values",
      consequence:
        "Overwrites all customized platform defaults back to canonical baseline values across future tenant provisioning.",
      nextValues: INITIAL_GLOBAL_DEFAULTS,
      beforeState,
      afterState,
      summaryLines,
    });
  };

  const handleExecuteCommit = (reason: string) => {
    if (!pendingCommit) return;
    setValues(pendingCommit.nextValues);
    setSaved(pendingCommit.nextValues);
    persistGlobalDefaults(pendingCommit.nextValues);

    if (pendingCommit.mode === "factory_reset") {
      recordAudit({
        actor: user?.name ?? "Platform Admin",
        action: "global_defaults.factory_reset",
        target: "global_defaults",
        severity: "warning",
        detail: `Restored all ${GLOBAL_DEFAULT_SPECS.length} global defaults to platform factory values · Reason: ${reason}`,
      });
      toast({
        title: "Factory defaults restored",
        description: "All platform defaults reset to baseline configuration.",
      });
    } else {
      recordAudit({
        actor: user?.name ?? "Platform Admin",
        action: "global_defaults.updated",
        target: "global_defaults",
        severity: "info",
        detail: `Updated ${pendingCommit.summaryLines.length} platform default${pendingCommit.summaryLines.length === 1 ? "" : "s"} — ${pendingCommit.summaryLines.join("; ")} · Reason: ${reason}`,
      });
      pushNotification({
        title: "Global defaults saved",
        message: `${pendingCommit.summaryLines.length} default${pendingCommit.summaryLines.length === 1 ? "" : "s"} updated — applies to new tenants only.`,
        severity: "success",
        module: "super-admin",
      });
      toast({
        title: "Defaults saved",
        description: `${pendingCommit.summaryLines.length} change${pendingCommit.summaryLines.length === 1 ? "" : "s"} persisted and recorded in the audit log.`,
      });
    }
    setPendingCommit(null);
  };

  const handleDiscard = () => {
    setValues(saved);
    toast({
      title: "Changes discarded",
      description: "Defaults restored to the last saved state.",
    });
  };

  const handleExportCsv = () => {
    exportToCsv(
      GLOBAL_DEFAULT_SPECS,
      [
        { key: "id", header: "ID", value: (d) => d.id },
        { key: "category", header: "Category", value: (d) => d.category },
        { key: "name", header: "Setting Name", value: (d) => d.name },
        {
          key: "value",
          header: "Current Value",
          value: (d) => (d.isToggle ? (values[d.id].toggle ? "true" : "false") : values[d.id].value),
        },
        { key: "unit", header: "Unit", value: (d) => d.unit ?? "" },
        { key: "locked", header: "Lock Policy", value: (d) => (values[d.id].locked ? "Locked" : "Overridable") },
        { key: "factory", header: "Factory Value", value: (d) => formatEntryValue(d, INITIAL_GLOBAL_DEFAULTS[d.id]) },
        { key: "description", header: "Description", value: (d) => d.description },
      ],
      `global-defaults-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const handleExportJson = () => {
    downloadJsonFile(`global-defaults-${new Date().toISOString().slice(0, 10)}.json`, {
      exportedAt: new Date().toISOString(),
      storageKey: GLOBAL_DEFAULTS_STORAGE_KEY,
      totalSettings: GLOBAL_DEFAULT_SPECS.length,
      values,
    });
    toast({
      title: "JSON exported",
      description: `Downloaded ${GLOBAL_DEFAULT_SPECS.length} global default settings.`,
    });
  };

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
                  hasValidationErrors
                    ? "border-rose-600/35 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : dirty
                      ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    hasValidationErrors
                      ? "bg-rose-600 dark:bg-rose-400"
                      : dirty
                        ? "bg-amber-600 dark:bg-amber-400"
                        : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {hasValidationErrors
                  ? `${validationErrorCount} validation error${validationErrorCount === 1 ? "" : "s"}`
                  : dirty
                    ? `${changedCount} unsaved change${changedCount === 1 ? "" : "s"}`
                    : "Platform defaults persisted"}
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
              <DrawerCopyButton
                value={GLOBAL_DEFAULTS_STORAGE_KEY}
                label={GLOBAL_DEFAULTS_STORAGE_KEY}
                toastTitle="Storage key copied"
                variant="ghost"
                className="h-6 px-1.5 font-mono text-[10px] text-muted-foreground"
              />
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Global Defaults
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Canonical baseline policies across all 7 platform domains — with cross-field validation, policy presets, live fleet &amp; challenge drift checks, and lock enforcement.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("challenge-programs")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Target className="h-3.5 w-3.5" /> Challenge Programs
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("create-tenant")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" /> Create Tenant
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("tenant-blueprints")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <GitCompare className="h-3.5 w-3.5" /> Tenant Blueprints
            </Button>
            {differsFromFactory && !dirty ? (
              <Button
                variant="outline"
                size="sm"
                disabled={isReadOnly}
                onClick={requestFactoryReset}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Factory defaults
              </Button>
            ) : null}
            {dirty ? (
              <Button
                variant="outline"
                size="sm"
                disabled={isReadOnly}
                onClick={handleDiscard}
                className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Discard
              </Button>
            ) : null}
            <Button
              size="sm"
              onClick={requestSave}
              disabled={isReadOnly || !dirty || hasValidationErrors}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Save className="h-3.5 w-3.5" /> Save defaults
              {dirty ? ` (${changedCount})` : ""}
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
          <DrawerReadOnlyNotice message="Read-only mode active — editing defaults, applying presets, toggling locks, or restoring factory values is disabled." />
        ) : null}

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Global defaults metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Policy Defaults</span>
              <Settings2 className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {GLOBAL_DEFAULT_SPECS.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
              Across {GLOBAL_DEFAULT_CATEGORIES.length} policy categories
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setActiveTab("policies");
              setStatusFilter((prev) => (prev === "locked" ? "all" : "locked"));
            }}
            className={cn(
              "flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40",
              statusFilter === "locked" && activeTab === "policies" && "ring-1 ring-primary/40",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Locked Policies</span>
              <Lock className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {lockedCount} <span className="text-sm font-normal text-muted-foreground">/ {GLOBAL_DEFAULT_SPECS.length}</span>
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Non-overridable by prop firms
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab("policies");
              setStatusFilter((prev) => (prev === "customized" ? "all" : "customized"));
            }}
            className={cn(
              "flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40",
              statusFilter === "customized" && activeTab === "policies" && "ring-1 ring-primary/40",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Customized vs Factory</span>
              <SlidersHorizontal className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {customizedFromFactoryIds.size}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {changedCount > 0 ? `${changedCount} unsaved draft edit(s)` : "All saved edits synced"}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("drift")}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40",
              fleetAlignmentStats.lockedViolationCount > 0 ? "border-amber-500/45" : "border-border/80",
              activeTab === "drift" && "ring-1 ring-primary/40",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Fleet Alignment</span>
              <ShieldCheck
                className={cn(
                  "h-4 w-4 shrink-0",
                  fleetAlignmentStats.lockedViolationCount > 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-emerald-700 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {fleetAlignmentStats.pct}%
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
              {fleetAlignmentStats.lockedViolationCount > 0
                ? `${fleetAlignmentStats.lockedViolationCount} locked violation(s)`
                : `${fleetAlignmentStats.phasesAligned}/${fleetAlignmentStats.phaseTotal} phases in sync`}
            </p>
          </button>
        </section>

        {/* ══ ZONE 3: 4-Tab Workspace ══ */}
        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as DefaultsTab)} className="space-y-4">
          <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 p-1">
            <TabsTrigger value="policies" className="gap-1.5 text-xs">
              <Settings2 className="h-3.5 w-3.5" />
              Policy Defaults ({GLOBAL_DEFAULT_SPECS.length})
            </TabsTrigger>
            <TabsTrigger value="drift" className="gap-1.5 text-xs">
              <GitCompare className="h-3.5 w-3.5" />
              Live Fleet &amp; Challenge Drift
            </TabsTrigger>
            <TabsTrigger value="preview" className="gap-1.5 text-xs">
              <Building2 className="h-3.5 w-3.5" />
              Onboarding Preview &amp; Consumers
            </TabsTrigger>
            <TabsTrigger value="history" className="gap-1.5 text-xs">
              <History className="h-3.5 w-3.5" />
              Change History &amp; Audit ({auditRows.length})
            </TabsTrigger>
          </TabsList>

          {/* ── Tab 1: Policy Defaults ── */}
          <TabsContent value="policies" className="mt-0 space-y-4">
            <div className="space-y-3 rounded-xl border border-border/80 bg-card p-3.5">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="relative max-w-md flex-1">
                  <Search className="pointer-events-none absolute start-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search default keys, names, descriptions, consumers…"
                    className="h-8 ps-8 text-xs"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Select value={selectedPreset} onValueChange={setSelectedPreset}>
                    <SelectTrigger className="h-8 w-48 text-xs" aria-label="Select baseline preset">
                      <SelectValue placeholder="Choose baseline preset" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Choose baseline preset…</SelectItem>
                      {POLICY_PRESETS.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={isReadOnly || selectedPreset === "none"}
                    onClick={handleApplyPreset}
                    className="h-8 text-xs"
                  >
                    Apply Preset
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={isReadOnly}
                    onClick={handleLockSecurityAndRisk}
                    className="h-8 gap-1.5 text-xs"
                  >
                    <Lock className="h-3.5 w-3.5" /> Lock Security &amp; Risk
                  </Button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-2.5">
                {(
                  [
                    { id: "all", label: `All (${GLOBAL_DEFAULT_SPECS.length})` },
                    { id: "customized", label: `Modified vs Factory (${customizedFromFactoryIds.size})` },
                    { id: "unsaved", label: `Unsaved (${changedCount})` },
                    { id: "locked", label: `Locked (${lockedCount})` },
                    { id: "overridable", label: `Overridable (${GLOBAL_DEFAULT_SPECS.length - lockedCount})` },
                  ] as Array<{ id: StatusFilter; label: string }>
                ).map((pill) => (
                  <Button
                    key={pill.id}
                    size="sm"
                    variant={statusFilter === pill.id ? "default" : "outline"}
                    onClick={() => setStatusFilter(pill.id)}
                    className="h-7 px-2.5 text-xs"
                  >
                    {pill.label}
                  </Button>
                ))}

                <Separator orientation="vertical" className="mx-1 hidden h-5 sm:block" />

                {["All", ...GLOBAL_DEFAULT_CATEGORIES].map((cat) => (
                  <Button
                    key={cat}
                    size="sm"
                    variant={categoryFilter === cat ? "secondary" : "ghost"}
                    onClick={() => setCategoryFilter(cat)}
                    className="h-7 px-2.5 text-xs"
                  >
                    {cat}
                  </Button>
                ))}
              </div>
            </div>

            {hasValidationErrors ? (
              <div className="flex items-start gap-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-900 dark:text-rose-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                <div>
                  <p className="font-semibold">
                    {validationErrorCount} validation issue{validationErrorCount === 1 ? "" : "s"} blocking save
                  </p>
                  <p className="mt-0.5 text-rose-800/90 dark:text-rose-300/90">
                    Resolve the highlighted fields below (including cross-field checks like <code>d6 ≤ d7</code> and <code>d8 ≤ d9</code>) to save defaults.
                  </p>
                </div>
              </div>
            ) : null}

            {visibleCategories.length === 0 ? (
              <Card>
                <CardContent className="py-10 text-center text-sm text-muted-foreground">
                  No global defaults match the active filter.
                  <div className="mt-3">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setSearchQuery("");
                        setCategoryFilter("All");
                        setStatusFilter("all");
                      }}
                    >
                      Clear filters
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ) : (
              visibleCategories.map((cat) => (
                <Card key={cat}>
                  <CardHeader className="pb-2">
                    <span className="font-serif text-base font-semibold">{cat}</span>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {visibleDefaults
                      .filter((d) => d.category === cat)
                      .map((d) => {
                        const current = values[d.id];
                        const factory = INITIAL_GLOBAL_DEFAULTS[d.id];
                        const isLocked = current.locked;
                        const isUnsaved = changedIds.includes(d.id);
                        const isCustomized = customizedFromFactoryIds.has(d.id);
                        const differsFactory =
                          current.value !== factory.value ||
                          current.toggle !== factory.toggle ||
                          current.locked !== factory.locked;
                        const err = validationErrors[d.id];

                        return (
                          <div
                            key={d.id}
                            className={cn(
                              "flex flex-col gap-3 rounded-lg border border-transparent border-b-border pb-3 last:border-b-0 last:pb-0 lg:flex-row lg:items-center",
                              err && "border-rose-500/40 bg-rose-500/[0.03] p-2.5",
                            )}
                          >
                            <div className="min-w-[220px] flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Label className="text-sm font-medium">{d.name}</Label>
                                <span className="font-mono text-[10px] text-muted-foreground">{d.id}</span>
                                {d.unit ? (
                                  <span className="font-mono text-[10px] text-muted-foreground">({d.unit})</span>
                                ) : null}
                                {d.min !== undefined || d.max !== undefined ? (
                                  <span className="font-mono text-[10px] text-muted-foreground">
                                    [{d.min ?? "−∞"}..{d.max ?? "∞"}]
                                  </span>
                                ) : null}
                                {isUnsaved ? (
                                  <Badge variant="outline" className="h-4 border-amber-500/40 bg-amber-500/10 px-1.5 text-[9px] text-amber-800 dark:text-amber-300">
                                    Unsaved
                                  </Badge>
                                ) : isCustomized ? (
                                  <Badge variant="outline" className="h-4 px-1.5 text-[9px]">
                                    Customized
                                  </Badge>
                                ) : null}
                              </div>
                              <p className="text-xs text-muted-foreground">{d.description}</p>
                              {(d.consumers ?? []).length > 0 ? (
                                <div className="flex flex-wrap gap-1 pt-0.5">
                                  {(d.consumers ?? []).map((c) => (
                                    <button
                                      key={c.viewId}
                                      type="button"
                                      onClick={() => navigate(c.viewId)}
                                      className="inline-flex items-center gap-0.5 rounded border border-border/60 bg-muted/30 px-1.5 py-0.5 text-[10px] text-muted-foreground hover:border-primary/40 hover:text-primary"
                                    >
                                      {c.label}
                                      <ArrowUpRight className="h-2.5 w-2.5" />
                                    </button>
                                  ))}
                                </div>
                              ) : null}
                              {err ? (
                                <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                                  {err}
                                </p>
                              ) : null}
                            </div>

                            <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
                              {d.isToggle ? (
                                <Switch
                                  checked={current.toggle}
                                  disabled={isReadOnly}
                                  onCheckedChange={(c) => setValue(d.id, { toggle: c })}
                                  aria-label={d.name}
                                />
                              ) : d.type === "select" ? (
                                <Select
                                  value={current.value}
                                  disabled={isReadOnly}
                                  onValueChange={(v) => setValue(d.id, { value: v })}
                                >
                                  <SelectTrigger className="h-8 w-40 text-xs" aria-label={d.name}>
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {d.options?.map((o) => (
                                      <SelectItem key={o} value={o}>
                                        {o}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              ) : (
                                <Input
                                  className={cn(
                                    "h-8 w-40 font-mono text-xs tabular-nums",
                                    err && "border-rose-500",
                                  )}
                                  disabled={isReadOnly}
                                  value={current.value}
                                  min={d.min}
                                  max={d.max}
                                  onChange={(e) => setValue(d.id, { value: e.target.value })}
                                  aria-label={d.name}
                                  type={d.type === "number" ? "number" : "text"}
                                />
                              )}

                              <Button
                                type="button"
                                size="sm"
                                disabled={isReadOnly}
                                variant={isLocked ? "secondary" : "ghost"}
                                className={cn(
                                  "h-8 w-28 justify-center gap-1.5 text-xs",
                                  isLocked ? "text-amber-700 dark:text-amber-300" : "text-muted-foreground",
                                )}
                                onClick={() => setValue(d.id, { locked: !isLocked })}
                              >
                                {isLocked ? (
                                  <>
                                    <Lock className="h-3.5 w-3.5" /> Locked
                                  </>
                                ) : (
                                  <>
                                    <Unlock className="h-3.5 w-3.5" /> Overridable
                                  </>
                                )}
                              </Button>

                              {differsFactory ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  disabled={isReadOnly}
                                  onClick={() => revertSingleToFactory(d.id)}
                                  className="h-8 px-2 text-xs"
                                  title="Revert to factory value"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" />
                                </Button>
                              ) : null}

                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setInspectId(d.id)}
                                className="h-8 px-2 text-xs"
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                  </CardContent>
                </Card>
              ))
            )}
          </TabsContent>

          {/* ── Tab 2: Live Fleet & Challenge Drift ── */}
          <TabsContent value="drift" className="mt-0 space-y-4">
            <Card>
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-serif text-base font-semibold">Tenant Baseline Alignment</h2>
                    <p className="text-xs text-muted-foreground">
                      Compares live tenants against current global defaults for plan, currency, timezone, archetype, region, drawdown model, and billing cycle.
                    </p>
                  </div>
                  <Badge variant="outline" className="font-mono text-[11px] tabular-nums">
                    {fleetAlignmentStats.tenantAligned}/{fleetAlignmentStats.tenantTotal} checks aligned
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Tenant</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-end">Alignment</TableHead>
                        <TableHead>Drifted Fields</TableHead>
                        <TableHead className="text-end">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {fleetDrift.map((row) => (
                        <TableRow key={row.tenantId}>
                          <TableCell>
                            <p className="text-xs font-semibold text-foreground">{row.tenantName}</p>
                            <p className="font-mono text-[10px] capitalize text-muted-foreground">{row.plan}</p>
                          </TableCell>
                          <TableCell>
                            {row.lockedViolations.length > 0 ? (
                              <StatusBadge tone="danger">Locked Violation</StatusBadge>
                            ) : row.driftedFields.length > 0 ? (
                              <StatusBadge tone="warning">Drifted</StatusBadge>
                            ) : (
                              <StatusBadge tone="success">Aligned</StatusBadge>
                            )}
                          </TableCell>
                          <TableCell className="text-end font-mono text-xs tabular-nums">
                            {row.alignedCount}/{row.totalChecks}
                          </TableCell>
                          <TableCell>
                            {row.driftedFields.length === 0 ? (
                              <span className="text-xs text-muted-foreground">Fully aligned with defaults</span>
                            ) : (
                              <div className="flex flex-wrap gap-1">
                                {row.driftedFields.map((df) => (
                                  <Badge
                                    key={df.key}
                                    variant="outline"
                                    className={cn(
                                      "font-mono text-[10px]",
                                      df.locked && "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300",
                                    )}
                                  >
                                    {df.label}: {df.actual} ≠ {df.expected}
                                  </Badge>
                                ))}
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="text-end">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 px-2.5 text-xs"
                              onClick={() => navigate("tenant-detail", { id: row.tenantId })}
                            >
                              Open Tenant
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-serif text-base font-semibold">Challenge Phase Risk Alignment</h2>
                    <p className="text-xs text-muted-foreground">
                      Live comparison against Daily Drawdown (<code>d6 = {liveDailyLimit}%</code>) and Max Drawdown (<code>d7 = {liveMaxLimit}%</code>).
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    onClick={() => navigate("challenge-programs")}
                  >
                    Open Challenge Programs
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Challenge Type / Phase</TableHead>
                        <TableHead className="text-end">Daily DD</TableHead>
                        <TableHead className="text-end">Max DD</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {phaseDriftRows.map(({ phase, typeLabel, dailyAligned, maxAligned, aligned }) => (
                        <TableRow key={phase.id}>
                          <TableCell>
                            <p className="text-xs font-semibold text-foreground">{typeLabel}</p>
                            <p className="text-[10px] text-muted-foreground">{phase.phaseName}</p>
                          </TableCell>
                          <TableCell className={cn("text-end font-mono text-xs tabular-nums", !dailyAligned && "font-semibold text-amber-700 dark:text-amber-400")}>
                            {phase.dailyDrawdownPct}%
                          </TableCell>
                          <TableCell className={cn("text-end font-mono text-xs tabular-nums", !maxAligned && "font-semibold text-amber-700 dark:text-amber-400")}>
                            {phase.maxDrawdownPct}%
                          </TableCell>
                          <TableCell>
                            <StatusBadge tone={aligned ? "success" : "warning"}>
                              {aligned ? "In Sync" : "Drifted"}
                            </StatusBadge>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* ── Tab 3: Onboarding Preview & Consumers ── */}
          <TabsContent value="preview" className="mt-0 space-y-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                <div>
                  <h2 className="font-serif text-base font-semibold">Live Onboarding Payload Preview</h2>
                  <p className="text-xs text-muted-foreground">
                    Exact baseline snapshot hydrated into <code>create-tenant-page</code> and mirrored to <code>@pfaas/platform-core</code>.
                  </p>
                </div>
                <DrawerCopyButton
                  value={JSON.stringify(onboardingPreviewPayload, null, 2)}
                  label="Copy JSON"
                  toastTitle="Preview payload copied"
                  variant="outline"
                  className="h-7 px-2.5 text-xs"
                />
              </CardHeader>
              <CardContent>
                <pre className="scrollbar-thin max-h-80 overflow-auto rounded-md border bg-muted/40 p-3 font-mono text-[11px]">
                  {JSON.stringify(onboardingPreviewPayload, null, 2)}
                </pre>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <h2 className="font-serif text-base font-semibold">Downstream Consumers</h2>
                <p className="text-xs text-muted-foreground">
                  Platform Admin consoles that read or validate against Global Defaults.
                </p>
              </CardHeader>
              <CardContent className="grid gap-3 md:grid-cols-2">
                {DOWNSTREAM_CONSUMERS.map((consumer) => (
                  <button
                    key={consumer.viewId}
                    type="button"
                    onClick={() => navigate(consumer.viewId)}
                    className="flex flex-col items-start gap-1.5 rounded-lg border bg-muted/20 p-3 text-start transition-colors hover:border-primary/50"
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-foreground">{consumer.label}</span>
                      <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground" />
                    </div>
                    <p className="text-[11px] text-muted-foreground">{consumer.description}</p>
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {consumer.keys.map((k) => (
                        <Badge key={k} variant="outline" className="font-mono text-[9px]">
                          {k}
                        </Badge>
                      ))}
                    </div>
                  </button>
                ))}
              </CardContent>
            </Card>
          </TabsContent>

          {/* ── Tab 4: Change History & Audit ── */}
          <TabsContent value="history" className="mt-0 space-y-4">
            <Card>
              <CardHeader className="space-y-3 pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <History className="h-4 w-4 text-primary" />
                    <div>
                      <h2 className="text-sm font-semibold">Global Defaults Audit Trail</h2>
                      <p className="text-[11px] text-muted-foreground">
                        Every <code>global_defaults.*</code> commit and factory reset recorded in Platform Audit.
                      </p>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    onClick={() => navigate("platform-audit")}
                  >
                    Platform Audit Log
                  </Button>
                </div>
                <div className="relative max-w-md">
                  <Search className="pointer-events-none absolute start-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    value={historyQuery}
                    onChange={(e) => setHistoryQuery(e.target.value)}
                    placeholder="Filter audit records…"
                    className="h-7 ps-8 text-xs"
                  />
                </div>
              </CardHeader>
              <CardContent>
                {auditRows.length === 0 ? (
                  <p className="rounded-lg border border-dashed py-8 text-center text-xs text-muted-foreground">
                    No <code>global_defaults.*</code> events recorded in this session yet.
                  </p>
                ) : (
                  <ul className="divide-y divide-border/60">
                    {auditRows.map((ev) => (
                      <li key={ev.id} className="flex flex-col justify-between gap-1.5 py-2.5 text-xs sm:flex-row sm:items-start">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono font-semibold text-foreground">{ev.action}</span>
                            <StatusBadge tone={ev.severity === "warning" ? "warning" : "info"}>
                              {ev.severity}
                            </StatusBadge>
                          </div>
                          {ev.detail ? <p className="text-foreground/90">{ev.detail}</p> : null}
                          <p className="text-[11px] text-muted-foreground">Actor: {ev.actor}</p>
                        </div>
                        <span className="shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground">
                          {new Date(ev.at).toLocaleString()}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </PageContent>

      {/* ══ Policy Inspector Drawer (size="lg") ══ */}
      <Sheet open={inspectedSpec !== null} onOpenChange={(o) => !o && setInspectId(null)}>
        <SheetContent size="lg">
          {inspectedSpec ? (
            <>
              <SheetHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <SheetTitle>{inspectedSpec.name}</SheetTitle>
                  <DrawerCopyButton
                    value={inspectedSpec.id}
                    label={inspectedSpec.id}
                    toastTitle="Setting ID copied"
                    variant="ghost"
                    className="h-6 px-1.5 font-mono text-[10px]"
                  />
                </div>
                <SheetDescription>{inspectedSpec.description}</SheetDescription>
              </SheetHeader>

              <SheetBody className="space-y-5 text-xs">
                <DrawerSection title="Factory vs Saved vs Draft">
                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="rounded-lg border bg-muted/20 p-3">
                      <p className="text-[10px] uppercase text-muted-foreground">Factory</p>
                      <p className="mt-1 font-mono font-semibold text-foreground">
                        {formatEntryValue(inspectedSpec, INITIAL_GLOBAL_DEFAULTS[inspectedSpec.id])}
                      </p>
                      <p className="mt-0.5 text-[10px] text-muted-foreground">
                        {INITIAL_GLOBAL_DEFAULTS[inspectedSpec.id].locked ? "Locked" : "Overridable"}
                      </p>
                    </div>
                    <div className="rounded-lg border bg-muted/20 p-3">
                      <p className="text-[10px] uppercase text-muted-foreground">Saved</p>
                      <p className="mt-1 font-mono font-semibold text-foreground">
                        {formatEntryValue(inspectedSpec, saved[inspectedSpec.id])}
                      </p>
                      <p className="mt-0.5 text-[10px] text-muted-foreground">
                        {saved[inspectedSpec.id].locked ? "Locked" : "Overridable"}
                      </p>
                    </div>
                    <div className="rounded-lg border border-primary/30 bg-primary/5 p-3">
                      <p className="text-[10px] uppercase text-primary">Draft</p>
                      <p className="mt-1 font-mono font-semibold text-foreground">
                        {formatEntryValue(inspectedSpec, values[inspectedSpec.id])}
                      </p>
                      <p className="mt-0.5 text-[10px] text-muted-foreground">
                        {values[inspectedSpec.id].locked ? "Locked" : "Overridable"}
                      </p>
                    </div>
                  </div>
                </DrawerSection>

                <DrawerSection title="Constraints & Governance">
                  <div className="space-y-2 rounded-lg border p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">Category</span>
                      <Badge variant="outline" className="text-[10px]">{inspectedSpec.category}</Badge>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">Input Type</span>
                      <span className="font-mono font-medium">{inspectedSpec.type}</span>
                    </div>
                    {inspectedSpec.min !== undefined || inspectedSpec.max !== undefined ? (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-muted-foreground">Bounds</span>
                        <span className="font-mono font-medium">
                          [{inspectedSpec.min ?? "−∞"} .. {inspectedSpec.max ?? "∞"}] {inspectedSpec.unit ?? ""}
                        </span>
                      </div>
                    ) : null}
                    <div className="flex items-center justify-between gap-2 border-t pt-2">
                      <span className="font-medium text-foreground">Lock Tenant Overrides</span>
                      <Switch
                        checked={values[inspectedSpec.id].locked}
                        disabled={isReadOnly}
                        aria-label={`Lock ${inspectedSpec.name}`}
                        onCheckedChange={(checked) => setValue(inspectedSpec.id, { locked: checked })}
                      />
                    </div>
                    {validationErrors[inspectedSpec.id] ? (
                      <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                        <Activity className="me-1 inline h-3 w-3" />
                        {validationErrors[inspectedSpec.id]}
                      </p>
                    ) : null}
                  </div>
                </DrawerSection>

                {(inspectedSpec.consumers ?? []).length > 0 ? (
                  <DrawerSection title="Downstream Consumers">
                    <div className="grid gap-1.5 sm:grid-cols-2">
                      {(inspectedSpec.consumers ?? []).map((c) => (
                        <button
                          key={c.viewId}
                          type="button"
                          onClick={() => {
                            setInspectId(null);
                            navigate(c.viewId);
                          }}
                          className="flex items-center justify-between gap-2 rounded-md border bg-muted/20 px-2.5 py-2 text-start hover:border-primary/50 hover:text-primary"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-foreground">{c.label}</p>
                            <p className="truncate font-mono text-[10px] text-muted-foreground">{c.viewId}</p>
                          </div>
                          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        </button>
                      ))}
                    </div>
                  </DrawerSection>
                ) : null}
              </SheetBody>

              <SheetFooter className="flex-wrap sm:justify-between">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={isReadOnly}
                  onClick={() => revertSingleToFactory(inspectedSpec.id)}
                >
                  <RotateCcw className="me-1.5 h-3.5 w-3.5" /> Revert to Factory
                </Button>
                <Button size="sm" variant="outline" onClick={() => setInspectId(null)}>
                  Close
                </Button>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      <SensitiveActionDialog
        open={pendingCommit !== null}
        onOpenChange={(open) => {
          if (!open) setPendingCommit(null);
        }}
        actionKey="global_defaults.update"
        title={pendingCommit?.title ?? "Update global defaults"}
        consequence={pendingCommit?.consequence ?? "Persists global platform default values."}
        blastRadius={pendingCommit?.summaryLines ?? ["Applies to future tenant onboarding"]}
        approvalPayload={{ nextDefaults: pendingCommit?.nextValues }}
        beforeState={pendingCommit?.beforeState}
        afterState={pendingCommit?.afterState}
        requireReason
        onExecute={handleExecuteCommit}
      />
    </Page>
  );
}
