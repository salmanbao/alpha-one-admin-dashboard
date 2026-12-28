"use client";

/**
 * Challenge Programs — platform-admin super-admin view.
 *
 * Complete governance surface for the challenge program catalog:
 * - Phase Catalog with live Global Defaults risk-alignment checks (`d6`/`d7`),
 *   persisted overrides + resets, custom phase template creation/deletion, and
 *   minimum trading days distribution.
 * - Program Types & Coverage overview across all declared challenge types.
 * - Tenant Deployments & Gates with live `challenges.two-phase` switches and
 *   cloned tenant blueprint management.
 * - Unified Audit & Change History combining store audit entries and seed logs.
 */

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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { DataTable, type Column } from "@/components/platform/data-table";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState } from "@/components/platform/guards";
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
import { useConsoleStore } from "@/lib/platform/console-store";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import { setTenantFlagOverride } from "@/lib/platform/feature-flags-store";
import {
  clearChallengePhaseOverride,
  saveChallengePhaseOverride,
  useConfigEcosystem,
} from "@/lib/platform/config-ecosystem-store";
import {
  cloneChallengeTemplateToTenant,
  createCustomChallengePhase,
  deleteCustomChallengePhase,
  removeClonedChallengeTemplate,
  useClonedChallengeTemplates,
  useCustomChallengePhases,
  validatePhaseRules,
} from "@/lib/platform/challenge-templates-store";
import {
  getChallengePhaseConfigs,
  getChangeHistory,
  tradingAccounts,
  type ChallengePhaseConfig,
} from "@/lib/platform/mock-data";
import {
  challengeTypeLabel,
  phaseRowStatus,
  sortPhaseConfigs,
  typeCoverage,
} from "@/lib/platform/challenge-catalog";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Copy,
  Download,
  Flag,
  Gauge,
  History,
  Layers,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Target,
  Trash2,
  Users,
} from "lucide-react";

interface PhaseRow extends ChallengePhaseConfig {
  challengeTypeName: string;
  hasOverride: boolean;
  isCustom?: boolean;
  notes?: string;
}

type CatalogTab = "catalog" | "types" | "deployments" | "audit";
type RowStatus = "funded" | "no-min-days" | "min-days";
type RiskFilter = "all" | "in-sync" | "drifted" | "overridden" | "custom";

const STATUS_FILTERS: Array<{ value: RowStatus | "all"; label: string }> = [
  { value: "all", label: "All statuses" },
  { value: "min-days", label: "Requires min days" },
  { value: "no-min-days", label: "No min days required" },
  { value: "funded", label: "Funded" },
];

const CSV_HEADERS = [
  "ID",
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
  "Source",
  "Updated At",
  "Updated By",
];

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

function parseParams(params: Record<string, string>): {
  type: string;
  status: string;
  risk: RiskFilter;
} {
  const rawRisk = params.risk ?? "all";
  const risk: RiskFilter =
    rawRisk === "in-sync" ||
    rawRisk === "drifted" ||
    rawRisk === "overridden" ||
    rawRisk === "custom"
      ? rawRisk
      : "all";
  return {
    type: params.type ?? "all",
    status: params.status ?? "all",
    risk,
  };
}

function readLiveGlobalDefaults(): {
  daily: number;
  max: number;
  p1Target: number;
  p2Target: number;
  profitSplit: number;
} {
  const fallback = { daily: 5, max: 10, p1Target: 8, p2Target: 5, profitSplit: 80 };
  if (typeof window === "undefined") return fallback;
  try {
    const raw = JSON.parse(
      window.localStorage.getItem("pfaas:platform-admin:global-defaults") ?? "null",
    ) as Record<string, { value?: string }> | null;
    const num = (id: string, fb: number) => {
      const v = Number(raw?.[id]?.value);
      return Number.isFinite(v) && v > 0 ? v : fb;
    };
    return {
      daily: num("d6", fallback.daily),
      max: num("d7", fallback.max),
      p1Target: num("d22", fallback.p1Target),
      p2Target: num("d23", fallback.p2Target),
      profitSplit: num("d25", fallback.profitSplit),
    };
  } catch {
    return fallback;
  }
}

interface PendingOverrideSave {
  phase: PhaseRow;
  patch: {
    dailyDrawdownPct: number;
    maxDrawdownPct: number;
    profitTargetPct: number;
    minTradingDays: number;
    maxDays: number;
    profitSplit: number;
  };
}

