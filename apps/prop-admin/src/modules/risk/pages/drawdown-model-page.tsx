"use client";

/**
 * Drawdown Model Page (`?view=drawdown-model`).
 *
 * Institutional prop-firm drawdown configuration & live floor-monitoring desk:
 * - Static & Trailing drawdown CRUD with strict daily < max validation
 * - Program-scope preservation (fixes bug where editing wiped `appliesToPrograms`)
 * - Trailing Floor Lock-at-Breakeven, Daily Loss Basis, Auto-Flatten Soft Buffer,
 *   Phase Scope, and Watermark Recalculation Interval controls
 * - Conflict detector (no active config, global default overlap, program collision, invalid limits)
 * - Live Account Watermark & Floor Monitor with timezone-aware reset countdown
 * - One-click Load into Stress-Tester, Clone, Delete confirmation, CSV export, & RBAC gating
 */

import { useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Clock,
  Copy,
  Download,
  Filter,
  FlaskConical,
  Lock,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { DataTable, type Column } from "@/components/platform/data-table";
import {
  MetricCard,
  Page,
  PageContent,
  PageHeader,
} from "@/components/platform/page";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import {
  addDrawdownConfig,
  getDrawdownConfigs,
  getDrawdownStats,
  removeDrawdownConfig,
  updateDrawdownConfig,
  useDrawdownVersion,
  type DrawdownConfig,
  type DrawdownType,
  type ResetMethod,
} from "@/lib/drawdown-model-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import { getTenantAccounts } from "@/lib/platform/mock-data";
import { hasPermission } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import { cn } from "@/lib/utils";
import { DrawdownStressTester } from "../components/drawdown-stress-tester";
import {
  DEFAULT_DRAWDOWN_EXTENSION,
  buildDrawdownConfigsCsvRows,
  buildDrawdownModelReport,
  computeNextResetCountdown,
  dailyLossBasisLabel,
  filterDrawdownConfigs,
  validateDrawdownConfigInput,
  type AccountWatermarkRow,
  type DailyLossBasis,
  type DrawdownPhaseScope,
  type WatermarkRiskBand,
} from "../drawdown-model-logic";
import {
  removeDrawdownExtension,
  saveDrawdownExtension,
  useDrawdownModelOpsState,
} from "../drawdown-model-ops-store";

const PROGRAM_OPTIONS = [
  "2-Step Standard",
  "1-Step Express",
  "Instant Funded",
  "Futures Eval",
] as const;

interface ConfigFormState {
  name: string;
  description: string;
  drawdownType: DrawdownType;
  maxDrawdownPct: number;
  dailyDrawdownPct: number;
  resetTime: string;
  resetTimezone: string;
  resetMethod: ResetMethod;
  watermarkSource: "equity" | "balance";
  recalculationIntervalHours: number;
  appliesToPrograms: string[];
  lockAtStartingBalance: boolean;
  dailyLossBasis: DailyLossBasis;
  autoFlattenBufferPct: number;
  phaseScope: DrawdownPhaseScope;
  enabled: boolean;
}

const DEFAULT_FORM: ConfigFormState = {
  name: "",
  description: "",
  drawdownType: "trailing",
  maxDrawdownPct: 10,
  dailyDrawdownPct: 5,
  resetTime: "00:00",
  resetTimezone: "UTC",
  resetMethod: "utc",
  watermarkSource: "equity",
  recalculationIntervalHours: 4,
  appliesToPrograms: [],
  lockAtStartingBalance: true,
  dailyLossBasis: "higher_of_balance_or_equity",
  autoFlattenBufferPct: 90,
  phaseScope: "All Phases",
  enabled: true,
};

function bandTone(
  band: WatermarkRiskBand,
): "success" | "danger" | "warning" | "info" | "muted" {
  switch (band) {
    case "breached":
      return "danger";
    case "critical":
      return "danger";
    case "watch":
      return "warning";
    case "safe":
    default:
      return "success";
  }
}

export function DrawdownModelPage() {
  const { runtime, user, navigate } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const canConfigure = hasPermission(user, "risk.configure");
  const actor = user?.name || user?.email || "Risk Operator";

  const ddVersion = useDrawdownVersion();
  const ops = useDrawdownModelOpsState();
  const accounts = useMemo(() => getTenantAccounts(tid), [tid]);

  const configs = useMemo(() => {
    void ddVersion;
    return getDrawdownConfigs();
  }, [ddVersion]);

  const stats = useMemo(() => {
    void ddVersion;
    return getDrawdownStats();
  }, [ddVersion]);

  const report = useMemo(
    () =>
      buildDrawdownModelReport({
        configs,
        extensionsById: ops.extensionsById,
        accounts,
      }),
    [configs, ops.extensionsById, accounts],
  );

  // Filters
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | DrawdownType>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "enabled" | "disabled">("all");

  const filteredConfigs = useMemo(
    () =>
      filterDrawdownConfigs(configs, {
        search,
        type: typeFilter,
        status: statusFilter,
      }),
    [configs, search, typeFilter, statusFilter],
  );

  // Modal state
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ConfigFormState>(DEFAULT_FORM);
  const [formError, setFormError] = useState<string | null>(null);

  // Stress-tester sync
  const stressRef = useRef<HTMLDivElement | null>(null);
  const primaryEnabled = configs.find((c) => c.enabled) ?? configs[0];
  const [stressSeed, setStressSeed] = useState<{
    key: string;
    daily: number;
    max: number;
    name: string;
  }>({
    key: primaryEnabled?.id ?? "default",
    daily: primaryEnabled?.dailyDrawdownPct ?? 5,
    max: primaryEnabled?.maxDrawdownPct ?? 10,
    name: primaryEnabled?.name ?? "Default",
  });

  const openAdd = () => {
    setEditingId(null);
    setForm(DEFAULT_FORM);
    setFormError(null);
    setDialogOpen(true);
  };

  const openEdit = (cfg: DrawdownConfig) => {
    const ext = ops.extensionsById[cfg.id] ?? DEFAULT_DRAWDOWN_EXTENSION;
    setEditingId(cfg.id);
    setForm({
      name: cfg.name,
      description: cfg.description,
      drawdownType: cfg.drawdownType,
      maxDrawdownPct: cfg.maxDrawdownPct,
      dailyDrawdownPct: cfg.dailyDrawdownPct,
      resetTime: cfg.resetTime,
      resetTimezone: cfg.resetTimezone,
      resetMethod: cfg.resetMethod,
      watermarkSource: cfg.watermarkSource,
      recalculationIntervalHours: cfg.recalculationIntervalHours ?? 4,
      appliesToPrograms: [...cfg.appliesToPrograms],
      lockAtStartingBalance: ext.lockAtStartingBalance,
      dailyLossBasis: ext.dailyLossBasis,
      autoFlattenBufferPct: ext.autoFlattenBufferPct,
      phaseScope: ext.phaseScope,
      enabled: cfg.enabled,
    });
    setFormError(null);
    setDialogOpen(true);
  };

  const openClone = (cfg: DrawdownConfig) => {
    const ext = ops.extensionsById[cfg.id] ?? DEFAULT_DRAWDOWN_EXTENSION;
    setEditingId(null);
    setForm({
      name: `${cfg.name} (Copy)`,
      description: cfg.description,
      drawdownType: cfg.drawdownType,
      maxDrawdownPct: cfg.maxDrawdownPct,
      dailyDrawdownPct: cfg.dailyDrawdownPct,
      resetTime: cfg.resetTime,
      resetTimezone: cfg.resetTimezone,
      resetMethod: cfg.resetMethod,
      watermarkSource: cfg.watermarkSource,
      recalculationIntervalHours: cfg.recalculationIntervalHours ?? 4,
      appliesToPrograms: [...cfg.appliesToPrograms],
      lockAtStartingBalance: ext.lockAtStartingBalance,
      dailyLossBasis: ext.dailyLossBasis,
      autoFlattenBufferPct: ext.autoFlattenBufferPct,
      phaseScope: ext.phaseScope,
      enabled: false,
    });
    setFormError(null);
    setDialogOpen(true);
  };

  const toggleProgramScope = (program: string) => {
    setForm((prev) => {
      const exists = prev.appliesToPrograms.includes(program);
      return {
        ...prev,
        appliesToPrograms: exists
          ? prev.appliesToPrograms.filter((p) => p !== program)
          : [...prev.appliesToPrograms, program],
      };
    });
  };

  const handleSave = () => {
    if (!canConfigure) return;
    const err = validateDrawdownConfigInput({
      name: form.name,
      maxDrawdownPct: Number(form.maxDrawdownPct),
      dailyDrawdownPct: Number(form.dailyDrawdownPct),
      resetTime: form.resetTime,
      drawdownType: form.drawdownType,
      recalculationIntervalHours: Number(form.recalculationIntervalHours),
      autoFlattenBufferPct: Number(form.autoFlattenBufferPct),
    });
    if (err) {
      setFormError(err);
      return;
    }

    const payload: Omit<DrawdownConfig, "id"> = {
      name: form.name.trim(),
      description:
        form.description.trim() || `${form.drawdownType} drawdown model`,
      drawdownType: form.drawdownType,
      maxDrawdownPct: Number(form.maxDrawdownPct),
      dailyDrawdownPct: Number(form.dailyDrawdownPct),
      resetTime: form.resetTime.trim(),
      resetTimezone: form.resetTimezone || "UTC",
      resetMethod: form.resetMethod,
      watermarkSource: form.watermarkSource,
      recalculationIntervalHours:
        form.drawdownType === "trailing"
          ? Number(form.recalculationIntervalHours)
          : undefined,
      enabled: form.enabled,
      appliesToPrograms: form.appliesToPrograms,
    };

    const ext = {
      lockAtStartingBalance: form.lockAtStartingBalance,
      dailyLossBasis: form.dailyLossBasis,
      autoFlattenBufferPct: Number(form.autoFlattenBufferPct),
      phaseScope: form.phaseScope,
    };

    if (editingId) {
      updateDrawdownConfig(editingId, payload, actor);
      saveDrawdownExtension(editingId, payload.name, ext, actor);
      toast({
        title: "Drawdown config updated",
        description: `${payload.name} (${payload.maxDrawdownPct}% max / ${payload.dailyDrawdownPct}% daily).`,
      });
    } else {
      const created = addDrawdownConfig(payload, actor);
      saveDrawdownExtension(created.id, created.name, ext, actor);
      toast({
        title: "Drawdown config created",
        description: `${payload.name} saved with institutional floor settings.`,
      });
    }
    setDialogOpen(false);
    setFormError(null);
  };

  const handleDelete = (cfg: DrawdownConfig) => {
    if (!canConfigure) return;
    removeDrawdownConfig(cfg.id, actor);
    removeDrawdownExtension(cfg.id);
    toast({
      title: "Drawdown config deleted",
      description: `${cfg.name} removed and audited.`,
    });
  };

  const toggleEnabled = (cfg: DrawdownConfig) => {
    if (!canConfigure) return;
    updateDrawdownConfig(cfg.id, { enabled: !cfg.enabled }, actor);
    toast({
      title: cfg.enabled ? "Config disabled" : "Config enabled",
      description: `${cfg.name} is now ${cfg.enabled ? "inactive" : "active"}.`,
    });
  };

  const loadIntoStressTester = (cfg: DrawdownConfig) => {
    setStressSeed({
      key: `${cfg.id}-${Date.now()}`,
      daily: cfg.dailyDrawdownPct,
      max: cfg.maxDrawdownPct,
      name: cfg.name,
    });
    stressRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    toast({
      title: "Loaded into stress-tester",
      description: `${cfg.name} (${cfg.maxDrawdownPct}% max / ${cfg.dailyDrawdownPct}% daily).`,
    });
  };

  const handleExportCsv = () => {
    const rows = buildDrawdownConfigsCsvRows(filteredConfigs, ops.extensionsById);
    exportToCsv(`drawdown-models-${tid}.csv`, rows);
    toast({
      title: "Export complete",
      description: `Exported ${rows.length} drawdown model(s) to CSV.`,
    });
  };

  const configColumns: Column<DrawdownConfig>[] = [
    {
      key: "name",
      header: "Model & Program Scope",
      cell: (c) => {
        const ext = ops.extensionsById[c.id] ?? DEFAULT_DRAWDOWN_EXTENSION;
        const hasConflict = report.conflicts.some((conf) =>
          conf.configIds.includes(c.id),
        );
        return (
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold text-foreground">
                {c.name}
              </span>
              {hasConflict ? <StatusBadge tone="danger">Conflict</StatusBadge> : null}
            </div>
            <p className="text-[11px] text-muted-foreground">{c.description}</p>
            <div className="flex flex-wrap gap-1">
              <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                {ext.phaseScope}
              </Badge>
              {c.appliesToPrograms.length === 0 ? (
                <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                  All Programs
                </Badge>
              ) : (
                c.appliesToPrograms.map((prog) => (
                  <Badge
                    key={prog}
                    variant="secondary"
                    className="px-1.5 py-0 text-[10px]"
                  >
                    {prog}
                  </Badge>
                ))
              )}
            </div>
          </div>
        );
      },
      sortValue: (c) => c.name,
    },
    {
      key: "type",
      header: "Type & Basis",
      cell: (c) => {
        const ext = ops.extensionsById[c.id] ?? DEFAULT_DRAWDOWN_EXTENSION;
        return (
          <div className="space-y-1">
            <Badge variant="outline" className="text-[10px] capitalize">
              {c.drawdownType} ({c.watermarkSource})
            </Badge>
            <div className="text-[10px] text-muted-foreground">
              Daily: {dailyLossBasisLabel(ext.dailyLossBasis)}
            </div>
            {c.drawdownType === "trailing" && ext.lockAtStartingBalance ? (
              <div className="text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                Lock @ starting balance
              </div>
            ) : null}
          </div>
        );
      },
      sortValue: (c) => c.drawdownType,
    },
    {
      key: "limits",
      header: "Limits & Buffer",
      numeric: true,
      cell: (c) => {
        const ext = ops.extensionsById[c.id] ?? DEFAULT_DRAWDOWN_EXTENSION;
        return (
          <div className="space-y-0.5 text-right tabular-nums">
            <div className="font-mono text-xs font-semibold">
              {c.maxDrawdownPct}% max / {c.dailyDrawdownPct}% daily
            </div>
            <div className="text-[10px] text-muted-foreground">
              {ext.autoFlattenBufferPct > 0
                ? `Auto-flatten @ ${ext.autoFlattenBufferPct}% daily`
                : "Auto-flatten off"}
            </div>
          </div>
        );
      },
      sortValue: (c) => c.maxDrawdownPct,
    },
    {
      key: "reset",
      header: "Daily Reset",
      cell: (c) => (
        <div className="space-y-0.5 text-xs">
          <div className="font-mono font-medium">
            {c.resetTime} {c.resetTimezone}
          </div>
          <div className="text-[10px] text-muted-foreground">
            {c.resetMethod}
            {c.drawdownType === "trailing"
              ? ` · recalc ${c.recalculationIntervalHours ?? 0}h`
              : ""}
          </div>
        </div>
      ),
      sortValue: (c) => c.resetTime,
    },
    {
      key: "enabled",
      header: "Active",
      cell: (c) => (
        <Switch
          checked={c.enabled}
          disabled={!canConfigure}
          aria-label={`Toggle ${c.name}`}
          onCheckedChange={() => toggleEnabled(c)}
        />
      ),
      sortValue: (c) => (c.enabled ? 1 : 0),
    },
    {
      key: "actions",
      header: "Actions",
      numeric: true,
      cell: (c) => (
        <div className="flex items-center justify-end gap-1">
          <Button
            size="sm"
            variant="ghost"
            className="h-7 gap-1 px-2 text-xs"
            onClick={() => loadIntoStressTester(c)}
          >
            <FlaskConical className="h-3.5 w-3.5" />
            Test
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 w-7 p-0"
            title="Clone config"
            disabled={!canConfigure}
            onClick={() => openClone(c)}
          >
            <Copy className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1 px-2 text-xs"
            disabled={!canConfigure}
            onClick={() => openEdit(c)}
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit
          </Button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                size="sm"
                variant="ghost"
                className="h-7 w-7 p-0"
                title="Delete config"
                disabled={!canConfigure}
              >
                <Trash2 className="h-3.5 w-3.5 text-rose-600" />
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete &quot;{c.name}&quot;?</AlertDialogTitle>
                <AlertDialogDescription>
                  Removes this drawdown model and its associated watermarks. This action
                  is written to the audit log.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  className="bg-rose-600 text-white hover:bg-rose-700"
                  onClick={() => handleDelete(c)}
                >
                  Delete Model
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      ),
    },
  ];

  const watermarkColumns: Column<AccountWatermarkRow>[] = [
    {
      key: "account",
      header: "Account & Trader",
      cell: (r) => (
        <div className="space-y-0.5">
          <button
            type="button"
            className="block text-left font-mono text-xs font-semibold text-foreground underline-offset-2 hover:text-primary hover:underline"
            onClick={() => navigate("account-workspace", { id: r.accountId })}
          >
            {r.login}
          </button>
          <div className="text-[11px] text-muted-foreground">
            {r.traderName} · {r.phase}
          </div>
        </div>
      ),
      sortValue: (r) => r.login,
    },
    {
      key: "model",
      header: "Applied Model",
      cell: (r) => (
        <div className="space-y-0.5 text-xs">
          <div className="font-medium">{r.configName}</div>
          <div className="text-[10px] capitalize text-muted-foreground">
            {r.drawdownType}
          </div>
        </div>
      ),
    },
    {
      key: "hwm",
      header: "Start / High-Water",
      numeric: true,
      cell: (r) => (
        <div className="text-right font-mono text-xs tabular-nums">
          <div>{formatCurrency(r.highWaterMarkUsd, currency)}</div>
          <div className="text-[10px] text-muted-foreground">
            Start {formatCurrency(r.startingBalanceUsd, currency)}
          </div>
        </div>
      ),
      sortValue: (r) => r.highWaterMarkUsd,
    },
    {
      key: "floor",
      header: "Equity / Floor",
      numeric: true,
      cell: (r) => (
        <div className="text-right font-mono text-xs tabular-nums">
          <div className="font-semibold">
            {formatCurrency(r.currentEquityUsd, currency)}
          </div>
          <div className="text-[10px] text-muted-foreground">
            Floor {formatCurrency(r.floorUsd, currency)}
            {r.floorLockedAtBreakeven ? " (Locked)" : ""}
          </div>
        </div>
      ),
      sortValue: (r) => r.floorUsd,
    },
    {
      key: "headroom",
      header: "Headroom / Used %",
      numeric: true,
      cell: (r) => (
        <div className="text-right font-mono text-xs tabular-nums">
          <div
            className={cn(
              "font-semibold",
              r.riskBand === "breached" || r.riskBand === "critical"
                ? "text-rose-600 dark:text-rose-400"
                : r.riskBand === "watch"
                  ? "text-amber-700 dark:text-amber-400"
                  : "text-emerald-700 dark:text-emerald-400",
            )}
          >
            {formatCurrency(r.headroomUsd, currency)}
          </div>
          <div className="text-[10px] text-muted-foreground">
            {r.drawdownUsedPct}% used
          </div>
        </div>
      ),
      sortValue: (r) => r.drawdownUsedPct,
    },
    {
      key: "band",
      header: "Risk Band",
      cell: (r) => (
        <StatusBadge tone={bandTone(r.riskBand)}>
          {r.riskBand.toUpperCase()}
        </StatusBadge>
      ),
      sortValue: (r) => r.drawdownUsedPct,
    },
  ];

  const resetCountdown = primaryEnabled
    ? computeNextResetCountdown(
        primaryEnabled.resetTime,
        primaryEnabled.resetTimezone,
      )
    : "—";

  return (
    <Page>
      <PageHeader
        title="Drawdown Model"
        description="Static/trailing drawdown engineering, lock-at-breakeven floors, daily reset countdowns, live watermark monitoring, and stress testing."
        icon={ShieldAlert}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              onClick={handleExportCsv}
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              size="sm"
              className="gap-1.5"
              disabled={!canConfigure}
              onClick={openAdd}
            >
              <Plus className="h-3.5 w-3.5" />
              Add Drawdown Config
            </Button>
            <Button
              size="sm"
              variant="secondary"
              className="gap-1.5"
              onClick={() => navigate("risk-hub")}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Risk Hub
            </Button>
          </div>
        }
      />

      <PageContent className="space-y-5">
        {!canConfigure ? (
          <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
            <Lock className="h-3.5 w-3.5 shrink-0" />
            <span>
              Read-only access — <strong>risk.configure</strong> permission is required
              to create, edit, clone, toggle, or delete drawdown models.
            </span>
          </div>
        ) : null}

        {/* 5-Card KPI Strip */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <MetricCard
            label="Active Models"
            value={configs.filter((c) => c.enabled).length}
            icon={ShieldCheck}
            tone="info"
            deltaLabel={`${configs.length} total · ${stats.trailingConfigs} trailing / ${stats.staticConfigs} static`}
          />
          <MetricCard
            label="Config Conflicts"
            value={report.conflicts.length}
            icon={AlertTriangle}
            tone={
              report.conflicts.some((c) => c.severity === "critical")
                ? "negative"
                : report.conflicts.length > 0
                  ? "warning"
                  : "positive"
            }
            deltaLabel={
              report.conflicts.length === 0
                ? "Zero program or limit collisions"
                : "Resolve overlaps & limit bounds"
            }
          />
          <MetricCard
            label="Near / At Floor"
            value={report.accountsCriticalCount}
            icon={Activity}
            tone={report.accountsCriticalCount > 0 ? "negative" : "positive"}
            deltaLabel={`${report.accountsWatchCount} watch · avg ${report.avgUsedDrawdownPct}% used`}
          />
          <MetricCard
            label="Locked at Breakeven"
            value={report.lockedBreakevenCount}
            icon={Lock}
            tone="default"
            deltaLabel="Trailing accounts capped at start balance"
          />
          <MetricCard
            label="Next Daily Reset"
            value={resetCountdown}
            icon={Clock}
            tone="default"
            deltaLabel={`${primaryEnabled?.resetTime ?? "00:00"} ${primaryEnabled?.resetTimezone ?? "UTC"}`}
          />
        </div>

        {/* Conflict Warning Banner */}
        {report.conflicts.length > 0 ? (
          <div className="space-y-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-300">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                {report.conflicts.length} Drawdown Configuration Issue
                {report.conflicts.length === 1 ? "" : "s"} Detected
              </span>
            </div>
            <ul className="list-disc space-y-1 pl-6 text-xs text-amber-900 dark:text-amber-200">
              {report.conflicts.map((issue) => (
                <li key={issue.id}>{issue.message}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {/* Connected Desks Strip */}
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card px-3 py-2">
          <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Connected Desks
          </span>
          <Separator orientation="vertical" className="h-4" />
          {[
            { id: "risk-rule-engine", label: "Risk Rule Engine" },
            { id: "near-breach-radar", label: "Near-Breach Radar" },
            { id: "breaches", label: "Breaches" },
            { id: "pre-trade-restrictions", label: "Pre-Trade Restrictions" },
            { id: "futures-risk-flatten", label: "Futures DD & Flatten" },
          ].map((desk) => (
            <Button
              key={desk.id}
              size="sm"
              variant="ghost"
              className="h-7 gap-1 px-2 text-xs"
              onClick={() => navigate(desk.id)}
            >
              {desk.label}
              <ArrowUpRight className="h-3 w-3 text-muted-foreground" />
            </Button>
          ))}
        </div>

        {/* Configurations Table + Filter Bar */}
        <section className="space-y-3 rounded-xl border bg-card p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold">
                Drawdown Configurations ({filteredConfigs.length} of {configs.length})
              </h2>
              <p className="text-xs text-muted-foreground">
                Scoped per program and phase, with lock-at-breakeven, daily loss basis,
                and auto-flatten soft buffers.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Filter className="h-3.5 w-3.5 text-muted-foreground" />
              <div className="relative w-48">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search models, programs…"
                  className="h-8 pl-8 text-xs"
                />
              </div>
              <select
                value={typeFilter}
                onChange={(e) =>
                  setTypeFilter(e.target.value as "all" | DrawdownType)
                }
                className="h-8 rounded-md border border-input bg-background px-2 text-xs"
              >
                <option value="all">All Types</option>
                <option value="static">Static</option>
                <option value="trailing">Trailing</option>
              </select>
              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(
                    e.target.value as "all" | "enabled" | "disabled",
                  )
                }
                className="h-8 rounded-md border border-input bg-background px-2 text-xs"
              >
                <option value="all">All Status</option>
                <option value="enabled">Enabled</option>
                <option value="disabled">Disabled</option>
              </select>
              {(search || typeFilter !== "all" || statusFilter !== "all") ? (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 gap-1 px-2 text-xs"
                  onClick={() => {
                    setSearch("");
                    setTypeFilter("all");
                    setStatusFilter("all");
                  }}
                >
                  <X className="h-3.5 w-3.5" /> Clear
                </Button>
              ) : null}
            </div>
          </div>

          <DataTable
            columns={configColumns}
            data={filteredConfigs}
            rowKey={(c) => c.id}
            pageSize={8}
            emptyTitle="No drawdown models match your filters"
            emptyDescription="Create a new drawdown configuration or clear active filters."
          />
        </section>

        {/* Live Account Watermark & Floor Monitor */}
        <section className="space-y-3 rounded-xl border bg-card p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold">
                Live Account Watermark &amp; Floor Monitor ({report.watermarkRows.length})
              </h2>
              <p className="text-xs text-muted-foreground">
                Real-time calculated floors from tenant accounts, honoring trailing
                lock-at-breakeven rules.
              </p>
            </div>
            <Button
              size="sm"
              variant="outline"
              className="h-7 gap-1 px-2 text-xs"
              onClick={() => navigate("near-breach-radar")}
            >
              Near-Breach Radar <ArrowUpRight className="h-3 w-3" />
            </Button>
          </div>
          <DataTable
            columns={watermarkColumns}
            data={report.watermarkRows}
            rowKey={(r) => r.accountId}
            pageSize={8}
            emptyTitle="No active tenant accounts to monitor"
            emptyDescription="Accounts appear here once provisioned."
          />
        </section>

        {/* Interactive What-If Drawdown Stress-Tester */}
        <div ref={stressRef} className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <p className="text-xs text-muted-foreground">
              Stress-Tester seeded from:{" "}
              <strong className="text-foreground">{stressSeed.name}</strong> (
              {stressSeed.max}% max / {stressSeed.daily}% daily)
            </p>
          </div>
          <DrawdownStressTester
            key={stressSeed.key}
            initialStartingBalance={100_000}
            initialDailyLossPct={stressSeed.daily}
            initialMaxDrawdownPct={stressSeed.max}
            initialProfitTargetPct={10}
          />
        </div>
      </PageContent>

      {/* Add / Edit Drawdown Config Modal */}
      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) setFormError(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>
              {editingId ? "Edit Drawdown Configuration" : "Add Drawdown Configuration"}
            </DialogTitle>
            <DialogDescription>
              Define limits, program/phase scoping, watermark locks, daily loss basis,
              auto-flatten buffers, and reset schedule.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="space-y-1.5">
              <Label htmlFor="dd-name" className="text-xs font-semibold">
                Configuration Name
              </Label>
              <Input
                id="dd-name"
                value={form.name}
                onChange={(e) => {
                  setForm((f) => ({ ...f, name: e.target.value }));
                  if (formError) setFormError(null);
                }}
                placeholder="e.g. Intraday Equity Trailing (Pro)"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="dd-desc" className="text-xs font-semibold">
                Description
              </Label>
              <Textarea
                id="dd-desc"
                rows={2}
                value={form.description}
                onChange={(e) =>
                  setForm((f) => ({ ...f, description: e.target.value }))
                }
                placeholder="Explain watermark behavior and reset cutoffs for operators."
              />
            </div>

            {/* Program Scope multi-toggle */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">
                Applies To Programs (empty = All Programs)
              </Label>
              <div className="flex flex-wrap gap-1.5">
                {PROGRAM_OPTIONS.map((prog) => {
                  const active = form.appliesToPrograms.includes(prog);
                  return (
                    <Button
                      key={prog}
                      type="button"
                      size="sm"
                      variant={active ? "default" : "outline"}
                      className="h-7 px-2.5 text-xs"
                      onClick={() => toggleProgramScope(prog)}
                    >
                      {prog}
                    </Button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Drawdown Type</Label>
                <Select
                  value={form.drawdownType}
                  onValueChange={(v) =>
                    setForm((f) => ({ ...f, drawdownType: v as DrawdownType }))
                  }
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="static">Static Balance</SelectItem>
                    <SelectItem value="trailing">Trailing Watermark</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Watermark Source</Label>
                <Select
                  value={form.watermarkSource}
                  onValueChange={(v) =>
                    setForm((f) => ({
                      ...f,
                      watermarkSource: v as "equity" | "balance",
                    }))
                  }
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="balance">Balance (EOD)</SelectItem>
                    <SelectItem value="equity">Equity (Intraday)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Phase Scope</Label>
                <Select
                  value={form.phaseScope}
                  onValueChange={(v) =>
                    setForm((f) => ({
                      ...f,
                      phaseScope: v as DrawdownPhaseScope,
                    }))
                  }
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="All Phases">All Phases</SelectItem>
                    <SelectItem value="Phase 1">Phase 1</SelectItem>
                    <SelectItem value="Phase 2">Phase 2</SelectItem>
                    <SelectItem value="Funded">Funded</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="dd-max" className="text-xs font-semibold">
                  Max Drawdown (%)
                </Label>
                <Input
                  id="dd-max"
                  type="number"
                  min={2}
                  max={50}
                  value={form.maxDrawdownPct}
                  onChange={(e) => {
                    setForm((f) => ({
                      ...f,
                      maxDrawdownPct: Number(e.target.value),
                    }));
                    if (formError) setFormError(null);
                  }}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="dd-daily" className="text-xs font-semibold">
                  Daily Loss Limit (%)
                </Label>
                <Input
                  id="dd-daily"
                  type="number"
                  min={1}
                  max={50}
                  value={form.dailyDrawdownPct}
                  onChange={(e) => {
                    setForm((f) => ({
                      ...f,
                      dailyDrawdownPct: Number(e.target.value),
                    }));
                    if (formError) setFormError(null);
                  }}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="dd-buffer" className="text-xs font-semibold">
                  Auto-Flatten (% daily)
                </Label>
                <Input
                  id="dd-buffer"
                  type="number"
                  min={0}
                  max={98}
                  value={form.autoFlattenBufferPct}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      autoFlattenBufferPct: Number(e.target.value),
                    }))
                  }
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Daily Loss Basis</Label>
                <Select
                  value={form.dailyLossBasis}
                  onValueChange={(v) =>
                    setForm((f) => ({
                      ...f,
                      dailyLossBasis: v as DailyLossBasis,
                    }))
                  }
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="higher_of_balance_or_equity">
                      Higher of SOD Balance / Equity
                    </SelectItem>
                    <SelectItem value="previous_day_balance">
                      Previous Day Closing Balance
                    </SelectItem>
                    <SelectItem value="starting_balance">
                      Initial Starting Balance
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {form.drawdownType === "trailing" ? (
                <div className="space-y-1.5">
                  <Label htmlFor="dd-recalc" className="text-xs font-semibold">
                    Recalc Interval (hours)
                  </Label>
                  <Input
                    id="dd-recalc"
                    type="number"
                    min={1}
                    max={24}
                    value={form.recalculationIntervalHours}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        recalculationIntervalHours: Number(e.target.value),
                      }))
                    }
                  />
                </div>
              ) : null}
            </div>

            {form.drawdownType === "trailing" ? (
              <div className="flex items-center justify-between rounded-lg border bg-muted/30 px-3 py-2">
                <div>
                  <Label className="text-xs font-semibold">
                    Lock Trailing Floor at Starting Balance
                  </Label>
                  <p className="text-[11px] text-muted-foreground">
                    Once profit exceeds Max DD %, stop trailing the floor upward.
                  </p>
                </div>
                <Switch
                  checked={form.lockAtStartingBalance}
                  onCheckedChange={(v) =>
                    setForm((f) => ({ ...f, lockAtStartingBalance: v === true }))
                  }
                />
              </div>
            ) : null}

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="dd-time" className="text-xs font-semibold">
                  Reset Time (24h)
                </Label>
                <Input
                  id="dd-time"
                  value={form.resetTime}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, resetTime: e.target.value }))
                  }
                  placeholder="00:00"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Reset Timezone</Label>
                <Select
                  value={form.resetTimezone}
                  onValueChange={(v) =>
                    setForm((f) => ({ ...f, resetTimezone: v }))
                  }
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="UTC">UTC</SelectItem>
                    <SelectItem value="America/New_York">America/New_York</SelectItem>
                    <SelectItem value="Europe/London">Europe/London</SelectItem>
                    <SelectItem value="Europe/Cyprus">Europe/Cyprus</SelectItem>
                    <SelectItem value="Asia/Dubai">Asia/Dubai</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Reset Method</Label>
                <Select
                  value={form.resetMethod}
                  onValueChange={(v) =>
                    setForm((f) => ({ ...f, resetMethod: v as ResetMethod }))
                  }
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="utc">UTC Midnight</SelectItem>
                    <SelectItem value="broker">Broker Server</SelectItem>
                    <SelectItem value="local">Tenant Local</SelectItem>
                    <SelectItem value="custom">Custom Window</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg border bg-muted/30 px-3 py-2 text-xs font-medium">
              <span>Enable immediately for scoped programs</span>
              <Switch
                checked={form.enabled}
                onCheckedChange={(v) =>
                  setForm((f) => ({ ...f, enabled: v === true }))
                }
              />
            </div>

            {formError ? (
              <p className="text-xs text-rose-600 dark:text-rose-400">
                {formError}
              </p>
            ) : null}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button size="sm" onClick={handleSave}>
              {editingId ? "Save Changes" : "Create Config"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
