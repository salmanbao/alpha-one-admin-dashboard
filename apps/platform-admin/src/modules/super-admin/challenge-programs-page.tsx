"use client";

/**
 * Challenge Programs — platform-admin super-admin view.
 *
 * Compliance-review and override surface for the challenge program catalog:
 * phase configurations (min trading days, targets, drawdowns, splits),
 * coverage of declared challenge types, live drift vs platform risk defaults
 * (`d6`/`d7`), persisted overrides via `saveChallengePhaseOverride`, and
 * audit evidence behind each row.
 */

import { useEffect, useMemo, useState } from "react";
import { Page, PageContent } from "@/components/platform/page";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DataTable, type Column } from "@/components/platform/data-table";
import { Progress } from "@/components/ui/progress";
import { PageAsyncBoundary, EmptyState } from "@/components/platform/guards";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { usePlatform } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  useConfigEcosystem,
  saveChallengePhaseOverride,
} from "@/lib/platform/config-ecosystem-store";
import {
  getChallengePhaseConfigs,
  getChangeHistory,
  tradingAccounts,
  type ChallengePhaseConfig,
} from "@/lib/platform/mock-data";
import {
  challengeTypeLabel,
  typeCoverage,
  phaseRowStatus,
  matchesRiskDefaults,
  sortPhaseConfigs,
} from "@/lib/platform/challenge-catalog";
import { cn } from "@/lib/utils";
import {
  Calendar,
  Target,
  AlertTriangle,
  CheckCircle2,
  ShieldCheck,
  History,
  Users,
  Layers,
  Copy,
  Download,
  Lock,
  Pencil,
  Sparkles,
} from "lucide-react";

interface ClonedChallengeTemplate {
  id: string;
  sourceConfigId: string;
  templateName: string;
  targetTenantId: string;
  targetTenantName: string;
  accountSize: number;
  profitTargetPct: number;
  maxDrawdownPct: number;
  dailyDrawdownPct: number;
  clonedAt: string;
}

const CLONED_TEMPLATES_STORAGE_KEY =
  "pfaas:platform-admin:cloned-challenge-templates:v1";

interface PhaseRow extends ChallengePhaseConfig {
  challengeTypeName: string;
  hasOverride: boolean;
}

type RowStatus = "funded" | "no-min-days" | "min-days";

const STATUS_FILTERS: Array<{ value: RowStatus | "all"; label: string }> = [
  { value: "all", label: "All statuses" },
  { value: "min-days", label: "Requires min days" },
  { value: "no-min-days", label: "No min days required" },
  { value: "funded", label: "Funded" },
];

const CSV_HEADERS = [
  "Challenge Type",
  "Phase Name",
  "Phase Order",
  "Account Size",
  "Profit Target %",
  "Max Drawdown %",
  "Daily Drawdown %",
  "Min Trading Days",
  "Max Days",
  "Profit Split %",
  "Row Status",
  "Updated At",
  "Updated By",
];

function parseParams(params: Record<string, string>): { type: string; status: string } {
  return {
    type: params.type ?? "all",
    status: params.status ?? "all",
  };
}

function readLiveRiskDefaults(): { daily: number; max: number } {
  if (typeof window === "undefined") return { daily: 5, max: 10 };
  try {
    const raw = JSON.parse(
      window.localStorage.getItem("pfaas:platform-admin:global-defaults") ?? "null",
    ) as Record<string, { value?: string }> | null;
    const daily = Number(raw?.d6?.value);
    const max = Number(raw?.d7?.value);
    return {
      daily: Number.isFinite(daily) && daily > 0 ? daily : 5,
      max: Number.isFinite(max) && max > 0 ? max : 10,
    };
  } catch {
    return { daily: 5, max: 10 };
  }
}

interface PendingOverrideSave {
  phase: PhaseRow;
  patch: {
    dailyDrawdownPct: number;
    maxDrawdownPct: number;
    profitTargetPct: number;
    minTradingDays: number;
  };
}