export function ChallengeProgramsPage() {
  const { user, router, navigate, isImpersonating } = usePlatform();
  const actor = user?.name ?? "Platform Operator";
  const isReadOnly =
    isImpersonating || getRoleWorkspaceProfile(user).accessLevel === "Read-only review";
  const allTenants = useTenants();
  const tenants = useMemo(() => allTenants.filter((t) => t.id !== "platform"), [allTenants]);
  const { challengeOverrides } = useConfigEcosystem();
  const customPhases = useCustomChallengePhases();
  const clonedTemplates = useClonedChallengeTemplates();
  const consoleStore = useConsoleStore();

  const { type: typeFilter, status: statusFilter, risk: riskFilter } = useMemo(
    () => parseParams(router.params),
    [router.params],
  );

  const [activeTab, setActiveTab] = useState<CatalogTab>("catalog");
  const [clonedSearch, setClonedSearch] = useState("");
  const [auditSearch, setAuditSearch] = useState("");

  const setFilter = (key: "type" | "status" | "risk", value: string) => {
    const next: Record<string, string> = { ...router.params };
    if (value === "all") delete next[key];
    else next[key] = value;
    navigate("challenge-programs", next, { replace: true });
  };

  // Clone template dialog state
  const [cloneDialogOpen, setCloneDialogOpen] = useState(false);
  const [cloneSourceId, setCloneSourceId] = useState<string>("");
  const [cloneTargetTenantId, setCloneTargetTenantId] = useState<string>("");
  const [cloneCustomName, setCloneCustomName] = useState("");

  // Edit phase override dialog state (sibling to Sheet — never nested)
  const [editingPhase, setEditingPhase] = useState<PhaseRow | null>(null);
  const [draftDailyDD, setDraftDailyDD] = useState("");
  const [draftMaxDD, setDraftMaxDD] = useState("");
  const [draftProfitTarget, setDraftProfitTarget] = useState("");
  const [draftMinDays, setDraftMinDays] = useState("");
  const [draftMaxDays, setDraftMaxDays] = useState("");
  const [draftProfitSplit, setDraftProfitSplit] = useState("");
  const [editErrors, setEditErrors] = useState<Record<string, string>>({});
  const [pendingOverride, setPendingOverride] = useState<PendingOverrideSave | null>(null);

  // Create custom phase drawer state
  const [createOpen, setCreateOpen] = useState(false);
  const [newTypeId, setNewTypeId] = useState("ct-3");
  const [newPhaseName, setNewPhaseName] = useState("");
  const [newPhaseOrder, setNewPhaseOrder] = useState("1");
  const [newAccountSize, setNewAccountSize] = useState("100000");
  const [newDailyDD, setNewDailyDD] = useState("5");
  const [newMaxDD, setNewMaxDD] = useState("10");
  const [newProfitTarget, setNewProfitTarget] = useState("8");
  const [newMinDays, setNewMinDays] = useState("5");
  const [newMaxDays, setNewMaxDays] = useState("30");
  const [newProfitSplit, setNewProfitSplit] = useState("80");
  const [newIsFunded, setNewIsFunded] = useState(false);
  const [newNotes, setNewNotes] = useState("");
  const [createErrors, setCreateErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!cloneTargetTenantId && tenants[0]) {
      setCloneTargetTenantId(tenants[0].id);
    }
  }, [tenants, cloneTargetTenantId]);

  const liveDefaults = readLiveGlobalDefaults();
  const baseCoverage = useMemo(() => typeCoverage(), []);

  const phases = useMemo((): PhaseRow[] => {
    const combined: Array<ChallengePhaseConfig & { isCustom?: boolean; notes?: string }> = [
      ...getChallengePhaseConfigs(),
      ...customPhases,
    ];
    return sortPhaseConfigs(combined).map((p) => {
      const override = challengeOverrides[p.id];
      const ext = p as ChallengePhaseConfig & { isCustom?: boolean; notes?: string };
      return {
        ...p,
        dailyDrawdownPct: override?.dailyDrawdownPct ?? p.dailyDrawdownPct,
        maxDrawdownPct: override?.maxDrawdownPct ?? p.maxDrawdownPct,
        profitTargetPct: override?.profitTargetPct ?? p.profitTargetPct,
        minTradingDays: override?.minTradingDays ?? p.minTradingDays,
        maxDays: override?.maxDays ?? p.maxDays,
        profitSplit: override?.profitSplit ?? p.profitSplit,
        accountSize: override?.accountSize ?? p.accountSize,
        updatedAt: override?.updatedAt ? override.updatedAt.slice(0, 10) : p.updatedAt,
        updatedBy: override?.updatedBy ?? p.updatedBy,
        challengeTypeName: challengeTypeLabel(p.challengeTypeId),
        hasOverride: Boolean(override),
        isCustom: Boolean(ext.isCustom),
        notes: ext.notes,
      };
    });
  }, [challengeOverrides, customPhases]);

  const coverage = useMemo(() => {
    return baseCoverage.map((item) => {
      const typePhases = phases.filter((p) => p.challengeTypeId === item.type.id);
      const configured = typePhases.length;
      const complete = configured >= item.expected;
      const driftedCount = typePhases.filter(
        (p) =>
          p.dailyDrawdownPct !== liveDefaults.daily ||
          p.maxDrawdownPct !== liveDefaults.max,
      ).length;
      const accountSizes = Array.from(new Set(typePhases.map((p) => p.accountSize))).sort(
        (a, b) => a - b,
      );
      const maxSplit = typePhases.reduce((m, p) => Math.max(m, p.profitSplit), 0);
      const liveAccounts = tradingAccounts.filter((a) =>
        typePhases.some((p) => p.id === a.phaseConfigId),
      ).length;
      return {
        ...item,
        configured,
        complete,
        driftedCount,
        accountSizes,
        maxSplit,
        liveAccounts,
      };
    });
  }, [baseCoverage, phases, liveDefaults.daily, liveDefaults.max]);

  const incompleteTypes = coverage.filter((c) => !c.complete);
  const completeCount = coverage.length - incompleteTypes.length;

  const isPhaseInSync = (p: PhaseRow) =>
    p.dailyDrawdownPct === liveDefaults.daily && p.maxDrawdownPct === liveDefaults.max;

  const alignedCount = useMemo(
    () => phases.filter(isPhaseInSync).length,
    [phases, liveDefaults.daily, liveDefaults.max],
  );
  const overrideCount = Object.keys(challengeOverrides).length;

  const filteredPhases = useMemo(
    () =>
      phases.filter((p) => {
        if (typeFilter !== "all" && p.challengeTypeId !== typeFilter) return false;
        if (statusFilter !== "all" && phaseRowStatus(p) !== statusFilter) return false;
        if (riskFilter === "in-sync" && !isPhaseInSync(p)) return false;
        if (riskFilter === "drifted" && isPhaseInSync(p)) return false;
        if (riskFilter === "overridden" && !p.hasOverride) return false;
        if (riskFilter === "custom" && !p.isCustom) return false;
        return true;
      }),
    [phases, typeFilter, statusFilter, riskFilter, liveDefaults.daily, liveDefaults.max],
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

  const filteredCloned = useMemo(() => {
    const q = clonedSearch.trim().toLowerCase();
    if (!q) return clonedTemplates;
    return clonedTemplates.filter(
      (c) =>
        c.templateName.toLowerCase().includes(q) ||
        c.targetTenantName.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q) ||
        c.sourceConfigId.toLowerCase().includes(q),
    );
  }, [clonedTemplates, clonedSearch]);

  const combinedAudit = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    const storeRows = consoleStore.audit
      .filter((ev) => ev.action.startsWith("challenge_catalog."))
      .map((ev) => ({
        id: `store-${ev.id}`,
        at: ev.at,
        actor: ev.actor,
        action: ev.action,
        target: ev.target ?? "challenge_catalog",
        detail: ev.detail ?? "",
        severity: ev.severity,
        source: "live" as const,
      }));

    const seedRows = getChangeHistory()
      .filter((c) => c.entityType === "Phase" || c.entityType === "Challenge")
      .map((c) => ({
        id: `seed-${c.id}`,
        at: c.timestamp,
        actor: c.actor,
        action: `catalog.${c.entityType.toLowerCase()}.${c.field}`,
        target: c.entityId,
        detail: `${c.oldValue} → ${c.newValue}${c.reason ? ` · ${c.reason}` : ""}`,
        severity: "info" as const,
        source: "history" as const,
      }));

    return [...storeRows, ...seedRows]
      .filter((row) => {
        if (!q) return true;
        return (
          row.action.toLowerCase().includes(q) ||
          row.target.toLowerCase().includes(q) ||
          row.actor.toLowerCase().includes(q) ||
          row.detail.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
      .slice(0, 60);
  }, [consoleStore.audit, auditSearch]);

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

  const openCreateDrawer = (presetTypeId?: string) => {
    if (isReadOnly) return;
    closeConfig();
    if (presetTypeId) setNewTypeId(presetTypeId);
    setNewPhaseName("");
    setNewPhaseOrder("1");
    setNewAccountSize("100000");
    setNewDailyDD(String(liveDefaults.daily));
    setNewMaxDD(String(liveDefaults.max));
    setNewProfitTarget(String(liveDefaults.p1Target));
    setNewMinDays("5");
    setNewMaxDays("30");
    setNewProfitSplit(String(liveDefaults.profitSplit));
    setNewIsFunded(false);
    setNewNotes("");
    setCreateErrors({});
    setCreateOpen(true);
  };

  const handleCreateCustomPhase = () => {
    if (isReadOnly) return;
    const result = createCustomChallengePhase(
      {
        challengeTypeId: newTypeId,
        phaseName: newPhaseName,
        phaseOrder: Number(newPhaseOrder),
        accountSize: Number(newAccountSize),
        dailyDrawdownPct: Number(newDailyDD),
        maxDrawdownPct: Number(newMaxDD),
        profitTargetPct: Number(newProfitTarget),
        minTradingDays: Number(newMinDays),
        maxDays: Number(newMaxDays),
        profitSplit: Number(newProfitSplit),
        isFunded: newIsFunded,
        notes: newNotes,
      },
      actor,
    );
    if (!result.ok) {
      setCreateErrors(result.errors);
      return;
    }
    toast({
      title: "Custom phase created",
      description: `Added "${result.phase.phaseName}" to ${challengeTypeLabel(result.phase.challengeTypeId)}.`,
    });
    setCreateOpen(false);
  };

  const handleDeleteCustomPhase = (phase: PhaseRow) => {
    if (isReadOnly || !phase.isCustom) return;
    const deleted = deleteCustomChallengePhase(phase.id, actor);
    if (deleted) {
      if (selectedId === phase.id) closeConfig();
      toast({
        title: "Custom phase deleted",
        description: `Removed "${phase.phaseName}".`,
        variant: "destructive",
      });
    }
  };

  const handleRevertOverride = (phase: PhaseRow) => {
    if (isReadOnly || !phase.hasOverride) return;
    const cleared = clearChallengePhaseOverride(
      phase.id,
      actor,
      "Reverted override from Challenge Programs console",
    );
    if (cleared) {
      toast({
        title: "Override reverted",
        description: `${phase.challengeTypeName} — ${phase.phaseName} restored to baseline.`,
      });
    }
  };

  const openCloneDialog = (source?: PhaseRow) => {
    if (isReadOnly) return;
    const chosen = source ?? phases[0];
    if (!chosen) return;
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
    closeConfig();
    setEditingPhase(phase);
    setDraftDailyDD(String(phase.dailyDrawdownPct));
    setDraftMaxDD(String(phase.maxDrawdownPct));
    setDraftProfitTarget(String(phase.profitTargetPct));
    setDraftMinDays(String(phase.minTradingDays));
    setDraftMaxDays(String(phase.maxDays));
    setDraftProfitSplit(String(phase.profitSplit));
    setEditErrors({});
  };

  const handleStageOverrideSave = () => {
    if (!editingPhase) return;
    const daily = Number(draftDailyDD);
    const max = Number(draftMaxDD);
    const target = Number(draftProfitTarget);
    const minDays = Number(draftMinDays);
    const maxDays = Number(draftMaxDays);
    const split = Number(draftProfitSplit);

    const errs = validatePhaseRules({
      dailyDrawdownPct: daily,
      maxDrawdownPct: max,
      profitTargetPct: target,
      minTradingDays: minDays,
      maxDays,
      profitSplit: split,
    });
    if (Object.keys(errs).length > 0) {
      setEditErrors(errs);
      return;
    }

    const targetPhase = editingPhase;
    setEditingPhase(null);
    setPendingOverride({
      phase: targetPhase,
      patch: {
        dailyDrawdownPct: daily,
        maxDrawdownPct: max,
        profitTargetPct: target,
        minTradingDays: Math.round(minDays),
        maxDays: Math.round(maxDays),
        profitSplit: split,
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
    const cleanName =
      cloneCustomName.trim() || `${source.challengeTypeName} — ${source.phaseName}`;
    cloneChallengeTemplateToTenant(
      {
        sourceConfigId: source.id,
        templateName: cleanName,
        targetTenantId: tenant.id,
        targetTenantName: tenant.name,
        accountSize: source.accountSize,
        profitTargetPct: source.profitTargetPct,
        maxDrawdownPct: source.maxDrawdownPct,
        dailyDrawdownPct: source.dailyDrawdownPct,
        minTradingDays: source.minTradingDays,
        profitSplit: source.profitSplit,
      },
      actor,
    );
    toast({
      title: "Challenge template cloned to tenant",
      description: `Published "${cleanName}" into ${tenant.name}'s challenge catalog.`,
    });
    setCloneDialogOpen(false);
  };

  const handleRetractClone = (id: string, name: string) => {
    if (isReadOnly) return;
    const removed = removeClonedChallengeTemplate(id, actor);
    if (removed) {
      toast({
        title: "Cloned template retracted",
        description: `Removed "${name}".`,
        variant: "destructive",
      });
    }
  };

  const handleToggleTwoPhaseGate = (tenantId: string, tenantName: string, currentlyEnabled: boolean) => {
    if (isReadOnly) return;
    setTenantFlagOverride(
      "challenges.two-phase",
      tenantId,
      !currentlyEnabled,
      actor,
      "Updated from Challenge Programs console",
    );
    toast({
      title: !currentlyEnabled ? "Two-phase gate enabled" : "Two-phase gate disabled",
      description: `challenges.two-phase ${!currentlyEnabled ? "enabled" : "disabled"} for ${tenantName}.`,
    });
  };

  const handleExportCsv = () => {
    exportToCsv(
      filteredPhases,
      [
        { key: "id", header: "ID", value: (r) => r.id },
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
        { key: "source", header: "Source", value: (r) => (r.isCustom ? "custom" : r.hasOverride ? "override" : "baseline") },
        { key: "updatedAt", header: "Updated At", value: (r) => r.updatedAt ?? "" },
        { key: "updatedBy", header: "Updated By", value: (r) => r.updatedBy ?? "" },
      ],
      `challenge-phase-configs-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const handleExportJson = () => {
    downloadJsonFile(`challenge-programs-${new Date().toISOString().slice(0, 10)}.json`, {
      exportedAt: new Date().toISOString(),
      riskDefaults: liveDefaults,
      totalPhases: phases.length,
      phases,
      clonedTemplates,
    });
    toast({
      title: "JSON exported",
      description: `Downloaded ${phases.length} challenge phase configs.`,
    });
  };

  const columns: Column<PhaseRow>[] = [
    {
      key: "challengeTypeName",
      header: "Challenge Type",
      cell: (r) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-sm font-medium">{r.challengeTypeName}</span>
          {r.isCustom ? (
            <Badge variant="outline" className="border-primary/40 text-[9px] text-primary">
              custom
            </Badge>
          ) : null}
          {r.hasOverride ? (
            <Badge variant="secondary" className="text-[9px]">
              override
            </Badge>
          ) : null}
        </div>
      ),
      sortValue: (r) => r.challengeTypeName,
    },
    {
      key: "phaseName",
      header: "Phase",
      cell: (r) => (
        <span className="text-sm">
          {r.phaseName} (#{r.phaseOrder})
        </span>
      ),
      sortValue: (r) =>
        (Number(r.challengeTypeId.replace(/\D/g, "")) || 99) * 1000 + r.phaseOrder,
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
      key: "dailyDrawdownPct",
      header: "Daily / Max DD",
      numeric: true,
      cell: (r) => (
        <span className="font-mono text-sm tabular-nums">
          {r.dailyDrawdownPct}% / {r.maxDrawdownPct}%
        </span>
      ),
      sortValue: (r) => r.dailyDrawdownPct,
    },
    {
      key: "riskSync",
      header: "Risk Sync",
      cell: (r) => {
        const sync = isPhaseInSync(r);
        return (
          <StatusBadge tone={sync ? "success" : "warning"}>
            {sync ? "In Sync" : "Drifted"}
          </StatusBadge>
        );
      },
      sortValue: (r) => (isPhaseInSync(r) ? 1 : 0),
    },
    {
      key: "profitTargetPct",
      header: "Target",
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
      key: "minTradingDays",
      header: "Min Days",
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
              None
            </Badge>
          );
        }
        return (
          <span className="font-mono text-sm tabular-nums">{r.minTradingDays}d</span>
        );
      },
      sortValue: (r) => r.minTradingDays,
    },
    {
      key: "profitSplit",
      header: "Split",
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
      key: "actions",
      header: "Actions",
      cell: (r) => (
        <div className="flex items-center gap-0.5">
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
          {r.hasOverride ? (
            <Button
              size="sm"
              variant="ghost"
              disabled={isReadOnly}
              className="h-7 px-2 text-xs"
              onClick={(e) => {
                e.stopPropagation();
                handleRevertOverride(r);
              }}
              aria-label={`Revert ${r.phaseName}`}
              title="Revert override"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </Button>
          ) : null}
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
          {r.isCustom ? (
            <Button
              size="sm"
              variant="ghost"
              disabled={isReadOnly}
              className="h-7 px-2 text-xs text-destructive"
              onClick={(e) => {
                e.stopPropagation();
                handleDeleteCustomPhase(r);
              }}
              aria-label={`Delete ${r.phaseName}`}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          ) : null}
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
        >
          {type.name}
          {!complete ? (
            <AlertTriangle className="h-3 w-3 text-amber-500" aria-hidden />
          ) : null}
        </Button>
      ))}
      <div className="ms-auto flex flex-wrap items-center gap-2">
        <Select value={riskFilter} onValueChange={(v) => setFilter("risk", v)}>
          <SelectTrigger className="h-8 w-36 text-xs" aria-label="Filter by risk alignment">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All risk states</SelectItem>
            <SelectItem value="in-sync">In Sync</SelectItem>
            <SelectItem value="drifted">Drifted</SelectItem>
            <SelectItem value="overridden">Overridden</SelectItem>
            <SelectItem value="custom">Custom only</SelectItem>
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={(v) => setFilter("status", v)}>
          <SelectTrigger className="h-8 w-44 text-xs" aria-label="Filter by status">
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
  const usageTenants = Array.from(new Set(usageAccounts.map((a) => a.tenantId)));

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
              {overrideCount > 0 ? (
                <Badge variant="outline" className="font-mono text-[10px] tabular-nums">
                  {overrideCount} override{overrideCount === 1 ? "" : "s"} active
                </Badge>
              ) : null}
              {customPhases.length > 0 ? (
                <Badge variant="outline" className="font-mono text-[10px] tabular-nums">
                  {customPhases.length} custom phase{customPhases.length === 1 ? "" : "s"}
                </Badge>
              ) : null}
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
                Canonical challenge phase rules, live drift checks vs Global Defaults ({liveDefaults.daily}% daily / {liveDefaults.max}% max), custom templates, overrides, and tenant deployments.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              disabled={isReadOnly}
              onClick={() => openCreateDrawer()}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" /> Create Phase
            </Button>
            <Button
              variant="outline"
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
              onClick={() => navigate("global-defaults")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Settings2 className="h-3.5 w-3.5" /> Global Defaults
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("risk-engine")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Gauge className="h-3.5 w-3.5" /> Risk Engine
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("feature-flags")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Flag className="h-3.5 w-3.5" /> Feature Flags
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
          <DrawerReadOnlyNotice message="Read-only mode active — creating phases, editing/reverting overrides, cloning templates, and toggling tenant gates are disabled." />
        ) : null}

        {/* Coverage gap warning */}
        {incompleteTypes.length > 0 ? (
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
                  onClick={() => {
                    setActiveTab("catalog");
                    setFilter("type", type.id);
                  }}
                >
                  {type.name}: <span className="font-mono tabular-nums">{configured}/{expected}</span> configs
                </button>
              ))}
            </CardContent>
          </Card>
        ) : null}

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
              {customPhases.length > 0
                ? `${phases.length - customPhases.length} seed + ${customPhases.length} custom`
                : `Across ${coverage.length} challenge types`}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab("types")}
            className={cn(
              "flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40",
              activeTab === "types" && "ring-1 ring-primary/40",
            )}
          >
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
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab("catalog");
              setFilter("risk", riskFilter === "drifted" ? "all" : "drifted");
            }}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40",
              alignedCount < phases.length ? "border-amber-500/40" : "border-border/80",
              riskFilter === "drifted" && activeTab === "catalog" && "ring-1 ring-primary/40",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Risk Default Alignment</span>
              <ShieldCheck
                className={cn(
                  "h-4 w-4 shrink-0",
                  alignedCount < phases.length
                    ? "text-amber-700 dark:text-amber-400"
                    : "text-emerald-700 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {alignedCount} <span className="text-sm font-normal text-muted-foreground">/ {phases.length}</span>
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
              {alignedCount < phases.length
                ? `${phases.length - alignedCount} drifted vs ${liveDefaults.daily}%/${liveDefaults.max}%`
                : `All match ${liveDefaults.daily}%/${liveDefaults.max}% defaults`}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("deployments")}
            className={cn(
              "flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40",
              activeTab === "deployments" && "ring-1 ring-primary/40",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Overrides &amp; Cloned Templates</span>
              <Copy className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {overrideCount} <span className="text-sm font-normal text-muted-foreground">/ {clonedTemplates.length}</span>
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
              {zeroMinDaysEval.length} eval phase(s) with 0 min days
            </p>
          </button>
        </section>

        {/* ══ ZONE 3: 4-Tab Workspace ══ */}
        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as CatalogTab)} className="space-y-4">
          <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 p-1">
            <TabsTrigger value="catalog" className="gap-1.5 text-xs">
              <Target className="h-3.5 w-3.5" />
              Phase Catalog ({phases.length})
            </TabsTrigger>
            <TabsTrigger value="types" className="gap-1.5 text-xs">
              <Layers className="h-3.5 w-3.5" />
              Program Types &amp; Coverage ({coverage.length})
            </TabsTrigger>
            <TabsTrigger value="deployments" className="gap-1.5 text-xs">
              <Users className="h-3.5 w-3.5" />
              Tenant Deployments &amp; Gates ({tenants.length})
            </TabsTrigger>
            <TabsTrigger value="audit" className="gap-1.5 text-xs">
              <History className="h-3.5 w-3.5" />
              Audit &amp; Change History ({combinedAudit.length})
            </TabsTrigger>
          </TabsList>

          {/* ── Tab 1: Phase Catalog ── */}
          <TabsContent value="catalog" className="mt-0 space-y-4">
            <Card>
              <CardHeader className="pb-2">
                <span className="text-sm font-medium">Phase Configurations</span>
                <p className="text-xs text-muted-foreground">
                  Click any row to inspect specs, compare against Global Defaults, edit audited overrides, or clone to a tenant.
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
                    `${r.id} ${r.challengeTypeName} ${r.phaseName} ${r.minTradingDays} ${r.maxDays} ${r.profitTargetPct} ${r.maxDrawdownPct} ${r.dailyDrawdownPct} ${r.profitSplit} ${r.accountSize}`
                  }
                  searchPlaceholder="Search phases by ID, type, name, or parameters…"
                  pageSize={15}
                  emptyTitle="No phases match your filters"
                  emptyDescription="Try clearing the type, risk alignment, or status filters."
                  emptyAction={
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => navigate("challenge-programs", {})}
                    >
                      Clear filters
                    </Button>
                  }
                  exportCsv={{
                    filename: "challenge-phase-configs",
                    headers: CSV_HEADERS,
                    toRow: (r) => [
                      r.id,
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
                      r.isCustom ? "custom" : r.hasOverride ? "override" : "baseline",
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
                  Share of all {phases.length} config rows per minimum-days bucket — click a bucket to filter.
                </p>
              </CardHeader>
              <CardContent className="space-y-3">
                {phases.length === 0 ? (
                  <EmptyState
                    title="No config rows to distribute"
                    description="The minimum-days distribution appears once phase configurations exist."
                    icon={Calendar}
                  />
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
                    {zeroMinDaysEval.length > 0 ? (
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
                    ) : null}
                  </>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* ── Tab 2: Program Types & Coverage ── */}
          <TabsContent value="types" className="mt-0">
            <div className="grid gap-3.5 md:grid-cols-2 lg:grid-cols-3">
              {coverage.map((item) => {
                const pct = item.expected > 0 ? Math.min(100, Math.round((item.configured / item.expected) * 100)) : 100;
                return (
                  <Card key={item.type.id} className="flex flex-col">
                    <CardHeader className="pb-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-serif text-base font-semibold text-foreground">{item.type.name}</p>
                          <p className="font-mono text-[10px] text-muted-foreground">{item.type.id}</p>
                        </div>
                        <StatusBadge tone={item.complete ? "success" : "warning"}>
                          {item.complete ? "Complete" : "Gap"}
                        </StatusBadge>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">{item.type.description}</p>
                    </CardHeader>
                    <CardContent className="flex flex-1 flex-col space-y-3 text-xs">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-muted-foreground">Phase Coverage</span>
                          <span className="font-mono font-semibold tabular-nums">
                            {item.configured}/{item.expected} rows
                          </span>
                        </div>
                        <Progress value={pct} className="h-1.5" />
                      </div>

                      <div className="grid grid-cols-2 gap-2 rounded-lg border bg-muted/20 p-2.5">
                        <div>
                          <p className="text-[10px] text-muted-foreground">Max Split</p>
                          <p className="font-mono font-semibold tabular-nums">
                            {item.maxSplit > 0 ? `${item.maxSplit}%` : "—"}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] text-muted-foreground">Live Accounts</p>
                          <p className="font-mono font-semibold tabular-nums">{item.liveAccounts}</p>
                        </div>
                        <div className="col-span-2">
                          <p className="text-[10px] text-muted-foreground">Account Sizes</p>
                          <p className="font-mono text-[11px] tabular-nums">
                            {item.accountSizes.length > 0
                              ? item.accountSizes.map((s) => `$${(s / 1000).toFixed(0)}K`).join(", ")
                              : "None configured"}
                          </p>
                        </div>
                      </div>

                      {item.driftedCount > 0 ? (
                        <p className="text-[11px] text-amber-700 dark:text-amber-400">
                          <AlertTriangle className="me-1 inline h-3 w-3" />
                          {item.driftedCount} phase(s) drift from {liveDefaults.daily}%/{liveDefaults.max}% defaults
                        </p>
                      ) : null}

                      <div className="mt-auto flex gap-2 pt-1">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 flex-1 text-xs"
                          onClick={() => {
                            setActiveTab("catalog");
                            setFilter("type", item.type.id);
                          }}
                        >
                          Filter Phases
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={isReadOnly}
                          className="h-7 flex-1 text-xs"
                          onClick={() => openCreateDrawer(item.type.id)}
                        >
                          <Plus className="me-1 h-3 w-3" /> Add Phase
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </TabsContent>

          {/* ── Tab 3: Tenant Deployments & Gates ── */}
          <TabsContent value="deployments" className="mt-0 space-y-4">
            <Card>
              <CardHeader className="pb-2">
                <h2 className="font-serif text-base font-semibold">Tenant Challenge Entitlements &amp; Gates</h2>
                <p className="text-xs text-muted-foreground">
                  Manage live <code>challenges.two-phase</code> feature gates across subscribed prop firms.
                </p>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Tenant</TableHead>
                        <TableHead>Challenges Module</TableHead>
                        <TableHead className="text-center">Two-Phase Gate</TableHead>
                        <TableHead className="text-end">Active Accounts</TableHead>
                        <TableHead className="text-end">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {tenants.map((t) => {
                        const modEnabled = t.enabledModules.includes("challenges");
                        const gateEnabled = (t.enabledFeatures ?? []).includes("challenges.two-phase");
                        const acctCount = tradingAccounts.filter((a) => a.tenantId === t.id).length;
                        return (
                          <TableRow key={t.id}>
                            <TableCell>
                              <p className="text-xs font-semibold text-foreground">{t.name}</p>
                              <p className="font-mono text-[10px] capitalize text-muted-foreground">{t.plan}</p>
                            </TableCell>
                            <TableCell>
                              <StatusBadge tone={modEnabled ? "success" : "muted"}>
                                {modEnabled ? "Enabled" : "Disabled"}
                              </StatusBadge>
                            </TableCell>
                            <TableCell className="text-center">
                              <Switch
                                checked={gateEnabled}
                                disabled={isReadOnly}
                                aria-label={`Toggle challenges.two-phase for ${t.name}`}
                                onCheckedChange={() =>
                                  handleToggleTwoPhaseGate(t.id, t.name, gateEnabled)
                                }
                              />
                            </TableCell>
                            <TableCell className="text-end font-mono text-xs tabular-nums">
                              {acctCount}
                            </TableCell>
                            <TableCell className="text-end">
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 px-2.5 text-xs"
                                onClick={() => navigate("tenant-detail", { id: t.id })}
                              >
                                Open Tenant
                              </Button>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="font-serif text-base font-semibold">
                    Cloned Tenant Templates ({clonedTemplates.length})
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Blueprints cloned from the global catalog into live prop-firm workspaces.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute start-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                    <Input
                      value={clonedSearch}
                      onChange={(e) => setClonedSearch(e.target.value)}
                      placeholder="Filter cloned templates…"
                      className="h-7 w-48 ps-8 text-xs"
                    />
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={isReadOnly}
                    className="h-7 text-xs"
                    onClick={() => openCloneDialog()}
                  >
                    <Copy className="me-1 h-3 w-3" /> Clone Template
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                {filteredCloned.length === 0 ? (
                  <p className="rounded-lg border border-dashed py-8 text-center text-xs text-muted-foreground">
                    No cloned templates yet. Click &ldquo;Clone Template&rdquo; to publish a blueprint into a tenant workspace.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {filteredCloned.map((item) => (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-md border px-3 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-semibold">{item.templateName}</span>
                            <DrawerCopyButton
                              value={item.id}
                              label={item.id}
                              toastTitle="Template ID copied"
                              variant="ghost"
                              className="h-5 px-1 font-mono text-[10px]"
                            />
                          </div>
                          <p className="tabular-nums text-muted-foreground">
                            Target: <span className="font-medium text-foreground">{item.targetTenantName}</span> · $
                            {item.accountSize.toLocaleString()} · Target {item.profitTargetPct}% · DD{" "}
                            {item.dailyDrawdownPct}%/{item.maxDrawdownPct}% ·{" "}
                            {item.clonedAt.slice(0, 16).replace("T", " ")} UTC
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2.5 text-xs"
                            onClick={() => navigate("tenant-detail", { id: item.targetTenantId })}
                          >
                            Open Tenant
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={isReadOnly}
                            className="h-7 px-2 text-xs text-destructive"
                            onClick={() => handleRetractClone(item.id, item.templateName)}
                          >
                            Retract
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* ── Tab 4: Audit & Change History ── */}
          <TabsContent value="audit" className="mt-0">
            <Card>
              <CardHeader className="space-y-3 pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <History className="h-4 w-4 text-primary" />
                    <div>
                      <h2 className="text-sm font-semibold">Challenge Catalog Audit Trail</h2>
                      <p className="text-[11px] text-muted-foreground">
                        Combines live <code>challenge_catalog.*</code> audit rows with historical phase rule changes.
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
                    value={auditSearch}
                    onChange={(e) => setAuditSearch(e.target.value)}
                    placeholder="Filter audit records…"
                    className="h-7 ps-8 text-xs"
                  />
                </div>
              </CardHeader>
              <CardContent>
                {combinedAudit.length === 0 ? (
                  <p className="rounded-lg border border-dashed py-8 text-center text-xs text-muted-foreground">
                    No challenge catalog audit events recorded yet.
                  </p>
                ) : (
                  <ul className="divide-y divide-border/60">
                    {combinedAudit.map((ev) => (
                      <li
                        key={ev.id}
                        className="flex flex-col justify-between gap-1.5 py-2.5 text-xs sm:flex-row sm:items-start"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono font-semibold text-foreground">{ev.action}</span>
                            <StatusBadge tone={ev.severity === "warning" ? "warning" : "info"}>
                              {ev.source}
                            </StatusBadge>
                          </div>
                          {ev.detail ? <p className="text-foreground/90">{ev.detail}</p> : null}
                          <p className="text-[11px] text-muted-foreground">
                            {ev.actor} · target <code>{ev.target}</code>
                          </p>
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

      {/* ══ SIBLING OVERLAY 1: Phase Detail & Inspector Drawer (size="xl") ══ */}
      <Sheet open={!!selected} onOpenChange={(open) => !open && closeConfig()}>
        <SheetContent size="xl">
          {selected ? (
            <>
              <SheetHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <SheetTitle>
                    {selected.challengeTypeName} — {selected.phaseName}
                  </SheetTitle>
                  <DrawerCopyButton
                    value={selected.id}
                    label={selected.id}
                    toastTitle="Phase ID copied"
                    variant="ghost"
                    className="h-6 px-1.5 font-mono text-[10px]"
                  />
                </div>
                <SheetDescription>
                  Phase #{selected.phaseOrder}
                  {selected.updatedAt
                    ? ` · updated ${selected.updatedAt} by ${selected.updatedBy ?? "unknown"}`
                    : ""}
                </SheetDescription>
              </SheetHeader>

              <SheetBody className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {[
                    ["Account size", `$${selected.accountSize.toLocaleString()}`],
                    ["Profit target", `${selected.profitTargetPct}%`],
                    ["Daily drawdown", `${selected.dailyDrawdownPct}%`],
                    ["Max drawdown", `${selected.maxDrawdownPct}%`],
                    ["Min trading days", selected.isFunded ? "n/a (funded)" : String(selected.minTradingDays)],
                    ["Max days", selected.maxDays > 0 ? `${selected.maxDays} days` : "No limit"],
                    ["Profit split", selected.profitSplit > 0 ? `${selected.profitSplit}%` : "—"],
                    ["Funded phase", selected.isFunded ? "Yes" : "No"],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-md border bg-muted/30 p-2.5">
                      <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                        {label}
                      </div>
                      <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                        {value}
                      </div>
                    </div>
                  ))}
                </div>

                <DrawerSection
                  title="Global Defaults Comparison"
                  action={
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 px-2 text-[10px]"
                      onClick={() => {
                        closeConfig();
                        navigate("global-defaults");
                      }}
                    >
                      Open Global Defaults
                    </Button>
                  }
                >
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div className="rounded-md border p-2.5">
                      <p className="text-muted-foreground">Daily DD (d6 = {liveDefaults.daily}%)</p>
                      <p className={cn("font-mono font-semibold", selected.dailyDrawdownPct === liveDefaults.daily ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400")}>
                        {selected.dailyDrawdownPct}% ({selected.dailyDrawdownPct === liveDefaults.daily ? "In Sync" : "Drifted"})
                      </p>
                    </div>
                    <div className="rounded-md border p-2.5">
                      <p className="text-muted-foreground">Max DD (d7 = {liveDefaults.max}%)</p>
                      <p className={cn("font-mono font-semibold", selected.maxDrawdownPct === liveDefaults.max ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400")}>
                        {selected.maxDrawdownPct}% ({selected.maxDrawdownPct === liveDefaults.max ? "In Sync" : "Drifted"})
                      </p>
                    </div>
                    <div className="rounded-md border p-2.5">
                      <p className="text-muted-foreground">Phase Targets (d22 / d23)</p>
                      <p className="font-mono font-medium">
                        {liveDefaults.p1Target}% / {liveDefaults.p2Target}%
                      </p>
                    </div>
                    <div className="rounded-md border p-2.5">
                      <p className="text-muted-foreground">Default Profit Split (d25)</p>
                      <p className="font-mono font-medium">{liveDefaults.profitSplit}%</p>
                    </div>
                  </div>
                </DrawerSection>

                <DrawerSection title="Change History">
                  {drawerHistory.length === 0 ? (
                    <p className="text-muted-foreground">No logged changes for this config yet.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {drawerHistory.slice(0, 5).map((c) => (
                        <li key={c.id} className="rounded-md border bg-muted/20 p-2">
                          <span className="font-medium">{c.field}</span>: {c.oldValue} → {c.newValue}
                          <div className="text-[11px] text-muted-foreground">
                            {c.actor} · {c.timestamp} · {c.reason}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </DrawerSection>

                <DrawerSection title="Live Usage">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline" className="font-mono text-[10px] tabular-nums">
                      {usageAccounts.length} account{usageAccounts.length === 1 ? "" : "s"}
                    </Badge>
                    {usageTenants.map((tid) => (
                      <button
                        key={tid}
                        type="button"
                        onClick={() => {
                          closeConfig();
                          navigate("tenant-detail", { id: tid });
                        }}
                        className="rounded border bg-muted/30 px-2 py-0.5 text-[10px] hover:border-primary/50 hover:text-primary"
                      >
                        {tenants.find((t) => t.id === tid)?.name ?? tid}
                      </button>
                    ))}
                  </div>
                </DrawerSection>
              </SheetBody>

              <SheetFooter className="flex-wrap sm:justify-between">
                <Button variant="outline" size="sm" onClick={closeConfig}>
                  Close
                </Button>
                <div className="flex flex-wrap items-center gap-2">
                  {selected.hasOverride ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isReadOnly}
                      onClick={() => handleRevertOverride(selected)}
                    >
                      <RotateCcw className="me-1.5 h-3.5 w-3.5" /> Revert Override
                    </Button>
                  ) : null}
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

      {/* ══ SIBLING OVERLAY 2: Create Custom Phase Template Drawer (size="md") ══ */}
      <Sheet open={createOpen} onOpenChange={setCreateOpen}>
        <SheetContent size="md">
          <SheetHeader>
            <SheetTitle>Create Phase Template</SheetTitle>
            <SheetDescription>
              Add a custom phase rule template under any declared challenge type.
            </SheetDescription>
          </SheetHeader>

          <SheetBody className="space-y-3 text-xs">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Challenge Type</Label>
                <Select value={newTypeId} onValueChange={setNewTypeId}>
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {baseCoverage.map(({ type }) => (
                      <SelectItem key={type.id} value={type.id}>
                        {type.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="cp-phase-order">Phase Order</Label>
                <Input
                  id="cp-phase-order"
                  type="number"
                  className="h-8 font-mono text-xs"
                  value={newPhaseOrder}
                  onChange={(e) => setNewPhaseOrder(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="cp-phase-name">Phase Name</Label>
              <Input
                id="cp-phase-name"
                className="h-8 text-xs"
                value={newPhaseName}
                onChange={(e) => setNewPhaseName(e.target.value)}
                placeholder="e.g. Swing Evaluation Phase 1"
              />
              {createErrors.phaseName ? (
                <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                  {createErrors.phaseName}
                </p>
              ) : null}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="cp-account-size">Account Size ($)</Label>
                <Input
                  id="cp-account-size"
                  type="number"
                  className="h-8 font-mono text-xs"
                  value={newAccountSize}
                  onChange={(e) => setNewAccountSize(e.target.value)}
                />
                {createErrors.accountSize ? (
                  <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                    {createErrors.accountSize}
                  </p>
                ) : null}
              </div>
              <div className="space-y-1">
                <Label htmlFor="cp-profit-split">Profit Split (%)</Label>
                <Input
                  id="cp-profit-split"
                  type="number"
                  className="h-8 font-mono text-xs"
                  value={newProfitSplit}
                  onChange={(e) => setNewProfitSplit(e.target.value)}
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="cp-daily-dd">Daily Drawdown (%)</Label>
                <Input
                  id="cp-daily-dd"
                  type="number"
                  className="h-8 font-mono text-xs"
                  value={newDailyDD}
                  onChange={(e) => setNewDailyDD(e.target.value)}
                />
                {createErrors.dailyDrawdownPct ? (
                  <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                    {createErrors.dailyDrawdownPct}
                  </p>
                ) : null}
              </div>
              <div className="space-y-1">
                <Label htmlFor="cp-max-dd">Max Drawdown (%)</Label>
                <Input
                  id="cp-max-dd"
                  type="number"
                  className="h-8 font-mono text-xs"
                  value={newMaxDD}
                  onChange={(e) => setNewMaxDD(e.target.value)}
                />
                {createErrors.maxDrawdownPct ? (
                  <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                    {createErrors.maxDrawdownPct}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label htmlFor="cp-target">Profit Target (%)</Label>
                <Input
                  id="cp-target"
                  type="number"
                  className="h-8 font-mono text-xs"
                  value={newProfitTarget}
                  onChange={(e) => setNewProfitTarget(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cp-min-days">Min Days</Label>
                <Input
                  id="cp-min-days"
                  type="number"
                  className="h-8 font-mono text-xs"
                  value={newMinDays}
                  onChange={(e) => setNewMinDays(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cp-max-days">Max Days</Label>
                <Input
                  id="cp-max-days"
                  type="number"
                  className="h-8 font-mono text-xs"
                  value={newMaxDays}
                  onChange={(e) => setNewMaxDays(e.target.value)}
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-md border bg-muted/20 p-2.5">
              <Label htmlFor="cp-is-funded">Funded phase (no evaluation target)</Label>
              <Switch
                id="cp-is-funded"
                checked={newIsFunded}
                onCheckedChange={setNewIsFunded}
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="cp-notes">Operator Notes</Label>
              <Textarea
                id="cp-notes"
                className="min-h-[56px] text-xs"
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
                placeholder="Optional rationale or target firm archetype…"
              />
            </div>
          </SheetBody>

          <SheetFooter>
            <Button variant="outline" size="sm" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" disabled={isReadOnly} onClick={handleCreateCustomPhase}>
              Save Phase Template
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {/* ══ SIBLING OVERLAY 3: Clone Template Dialog ══ */}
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

      {/* ══ SIBLING OVERLAY 4: Edit Phase Override Dialog ══ */}
      <Dialog open={editingPhase !== null} onOpenChange={(open) => !open && setEditingPhase(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Phase Override — {editingPhase?.phaseName}</DialogTitle>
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
              {editErrors.dailyDrawdownPct ? (
                <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                  {editErrors.dailyDrawdownPct}
                </p>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Max Drawdown (%)</Label>
              <Input
                type="number"
                className="font-mono tabular-nums"
                value={draftMaxDD}
                onChange={(e) => setDraftMaxDD(e.target.value)}
              />
              {editErrors.maxDrawdownPct ? (
                <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                  {editErrors.maxDrawdownPct}
                </p>
              ) : null}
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
            <div className="space-y-1.5">
              <Label className="text-xs">Max Days (0 = no limit)</Label>
              <Input
                type="number"
                className="font-mono tabular-nums"
                value={draftMaxDays}
                onChange={(e) => setDraftMaxDays(e.target.value)}
              />
              {editErrors.maxDays ? (
                <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                  {editErrors.maxDays}
                </p>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Profit Split (%)</Label>
              <Input
                type="number"
                className="font-mono tabular-nums"
                value={draftProfitSplit}
                onChange={(e) => setDraftProfitSplit(e.target.value)}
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

      {/* ══ SIBLING OVERLAY 5: SensitiveActionDialog ══ */}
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
                maxDays: pendingOverride.phase.maxDays,
                profitSplit: pendingOverride.phase.profitSplit,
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