export function ChallengeProgramsPage() {
  const { user, router, navigate } = usePlatform();
  const actor = user?.name ?? "Platform Operator";
  const isReadOnly = getRoleWorkspaceProfile(user).accessLevel === "Read-only review";
  const allTenants = useTenants();
  const tenants = useMemo(() => allTenants.filter((t) => t.id !== "platform"), [allTenants]);
  const { challengeOverrides } = useConfigEcosystem();

  const {
    data: hydrated,
    loading,
    error,
    retry,
  } = useAsyncMock(() => mockAsync(() => true, { delayMs: 500 }), []);

  const { type: typeFilter, status: statusFilter } = useMemo(
    () => parseParams(router.params),
    [router.params],
  );

  const setFilter = (key: "type" | "status", value: string) => {
    const next: Record<string, string> = { ...router.params };
    if (value === "all") delete next[key];
    else next[key] = value;
    navigate("challenge-programs", next, { replace: true });
  };

  const [clonedTemplates, setClonedTemplates] = useState<ClonedChallengeTemplate[]>([]);
  const [cloneDialogOpen, setCloneDialogOpen] = useState(false);
  const [cloneSourceId, setCloneSourceId] = useState<string>("");
  const [cloneTargetTenantId, setCloneTargetTenantId] = useState<string>("");
  const [cloneCustomName, setCloneCustomName] = useState("");

  // Edit phase override dialog (sibling to Sheet — never nested)
  const [editingPhase, setEditingPhase] = useState<PhaseRow | null>(null);
  const [draftDailyDD, setDraftDailyDD] = useState("");
  const [draftMaxDD, setDraftMaxDD] = useState("");
  const [draftProfitTarget, setDraftProfitTarget] = useState("");
  const [draftMinDays, setDraftMinDays] = useState("");
  const [pendingOverride, setPendingOverride] = useState<PendingOverrideSave | null>(null);

  useEffect(() => {
    if (!cloneTargetTenantId && tenants[0]) {
      setCloneTargetTenantId(tenants[0].id);
    }
  }, [tenants, cloneTargetTenantId]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(CLONED_TEMPLATES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as ClonedChallengeTemplate[];
        if (Array.isArray(parsed)) setClonedTemplates(parsed);
      }
    } catch {
      // Ignore storage read errors
    }
  }, []);

  const persistClonedTemplates = (next: ClonedChallengeTemplate[]) => {
    setClonedTemplates(next);
    try {
      window.localStorage.setItem(CLONED_TEMPLATES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage write errors
    }
  };

  const coverage = useMemo(() => typeCoverage(), []);
  const incompleteTypes = coverage.filter((c) => !c.complete);
  const completeCount = coverage.length - incompleteTypes.length;

  const phases = useMemo((): PhaseRow[] => {
    const cfgs = sortPhaseConfigs(getChallengePhaseConfigs());
    return cfgs.map((p) => {
      const override = challengeOverrides[p.id];
      return {
        ...p,
        dailyDrawdownPct: override?.dailyDrawdownPct ?? p.dailyDrawdownPct,
        maxDrawdownPct: override?.maxDrawdownPct ?? p.maxDrawdownPct,
        profitTargetPct: override?.profitTargetPct ?? p.profitTargetPct,
        minTradingDays: override?.minTradingDays ?? p.minTradingDays,
        updatedAt: override?.updatedAt ? override.updatedAt.slice(0, 10) : p.updatedAt,
        updatedBy: override?.updatedBy ?? p.updatedBy,
        challengeTypeName: challengeTypeLabel(p.challengeTypeId),
        hasOverride: Boolean(override),
      };
    });
  }, [challengeOverrides]);

  const filteredPhases = useMemo(
    () =>
      phases.filter((p) => {
        if (typeFilter !== "all" && p.challengeTypeId !== typeFilter) return false;
        if (statusFilter !== "all" && phaseRowStatus(p) !== statusFilter) return false;
        return true;
      }),
    [phases, typeFilter, statusFilter],
  );

  const phasesWithMinDays = phases.filter((p) => p.minTradingDays > 0);
  const zeroMinDaysEval = phases.filter((p) => p.minTradingDays === 0 && !p.isFunded);

  const minDaysDistribution = useMemo(() => {
    const daysMap = new Map<number, number>();
    phasesWithMinDays.forEach((p) => {
      daysMap.set(p.minTradingDays, (daysMap.get(p.minTradingDays) ?? 0) + 1);
    });
    return Array.from(daysMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([days, count]) => ({
        days,
        count,
        pct: phases.length ? Math.round((count / phases.length) * 100) : 0,
      }));
  }, [phases, phasesWithMinDays]);

  const zeroPct = phases.length
    ? Math.round((zeroMinDaysEval.length / phases.length) * 100)
    : 0;

  const selectedId = router.params.config;
  const selected = selectedId ? phases.find((p) => p.id === selectedId) : undefined;

  const openConfig = (id: string) => {
    navigate("challenge-programs", { ...router.params, config: id });
  };
  const closeConfig = () => {
    const next = { ...router.params };
    delete next.config;
    navigate("challenge-programs", next, { replace: true });
  };

  const openCloneDialog = (source?: PhaseRow) => {
    if (isReadOnly) return;
    const chosen = source ?? phases[0];
    if (!chosen) return;
    // Close Sheet first so Dialog is NEVER nested inside Sheet
    closeConfig();
    setCloneSourceId(chosen.id);
    setCloneCustomName(`${chosen.challengeTypeName} — ${chosen.phaseName} (Cloned)`);
    if (!cloneTargetTenantId && tenants[0]) {
      setCloneTargetTenantId(tenants[0].id);
    }
    setCloneDialogOpen(true);
  };

  const openEditPhaseDialog = (phase: PhaseRow) => {
    if (isReadOnly) return;
    // Close Sheet first so Dialog is NEVER nested inside Sheet
    closeConfig();
    setEditingPhase(phase);
    setDraftDailyDD(String(phase.dailyDrawdownPct));
    setDraftMaxDD(String(phase.maxDrawdownPct));
    setDraftProfitTarget(String(phase.profitTargetPct));
    setDraftMinDays(String(phase.minTradingDays));
  };

  const handleStageOverrideSave = () => {
    if (!editingPhase) return;
    const daily = Number(draftDailyDD);
    const max = Number(draftMaxDD);
    const target = Number(draftProfitTarget);
    const minDays = Number(draftMinDays);
    if (
      !Number.isFinite(daily) || daily < 0 || daily > 100 ||
      !Number.isFinite(max) || max < 0 || max > 100 ||
      !Number.isFinite(target) || target < 0 || target > 100 ||
      !Number.isFinite(minDays) || minDays < 0 || minDays > 365
    ) {
      toast({
        title: "Invalid phase values",
        description: "Check drawdown/target percentages (0-100) and minimum days (0-365).",
        variant: "destructive",
      });
      return;
    }
    const targetPhase = editingPhase;
    // Close edit dialog before opening SensitiveActionDialog (never nest)
    setEditingPhase(null);
    setPendingOverride({
      phase: targetPhase,
      patch: {
        dailyDrawdownPct: daily,
        maxDrawdownPct: max,
        profitTargetPct: target,
        minTradingDays: Math.round(minDays),
      },
    });
  };

  const handleExecuteOverride = (reason: string) => {
    if (!pendingOverride) return;
    saveChallengePhaseOverride(
      pendingOverride.phase.id,
      pendingOverride.patch,
      actor,
      reason,
    );
    toast({
      title: "Phase override saved",
      description: `${pendingOverride.phase.challengeTypeName} — ${pendingOverride.phase.phaseName} updated in Config Ecosystem store.`,
    });
    setPendingOverride(null);
  };

  const handleConfirmClone = () => {
    const source = phases.find((p) => p.id === cloneSourceId);
    const tenant = tenants.find((t) => t.id === cloneTargetTenantId);
    if (!source || !tenant) {
      toast({
        title: "Select a template and target tenant",
        variant: "destructive",
      });
      return;
    }
    const cleanName = cloneCustomName.trim() || `${source.challengeTypeName} — ${source.phaseName}`;
    const record: ClonedChallengeTemplate = {
      id: `CLONE-${Date.now()}`,
      sourceConfigId: source.id,
      templateName: cleanName,
      targetTenantId: tenant.id,
      targetTenantName: tenant.name,
      accountSize: source.accountSize,
      profitTargetPct: source.profitTargetPct,
      maxDrawdownPct: source.maxDrawdownPct,
      dailyDrawdownPct: source.dailyDrawdownPct,
      clonedAt: new Date().toISOString(),
    };
    persistClonedTemplates([record, ...clonedTemplates]);
    toast({
      title: "Challenge template cloned to tenant",
      description: `Published "${cleanName}" into ${tenant.name}'s challenge catalog.`,
    });
    setCloneDialogOpen(false);
  };

  const handleExportCsv = () => {
    // Single call — exportToCsv already emits its own toast (do NOT add another manual toast)
    exportToCsv(
      filteredPhases,
      [
        { key: "challengeTypeName", header: "Challenge Type", value: (r) => r.challengeTypeName },
        { key: "phaseName", header: "Phase Name", value: (r) => r.phaseName },
        { key: "phaseOrder", header: "Phase Order", value: (r) => r.phaseOrder },
        { key: "accountSize", header: "Account Size", value: (r) => r.accountSize },
        { key: "profitTargetPct", header: "Profit Target %", value: (r) => r.profitTargetPct },
        { key: "maxDrawdownPct", header: "Max Drawdown %", value: (r) => r.maxDrawdownPct },
        { key: "dailyDrawdownPct", header: "Daily Drawdown %", value: (r) => r.dailyDrawdownPct },
        { key: "minTradingDays", header: "Min Trading Days", value: (r) => r.minTradingDays },
        { key: "maxDays", header: "Max Days", value: (r) => r.maxDays },
        { key: "profitSplit", header: "Profit Split %", value: (r) => r.profitSplit },
        { key: "status", header: "Row Status", value: (r) => (r.isFunded ? "funded" : phaseRowStatus(r)) },
        { key: "updatedAt", header: "Updated At", value: (r) => r.updatedAt ?? "" },
        { key: "updatedBy", header: "Updated By", value: (r) => r.updatedBy ?? "" },
      ],
      `challenge-phase-configs-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const columns: Column<PhaseRow>[] = [
    {
      key: "challengeTypeName",
      header: "Challenge Type",
      cell: (r) => (
        <div className="flex items-center gap-1.5">
          <span className="text-sm font-medium">{r.challengeTypeName}</span>
          {r.hasOverride ? (
            <Badge variant="secondary" className="text-[9px]">override</Badge>
          ) : null}
        </div>
      ),
      sortValue: (r) => r.challengeTypeName,
    },
    {
      key: "phaseName",
      header: "Phase",
      cell: (r) => (
        <span className="text-sm">{r.phaseName} (#{r.phaseOrder})</span>
      ),
      sortValue: (r) =>
        Number(r.challengeTypeId.replace(/\D/g, "")) * 1000 + r.phaseOrder,
    },
    {
      key: "accountSize",
      header: "Account Size",
      numeric: true,
      cell: (r) => (
        <span className="font-mono text-sm tabular-nums">
          ${r.accountSize.toLocaleString()}
        </span>
      ),
      sortValue: (r) => r.accountSize,
    },
    {
      key: "minTradingDays",
      header: "Min Trading Days",
      numeric: true,
      cell: (r) => {
        if (r.isFunded) {
          return (
            <Badge variant="outline" className="text-[10px] text-emerald-600">
              <CheckCircle2 className="me-1 h-2.5 w-2.5" /> Funded
            </Badge>
          );
        }
        if (r.minTradingDays === 0) {
          return (
            <Badge variant="outline" className="text-[10px] text-muted-foreground">
              Not required
            </Badge>
          );
        }
        return (
          <div className="flex items-center justify-end gap-1.5">
            <Calendar className="h-3.5 w-3.5 text-teal-500" aria-hidden />
            <span className="text-sm font-medium tabular-nums">
              {r.minTradingDays}
            </span>
            <span className="text-xs text-muted-foreground">days</span>
          </div>
        );
      },
      sortValue: (r) => r.minTradingDays,
    },
    {
      key: "dailyDrawdownPct",
      header: "Daily DD",
      numeric: true,
      cell: (r) => (
        <span className="font-mono text-sm tabular-nums">{r.dailyDrawdownPct}%</span>
      ),
      sortValue: (r) => r.dailyDrawdownPct,
    },
    {
      key: "maxDays",
      header: "Max Days",
      numeric: true,
      cell: (r) =>
        r.maxDays > 0 ? (
          <span className="text-sm tabular-nums">{r.maxDays} days</span>
        ) : (
          <Badge variant="outline" className="text-[10px]">No limit</Badge>
        ),
      sortValue: (r) => r.maxDays,
    },
    {
      key: "profitTargetPct",
      header: "Profit Target",
      numeric: true,
      cell: (r) =>
        r.profitTargetPct > 0 ? (
          <span className="font-mono text-sm tabular-nums">{r.profitTargetPct}%</span>
        ) : (
          <Badge variant="outline" className="text-[10px]">—</Badge>
        ),
      sortValue: (r) => r.profitTargetPct,
    },
    {
      key: "maxDrawdownPct",
      header: "Max Drawdown",
      numeric: true,
      cell: (r) => (
        <span className="font-mono text-sm tabular-nums">{r.maxDrawdownPct}%</span>
      ),
      sortValue: (r) => r.maxDrawdownPct,
    },
    {
      key: "profitSplit",
      header: "Profit Split",
      numeric: true,
      cell: (r) =>
        r.profitSplit > 0 ? (
          <span className="font-mono text-sm tabular-nums text-emerald-600 dark:text-emerald-400">
            {r.profitSplit}%
          </span>
        ) : (
          <Badge variant="outline" className="text-[10px]">—</Badge>
        ),
      sortValue: (r) => r.profitSplit,
    },
    {
      key: "updatedAt",
      header: "Updated",
      cell: (r) => (
        <div className="text-xs text-muted-foreground">
          <div className="tabular-nums">{r.updatedAt ?? "—"}</div>
          {r.updatedBy ? <div className="text-[10px]">by {r.updatedBy}</div> : null}
        </div>
      ),
      sortValue: (r) => r.updatedAt ?? "",
    },
    {
      key: "actions",
      header: "Actions",
      cell: (r) => (
        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant="ghost"
            disabled={isReadOnly}
            className="h-7 px-2 text-xs"
            onClick={(e) => {
              e.stopPropagation();
              openEditPhaseDialog(r);
            }}
            aria-label={`Edit ${r.phaseName}`}
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={isReadOnly}
            className="h-7 px-2 text-xs"
            onClick={(e) => {
              e.stopPropagation();
              openCloneDialog(r);
            }}
            aria-label={`Clone ${r.phaseName}`}
          >
            <Copy className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  const toolbar = (
    <div className="flex flex-wrap items-center gap-1.5">
      <Button
        size="sm"
        variant={typeFilter === "all" ? "default" : "outline"}
        className="h-8 text-xs"
        onClick={() => setFilter("type", "all")}
      >
        All types
      </Button>
      {coverage.map(({ type, complete }) => (
        <Button
          key={type.id}
          size="sm"
          variant={typeFilter === type.id ? "default" : "outline"}
          className="h-8 gap-1 text-xs"
          onClick={() => setFilter("type", type.id)}
          title={complete ? undefined : `${type.name}: missing phase configs`}
        >
          {type.name}
          {!complete ? (
            <AlertTriangle className="h-3 w-3 text-amber-500" aria-hidden />
          ) : null}
        </Button>
      ))}
      <Select
        value={statusFilter}
        onValueChange={(v) => setFilter("status", v)}
      >
        <SelectTrigger className="ms-auto h-8 w-44 text-xs" aria-label="Filter by status">
          <SelectValue placeholder="Status" />
        </SelectTrigger>
        <SelectContent>
          {STATUS_FILTERS.map((s) => (
            <SelectItem key={s.value} value={s.value}>
              {s.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );

  const drawerHistory = selected
    ? getChangeHistory(undefined, selected.id).filter(
        (c) => c.entityType === "Phase" || c.entityType === "Challenge",
      )
    : [];
  const usageAccounts = selected
    ? tradingAccounts.filter((a) => a.phaseConfigId === selected.id)
    : [];
  const usageTenants = new Set(usageAccounts.map((a) => a.tenantId));
  const gateTenants = tenants.filter((t) =>
    (t.enabledFeatures ?? []).includes("challenges.two-phase"),
  );
  const liveRiskDefaults = readLiveRiskDefaults();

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
                  incompleteTypes.length > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    incompleteTypes.length > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {completeCount} of {coverage.length} types fully configured
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Challenge Programs &amp; Template Library
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Canonical challenge phase rules, live drift checks vs Global Defaults ({liveRiskDefaults.daily}% daily / {liveRiskDefaults.max}% max), persisted overrides, and template cloning into live tenants.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              disabled={isReadOnly}
              onClick={() => openCloneDialog()}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Copy className="h-3.5 w-3.5" /> Clone Template
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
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
          loadingLabel="Loading challenge programs…"
        >
          {/* Coverage strip */}
          {incompleteTypes.length > 0 && (
            <Card className="border-amber-500/40 bg-amber-50/50 dark:bg-amber-950/20">
              <CardContent className="flex flex-wrap items-center gap-3 py-3">
                <span className="flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
                  Coverage gaps
                </span>
                {incompleteTypes.map(({ type, configured, expected }) => (
                  <button
                    key={type.id}
                    type="button"
                    className="rounded-md border border-amber-500/40 bg-background px-2 py-1 text-xs hover:bg-amber-50 dark:hover:bg-amber-950/40"
                    onClick={() => setFilter("type", type.id)}
                  >
                    {type.name}: <span className="font-mono tabular-nums">{configured}/{expected}</span> configs
                  </button>
                ))}
              </CardContent>
            </Card>
          )}

          {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
          <section
            aria-label="Challenge catalog metrics"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
          >
            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Configured Phase Rows</span>
                <Target className="h-4 w-4 shrink-0 text-primary" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {phases.length}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                Across {coverage.length} challenge types
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Types Fully Configured</span>
                <Layers
                  className={cn(
                    "h-4 w-4 shrink-0",
                    incompleteTypes.length > 0
                      ? "text-amber-700 dark:text-amber-400"
                      : "text-emerald-700 dark:text-emerald-400",
                  )}
                />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {completeCount} / {coverage.length}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Declared phases vs config rows
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Phases with Min Days</span>
                <Calendar className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {phasesWithMinDays.length}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Evaluation phases with a day floor
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Active Phase Overrides</span>
                <AlertTriangle
                  className={cn(
                    "h-4 w-4 shrink-0",
                    Object.keys(challengeOverrides).length > 0
                      ? "text-amber-700 dark:text-amber-400"
                      : "text-muted-foreground",
                  )}
                />
              </div>
              <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {Object.keys(challengeOverrides).length}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                {zeroMinDaysEval.length} eval phase(s) with 0 min days
              </p>
            </div>
          </section>

          {/* Data table */}
          <Card>
            <CardHeader className="pb-2">
              <span className="text-sm font-medium">Phase Configurations</span>
              <p className="text-xs text-muted-foreground">
                Minimum trading days shown in teal, no-requirement phases flagged amber, funded phases emerald. Click a row for detail, override edits, and history.
              </p>
            </CardHeader>
            <CardContent>
              <DataTable
                columns={columns}
                data={filteredPhases}
                rowKey={(r) => r.id}
                toolbar={toolbar}
                onRowClick={(r) => openConfig(r.id)}
                searchableText={(r) =>
                  `${r.challengeTypeName} ${r.phaseName} ${r.minTradingDays} ${r.maxDays} ${r.profitTargetPct} ${r.maxDrawdownPct} ${r.dailyDrawdownPct} ${r.profitSplit} ${r.accountSize}`
                }
                searchPlaceholder="Search phases by type, name, or parameters…"
                pageSize={15}
                emptyTitle={
                  typeFilter !== "all"
                    ? `No phase configurations for ${challengeTypeLabel(typeFilter)}`
                    : statusFilter !== "all"
                      ? "No phases match this status"
                      : "No phase configurations"
                }
                emptyDescription={
                  typeFilter !== "all"
                    ? "This type has no phase rows matching the current filters."
                    : "Challenge phase configs will appear here."
                }
                emptyAction={
                  typeFilter !== "all" || statusFilter !== "all" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => navigate("challenge-programs", {})}
                    >
                      Clear filters
                    </Button>
                  ) : undefined
                }
                exportCsv={{
                  filename: "challenge-phase-configs",
                  headers: CSV_HEADERS,
                  toRow: (r) => [
                    r.challengeTypeName,
                    r.phaseName,
                    String(r.phaseOrder),
                    String(r.accountSize),
                    String(r.profitTargetPct),
                    String(r.maxDrawdownPct),
                    String(r.dailyDrawdownPct),
                    String(r.minTradingDays),
                    String(r.maxDays),
                    String(r.profitSplit),
                    r.isFunded ? "funded" : phaseRowStatus(r),
                    r.updatedAt ?? "",
                    r.updatedBy ?? "",
                  ],
                }}
              />
            </CardContent>
          </Card>

          {/* Min days distribution */}
          <Card>
            <CardHeader className="pb-2">
              <span className="text-sm font-medium">Minimum Trading Days Distribution</span>
              <p className="text-xs text-muted-foreground">
                Share of all {phases.length} config rows per minimum-days bucket — click a row to filter the table.
              </p>
            </CardHeader>
            <CardContent className="space-y-3">
              {phases.length === 0 ? (
                <EmptyState
                  title="No config rows to distribute"
                  description="The minimum-days distribution appears once phase configurations exist."
                  icon={Calendar}
                />
              ) : minDaysDistribution.length === 0 && zeroMinDaysEval.length === 0 ? (
                <EmptyState
                  title="No minimum-days data"
                  description="No config rows qualify for the distribution yet."
                  icon={Calendar}
                />
              ) : minDaysDistribution.length === 1 && zeroMinDaysEval.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  All {minDaysDistribution[0].count} min-days phase
                  {minDaysDistribution[0].count === 1 ? "" : "s"} require{" "}
                  <span className="font-medium text-foreground tabular-nums">
                    {minDaysDistribution[0].days} days
                  </span>
                  .
                </p>
              ) : (
                <>
                  {minDaysDistribution.map(({ days, count, pct }) => (
                    <button
                      key={days}
                      type="button"
                      className="flex w-full items-center gap-3 rounded-md px-1 py-0.5 text-start hover:bg-muted/50"
                      onClick={() => setFilter("status", "min-days")}
                    >
                      <div className="flex min-w-[100px] items-center gap-1.5">
                        <Calendar className="h-4 w-4 text-teal-500" aria-hidden />
                        <span className="font-medium tabular-nums">{days} days</span>
                      </div>
                      <div className="max-w-md flex-1">
                        <Progress value={pct} className="h-2" />
                      </div>
                      <span className="w-24 text-end font-mono text-sm tabular-nums text-muted-foreground">
                        {count} phase{count === 1 ? "" : "s"} ({pct}%)
                      </span>
                    </button>
                  ))}
                  {zeroMinDaysEval.length > 0 && (
                    <button
                      type="button"
                      className="flex w-full items-center gap-3 rounded-md px-1 py-0.5 text-start hover:bg-muted/50"
                      onClick={() => setFilter("status", "no-min-days")}
                    >
                      <div className="flex min-w-[100px] items-center gap-1.5">
                        <AlertTriangle className="h-4 w-4 text-amber-500" aria-hidden />
                        <span className="font-medium text-muted-foreground">Not required</span>
                      </div>
                      <div className="max-w-md flex-1">
                        <Progress value={zeroPct} className="h-2" />
                      </div>
                      <span className="w-24 text-end font-mono text-sm tabular-nums text-muted-foreground">
                        {zeroMinDaysEval.length} phase{zeroMinDaysEval.length === 1 ? "" : "s"} ({zeroPct}%)
                      </span>
                    </button>
                  )}
                </>
              )}
            </CardContent>
          </Card>

          {/* Tenant gate panel */}
          <Card>
            <CardHeader className="pb-2">
              <span className="flex items-center gap-1.5 text-sm font-medium">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden /> Tenant Feature Gates
              </span>
              <p className="text-xs text-muted-foreground">
                Live tenants with the <code>challenges.two-phase</code> feature enabled.
              </p>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              {gateTenants.length === 0 ? (
                <EmptyState
                  title="No tenants gated on challenges.two-phase"
                  description="Enable the feature on a tenant to admit it to multi-phase programs."
                  icon={ShieldCheck}
                />
              ) : (
                gateTenants.map((t) => (
                  <Badge key={t.id} variant="outline" className="items-center gap-1 text-[10px]">
                    <Users className="h-2.5 w-2.5" aria-hidden />
                    {t.name}
                  </Badge>
                ))
              )}
            </CardContent>
          </Card>

          {/* Cloned Templates Published to Tenants */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <div>
                <span className="flex items-center gap-1.5 text-sm font-medium">
                  <Copy className="h-3.5 w-3.5" aria-hidden /> Cloned Tenant Templates ({clonedTemplates.length})
                </span>
                <p className="text-xs text-muted-foreground">
                  Challenge blueprints cloned from the global catalog into live prop-firm tenants.
                </p>
              </div>
              <Button size="sm" variant="outline" disabled={isReadOnly} onClick={() => openCloneDialog()}>
                Clone Another
              </Button>
            </CardHeader>
            <CardContent>
              {clonedTemplates.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No templates cloned yet. Click &quot;Clone Template&quot; or open any phase row to push a vetted blueprint into a tenant&apos;s workspace.
                </p>
              ) : (
                <div className="space-y-2">
                  {clonedTemplates.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs"
                    >
                      <div>
                        <div className="text-sm font-medium">{item.templateName}</div>
                        <div className="tabular-nums text-muted-foreground">
                          Target: <span className="font-medium text-foreground">{item.targetTenantName}</span> · $
                          {item.accountSize.toLocaleString()} · Target {item.profitTargetPct}% · DD{" "}
                          {item.dailyDrawdownPct}%/{item.maxDrawdownPct}%
                        </div>
                      </div>
                      <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                        {item.clonedAt.slice(0, 16).replace("T", " ")} UTC
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </PageAsyncBoundary>
      </PageContent>

      {/* ══ SIBLING OVERLAY 1: Detail Sheet ══ */}
      <Sheet open={!!selected} onOpenChange={(open) => !open && closeConfig()}>
        <SheetContent size="xl">
          {selected ? (
            <>
              <SheetHeader>
                <SheetTitle>
                  {selected.challengeTypeName} — {selected.phaseName}
                </SheetTitle>
                <SheetDescription>
                  Config {selected.id} · phase #{selected.phaseOrder}
                  {selected.updatedAt
                    ? ` · updated ${selected.updatedAt} by ${selected.updatedBy ?? "unknown"}`
                    : ""}
                </SheetDescription>
              </SheetHeader>

              <SheetBody className="space-y-4">
                <div className="grid grid-cols-2 gap-2 text-sm">
                  {[
                    ["Account size", `$${selected.accountSize.toLocaleString()}`],
                    ["Profit target", `${selected.profitTargetPct}%`],
                    ["Max drawdown", `${selected.maxDrawdownPct}%`],
                    ["Daily drawdown", `${selected.dailyDrawdownPct}%`],
                    ["Min trading days", selected.isFunded ? "n/a (funded)" : String(selected.minTradingDays)],
                    ["Max days", selected.maxDays > 0 ? `${selected.maxDays} days` : "No limit"],
                    ["Profit split", selected.profitSplit > 0 ? `${selected.profitSplit}% to trader` : "—"],
                    ["Funded phase", selected.isFunded ? "Yes" : "No"],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-md border bg-muted/30 p-2">
                      <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                        {label}
                      </div>
                      <div className="font-mono tabular-nums">{value}</div>
                    </div>
                  ))}
                </div>

                {/* Live validation vs global-defaults d6/d7 */}
                <div className="rounded-md border p-3">
                  <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium">
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
                    Platform risk defaults ({liveRiskDefaults.daily}% daily / {liveRiskDefaults.max}% max)
                  </div>
                  {(() => {
                    const m = matchesRiskDefaults(selected);
                    if (m.daily && m.max) {
                      return (
                        <p className="text-xs text-emerald-600">
                          Drawdown limits match live platform defaults.
                        </p>
                      );
                    }
                    return (
                      <p className="text-xs tabular-nums text-amber-600">
                        Drift:{" "}
                        {!m.daily && `daily ${selected.dailyDrawdownPct}% vs ${liveRiskDefaults.daily}% `}
                        {!m.max && `max ${selected.maxDrawdownPct}% vs ${liveRiskDefaults.max}%`}
                      </p>
                    );
                  })()}
                </div>

                {/* Change history */}
                <div className="rounded-md border p-3">
                  <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium">
                    <History className="h-3.5 w-3.5" aria-hidden />
                    Change history
                  </div>
                  {drawerHistory.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      No logged changes for this config yet.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {drawerHistory.slice(0, 5).map((c) => (
                        <li key={c.id} className="text-xs">
                          <span className="font-medium">{c.field}</span>:{" "}
                          {c.oldValue} to {c.newValue}
                          <div className="text-muted-foreground">
                            {c.actor} · {c.timestamp} · {c.reason}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Usage */}
                <div className="rounded-md border p-3">
                  <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium">
                    <Users className="h-3.5 w-3.5" aria-hidden />
                    Live Usage
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant="outline" className="text-[10px] tabular-nums">
                      {usageAccounts.length} account{usageAccounts.length === 1 ? "" : "s"}
                    </Badge>
                    <Badge variant="outline" className="text-[10px] tabular-nums">
                      {usageTenants.size} tenant{usageTenants.size === 1 ? "" : "s"}
                    </Badge>
                  </div>
                </div>
              </SheetBody>
              <SheetFooter className="flex-wrap sm:justify-between">
                <Button variant="outline" size="sm" onClick={() => closeConfig()}>
                  Close
                </Button>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={isReadOnly}
                    onClick={() => openEditPhaseDialog(selected)}
                  >
                    <Pencil className="me-1.5 h-3.5 w-3.5" /> Edit Override
                  </Button>
                  <Button
                    size="sm"
                    disabled={isReadOnly}
                    onClick={() => openCloneDialog(selected)}
                  >
                    <Copy className="me-1.5 h-3.5 w-3.5" /> Clone
                  </Button>
                </div>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* ══ SIBLING OVERLAY 2: Clone Template Dialog ══ */}
      <Dialog open={cloneDialogOpen} onOpenChange={setCloneDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Clone Challenge Template to Tenant</DialogTitle>
            <DialogDescription>
              Publish a ready-to-launch copy of a canonical challenge phase template into a prop firm&apos;s catalog.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="space-y-1.5">
              <Label>Source Blueprint</Label>
              <Select value={cloneSourceId} onValueChange={setCloneSourceId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select challenge phase template" />
                </SelectTrigger>
                <SelectContent>
                  {phases.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.challengeTypeName} — {p.phaseName} (${p.accountSize.toLocaleString()})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Destination Tenant</Label>
              <Select value={cloneTargetTenantId} onValueChange={setCloneTargetTenantId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select target tenant" />
                </SelectTrigger>
                <SelectContent>
                  {tenants.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Cloned Program Name</Label>
              <Input
                value={cloneCustomName}
                onChange={(e) => setCloneCustomName(e.target.value)}
                placeholder="e.g. Standard 2-Step $100K (Launch Edition)"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCloneDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleConfirmClone}>Clone &amp; Publish</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ══ SIBLING OVERLAY 3: Edit Phase Override Dialog ══ */}
      <Dialog open={editingPhase !== null} onOpenChange={(open) => !open && setEditingPhase(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Edit Phase Override — {editingPhase?.phaseName}
            </DialogTitle>
            <DialogDescription>
              Persists an audited phase rule override to the Config Ecosystem store.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Daily Drawdown (%)</Label>
              <Input
                type="number"
                className="font-mono tabular-nums"
                value={draftDailyDD}
                onChange={(e) => setDraftDailyDD(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Max Drawdown (%)</Label>
              <Input
                type="number"
                className="font-mono tabular-nums"
                value={draftMaxDD}
                onChange={(e) => setDraftMaxDD(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Profit Target (%)</Label>
              <Input
                type="number"
                className="font-mono tabular-nums"
                value={draftProfitTarget}
                onChange={(e) => setDraftProfitTarget(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Min Trading Days</Label>
              <Input
                type="number"
                className="font-mono tabular-nums"
                value={draftMinDays}
                onChange={(e) => setDraftMinDays(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingPhase(null)}>
              Cancel
            </Button>
            <Button onClick={handleStageOverrideSave}>Continue to 2FA</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ══ SIBLING OVERLAY 4: SensitiveActionDialog ══ */}
      <SensitiveActionDialog
        open={pendingOverride !== null}
        onOpenChange={(open) => !open && setPendingOverride(null)}
        actionKey="challenge_catalog.update"
        title={`Save phase override — ${pendingOverride?.phase.phaseName ?? ""}`}
        consequence="Updates challenge phase rules in Config Ecosystem store and recalculates risk default drift."
        blastRadius={[
          `Phase ID: ${pendingOverride?.phase.id ?? ""}`,
          `Challenge Type: ${pendingOverride?.phase.challengeTypeName ?? ""}`,
        ]}
        approvalPayload={{
          phaseId: pendingOverride?.phase.id ?? "",
          patch: pendingOverride?.patch ?? {},
        }}
        beforeState={
          pendingOverride
            ? {
                dailyDrawdownPct: pendingOverride.phase.dailyDrawdownPct,
                maxDrawdownPct: pendingOverride.phase.maxDrawdownPct,
                profitTargetPct: pendingOverride.phase.profitTargetPct,
                minTradingDays: pendingOverride.phase.minTradingDays,
              }
            : undefined
        }
        afterState={pendingOverride ? pendingOverride.patch : undefined}
        requireReason
        onExecute={handleExecuteOverride}
      />
    </Page>
  );
}
