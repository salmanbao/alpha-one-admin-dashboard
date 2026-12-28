"use client";

/**
 * Feature Flags — Control-plane registry, staged rollouts, kill switches,
 * per-tenant override matrix, live evaluation simulator, and audit history.
 *
 * Every mutation flows through `lib/platform/feature-flags-store`, which
 * persists to `localStorage`, mirrors state into `@pfaas/platform-core`,
 * records a Platform Audit Log row, and emits a `@pfaas/lifecycle` event.
 */

import { useMemo, useState } from "react";
import { Page, PageContent } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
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
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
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
import { StatusBadge } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import {
  DrawerCopyButton,
  DrawerReadOnlyNotice,
  DrawerSection,
} from "@/components/platform/drawer-parts";
import {
  Activity,
  AlertTriangle,
  Archive,
  ArchiveRestore,
  Blocks,
  Download,
  Eye,
  Flag,
  FlaskConical,
  History,
  LayoutGrid,
  List,
  Lock,
  Pencil,
  Plus,
  Rocket,
  Search,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  ToggleLeft,
  ToggleRight,
  Undo2,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import { usePlatform } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import { moduleRegistry } from "@/lib/platform/module-registry";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import { useLifecycleLog } from "@pfaas/lifecycle";
import { useConsoleStore } from "@/lib/platform/console-store";
import {
  FLAG_CATEGORY_META,
  FLAG_ENVIRONMENTS,
  ROLLOUT_STAGES,
  advanceRollout,
  blastRadiusFor,
  createFeatureFlag,
  evaluateFlagForTenant,
  rollbackRollout,
  setFlagArchived,
  setFlagEnabled,
  setRolloutCriterion,
  setTenantFlagOverride,
  updateFeatureFlagMetadata,
  useFeatureFlags,
  type FeatureFlag,
  type FeatureFlagCategory,
  type FlagEnvironment,
  type FlagEvaluationSource,
  type RolloutStage,
  type TargetEnvironment,
} from "@/lib/platform/feature-flags-store";

type DialogMode = "flip" | "stage" | "rollback" | "criterion";
type FlagsTab = "registry" | "matrix" | "simulator" | "history";
type StatusFilter = "all" | "enabled" | "disabled" | "kill-switch" | "staged" | "archived";
type ScopeFilter = "all" | FeatureFlag["scope"];
type EnvFilter = "all" | FlagEnvironment;
type CategoryFilter = "all" | FeatureFlagCategory;
type SortKey = "name" | "updated" | "blast" | "rollout";
type ViewMode = "grid" | "table";
type HistoryActionFilter = "all" | "toggled" | "rollout" | "override" | "lifecycle";

interface ConfirmState {
  flagId: string;
  mode: DialogMode;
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

const SCOPE_TONE = (s: string) =>
  s === "global" ? "info" : s === "tenant-override" ? "warning" : "muted";

const EVAL_SOURCE_META: Record<
  FlagEvaluationSource,
  { label: string; tone: "success" | "danger" | "warning" | "info" | "muted" }
> = {
  emergency_control: { label: "Emergency Halt", tone: "danger" },
  archived: { label: "Archived", tone: "muted" },
  disabled: { label: "Disabled", tone: "muted" },
  environment_mismatch: { label: "Env Mismatch", tone: "warning" },
  tenant_override: { label: "Tenant Override", tone: "info" },
  rollout_included: { label: "Rollout Included", tone: "success" },
  rollout_excluded: { label: "Rollout Excluded", tone: "warning" },
  global_enabled: { label: "Global Enabled", tone: "success" },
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

function nextStage(f: { rollout?: { stage: RolloutStage } }): RolloutStage {
  if (!f.rollout) return 100;
  return ROLLOUT_STAGES.find((p) => p > f.rollout!.stage) ?? 100;
}

function historyLine(e: { name: string; payload?: Record<string, unknown> }): string {
  const p = e.payload ?? {};
  if (e.name === "feature-flag.rollout-stage") {
    return `Rollout ${String(p.from ?? 0)}% to ${String(p.to ?? 0)}% · affects ${String(p.affectedTenants ?? 0)} tenant(s)`;
  }
  if (e.name === "feature-flag.rollout-rollback") {
    return `Rolled back ${String(p.from ?? 0)}% to ${String(p.to ?? 0)}%${p.reason ? ` · ${String(p.reason)}` : ""}`;
  }
  if (p.change === "created") {
    return `Created custom flag "${String(p.flagId ?? "")}" (${String(p.scope ?? "global")})`;
  }
  if (p.change === "archived") {
    return `Archived & disabled "${String(p.name ?? p.flagId ?? "")}"`;
  }
  if (p.change === "restored") {
    return `Restored "${String(p.name ?? p.flagId ?? "")}"`;
  }
  if (p.change === "tenant-override") {
    return `${p.enabled ? "Granted" : "Revoked"} "${String(p.flagId ?? "")}" for ${String(p.tenantName ?? p.tenantId ?? "")}`;
  }
  if (p.change === "criterion") {
    return `Rollback criterion updated to "${String(p.criterion ?? "")}"`;
  }
  return `${p.enabled ? "Enabled" : "Disabled"}${p.stage != null && p.enabled ? ` · rollout ${String(p.stage)}%` : ""} · affects ${String(p.affectedTenants ?? 0)} tenant(s), ${String(p.affectedAccounts ?? 0)} account(s)`;
}

export function FeatureFlagsPage() {
  const flags = useFeatureFlags();
  const events = useLifecycleLog();
  const allTenants = useTenants();
  const liveTenants = useMemo(
    () => allTenants.filter((t) => t.id !== "platform" && t.status !== "terminated"),
    [allTenants],
  );
  const allModules = moduleRegistry.getAll();
  const moduleNameMap = useMemo(
    () => new Map(allModules.map((m) => [m.manifest.id, m.manifest.name])),
    [allModules],
  );

  const { user, navigate, isImpersonating } = usePlatform();
  const actor = user?.name ?? "Platform operator";
  const isReadOnly =
    isImpersonating || getRoleWorkspaceProfile(user).accessLevel === "Read-only review";
  const consoleStore = useConsoleStore();
  const killSwitchControl = consoleStore.controls.flag_kill_switches;

  // Navigation & filter state
  const [activeTab, setActiveTab] = useState<FlagsTab>("registry");
  const [searchQuery, setSearchQuery] = useState("");
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>("all");
  const [envFilter, setEnvFilter] = useState<EnvFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  const [sortBy, setSortBy] = useState<SortKey>("name");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");

  // Matrix state
  const [matrixQuery, setMatrixQuery] = useState("");

  // Simulator state
  const [simTenantId, setSimTenantId] = useState<string>(liveTenants[0]?.id ?? "");
  const [simEnv, setSimEnv] = useState<TargetEnvironment>("production");
  const [simQuery, setSimQuery] = useState("");

  // History state
  const [historyQuery, setHistoryQuery] = useState("");
  const [historyActionFilter, setHistoryActionFilter] = useState<HistoryActionFilter>("all");

  // Dialog & SensitiveActionDialog state
  const [pendingAction, setPendingAction] = useState<PendingSensitiveState | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [stageDraft, setStageDraft] = useState<RolloutStage>(100);
  const [criterionDraft, setCriterionDraft] = useState("");
  const [reasonDraft, setReasonDraft] = useState("");
  const [tenantDraft, setTenantDraft] = useState<string[]>([]);

  // Inspector Drawer state
  const [inspectFlagId, setInspectFlagId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editOwner, setEditOwner] = useState("");
  const [editCategory, setEditCategory] = useState<FeatureFlagCategory>("platform-infra");
  const [editEnv, setEditEnv] = useState<FlagEnvironment>("all");
  const [editModuleId, setEditModuleId] = useState<string>("none");

  // Create Drawer state
  const [createOpen, setCreateOpen] = useState(false);
  const [createId, setCreateId] = useState("");
  const [createName, setCreateName] = useState("");
  const [createDesc, setCreateDesc] = useState("");
  const [createScope, setCreateScope] = useState<FeatureFlag["scope"]>("global");
  const [createCategory, setCreateCategory] = useState<FeatureFlagCategory>("platform-infra");
  const [createModuleId, setCreateModuleId] = useState<string>("none");
  const [createEnv, setCreateEnv] = useState<FlagEnvironment>("all");
  const [createOwner, setCreateOwner] = useState("");
  const [createKillSwitch, setCreateKillSwitch] = useState(false);
  const [createEnabled, setCreateEnabled] = useState(false);
  const [createStage, setCreateStage] = useState<RolloutStage>(25);
  const [createCriterion, setCreateCriterion] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);

  // Derived metrics
  const activeFlags = useMemo(() => flags.filter((f) => !f.archived), [flags]);
  const archivedCount = flags.length - activeFlags.length;
  const enabledCount = activeFlags.filter((f) => f.enabled).length;
  const partialRolloutCount = activeFlags.filter(
    (f) => f.enabled && f.rollout && f.rollout.stage < 100,
  ).length;
  const totalKillSwitches = activeFlags.filter((f) => f.isKillSwitch).length;
  const activeKillSwitches = activeFlags.filter((f) => f.isKillSwitch && f.enabled).length;
  const globalCount = activeFlags.filter((f) => f.scope === "global").length;
  const tenantOverrideFlags = useMemo(
    () => activeFlags.filter((f) => f.scope === "tenant-override"),
    [activeFlags],
  );
  const envCount = activeFlags.filter((f) => f.scope === "environment").length;

  const totalTenantGrants = useMemo(() => {
    let total = 0;
    for (const f of tenantOverrideFlags) {
      total += liveTenants.filter((t) => t.enabledFeatures.includes(f.id)).length;
    }
    return total;
  }, [tenantOverrideFlags, liveTenants]);

  const enrichedFlags = useMemo(
    () =>
      flags.map((f) => ({
        flag: f,
        radius: blastRadiusFor(f),
      })),
    [flags, liveTenants],
  );

  const filteredFlags = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = enrichedFlags.filter(({ flag: f }) => {
      if (statusFilter === "archived") {
        if (!f.archived) return false;
      } else {
        if (f.archived) return false;
        if (statusFilter === "enabled" && !f.enabled) return false;
        if (statusFilter === "disabled" && f.enabled) return false;
        if (statusFilter === "kill-switch" && !f.isKillSwitch) return false;
        if (statusFilter === "staged" && !(f.rollout && f.rollout.stage < 100)) return false;
      }
      if (scopeFilter !== "all" && f.scope !== scopeFilter) return false;
      if (envFilter !== "all" && (f.environment ?? "all") !== envFilter) return false;
      if (categoryFilter !== "all" && f.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        f.name.toLowerCase().includes(q) ||
        f.id.toLowerCase().includes(q) ||
        f.description.toLowerCase().includes(q) ||
        (f.owner ?? "").toLowerCase().includes(q) ||
        (f.moduleId ?? "").toLowerCase().includes(q) ||
        (f.tags ?? []).some((t) => t.toLowerCase().includes(q))
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === "updated") {
        return new Date(b.flag.updatedAt).getTime() - new Date(a.flag.updatedAt).getTime();
      }
      if (sortBy === "blast") {
        return b.radius.accounts - a.radius.accounts || a.flag.name.localeCompare(b.flag.name);
      }
      if (sortBy === "rollout") {
        const ra = a.flag.rollout?.stage ?? (a.flag.enabled ? 100 : 0);
        const rb = b.flag.rollout?.stage ?? (b.flag.enabled ? 100 : 0);
        return ra - rb || a.flag.name.localeCompare(b.flag.name);
      }
      return a.flag.name.localeCompare(b.flag.name);
    });
  }, [enrichedFlags, searchQuery, scopeFilter, envFilter, statusFilter, categoryFilter, sortBy]);

  const filteredMatrixFlags = useMemo(() => {
    const q = matrixQuery.trim().toLowerCase();
    return tenantOverrideFlags.filter((f) => {
      if (!q) return true;
      return (
        f.name.toLowerCase().includes(q) ||
        f.id.toLowerCase().includes(q) ||
        (f.moduleId ?? "").toLowerCase().includes(q)
      );
    });
  }, [tenantOverrideFlags, matrixQuery]);

  const simTenant = liveTenants.find((t) => t.id === simTenantId) ?? liveTenants[0] ?? null;

  const simulatorRows = useMemo(() => {
    if (!simTenant) return [];
    const q = simQuery.trim().toLowerCase();
    return activeFlags
      .filter((f) => {
        if (!q) return true;
        return (
          f.name.toLowerCase().includes(q) ||
          f.id.toLowerCase().includes(q) ||
          (f.moduleId ?? "").toLowerCase().includes(q)
        );
      })
      .map((f) => ({
        flag: f,
        result: evaluateFlagForTenant(f, simTenant, simEnv, killSwitchControl),
      }));
  }, [activeFlags, simTenant, simEnv, simQuery, killSwitchControl]);

  const combinedHistory = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    const lifecycleEntries = events
      .filter((e) => e.entity.kind === "flag")
      .map((e) => {
        const change = typeof e.payload?.change === "string" ? e.payload.change : null;
        const displayAction = change ? `feature-flag.${change}` : e.name;
        return {
          id: `lc-${e.id}`,
          at: e.at,
          actor: e.actor,
          action: displayAction,
          target: e.entity.id,
          detail: historyLine(e),
          source: "lifecycle" as const,
          severity:
            displayAction.includes("rollback") || displayAction.includes("archived")
              ? "warning"
              : "info",
        };
      });

    const auditEntries = consoleStore.audit
      .filter((a) => a.action.startsWith("feature-flag."))
      .map((a) => ({
        id: `aud-${a.id}`,
        at: a.at,
        actor: a.actor,
        action: a.action,
        target: a.target ?? "feature-flag",
        detail: a.detail ?? "",
        source: "audit" as const,
        severity: a.severity,
      }));

    return [...lifecycleEntries, ...auditEntries]
      .filter((row) => {
        if (historyActionFilter === "toggled" && !row.action.includes("toggle") && !row.action.includes("enabled") && !row.action.includes("disabled")) return false;
        if (historyActionFilter === "rollout" && !row.action.includes("rollout") && !row.action.includes("criterion")) return false;
        if (historyActionFilter === "override" && !row.action.includes("tenant")) return false;
        if (historyActionFilter === "lifecycle" && !row.action.includes("created") && !row.action.includes("archived") && !row.action.includes("restored") && !row.action.includes("metadata")) return false;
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
  }, [events, consoleStore.audit, historyQuery, historyActionFilter]);

  const flag = confirm ? flags.find((f) => f.id === confirm.flagId) ?? null : null;
  const radius = flag
    ? blastRadiusFor(
        flag,
        confirm?.mode === "flip" && flag.scope === "tenant-override" ? tenantDraft : undefined,
      )
    : null;

  const inspectedFlag = inspectFlagId
    ? flags.find((f) => f.id === inspectFlagId) ?? null
    : null;
  const inspectedRadius = inspectedFlag ? blastRadiusFor(inspectedFlag) : null;

  const openInspector = (f: FeatureFlag) => {
    setInspectFlagId(f.id);
    setEditName(f.name);
    setEditDesc(f.description);
    setEditOwner(f.owner ?? "");
    setEditCategory(f.category ?? "platform-infra");
    setEditEnv(f.environment ?? "all");
    setEditModuleId(f.moduleId ?? "none");
  };

  const handleSaveMetadata = () => {
    if (!inspectedFlag || isReadOnly) return;
    updateFeatureFlagMetadata(
      inspectedFlag.id,
      {
        name: editName,
        description: editDesc,
        owner: editOwner,
        category: editCategory,
        environment: editEnv,
        moduleId: editModuleId,
      },
      actor,
    );
    toast({
      title: "Metadata updated",
      description: `Saved metadata for ${editName || inspectedFlag.name}.`,
    });
  };

  const handleArchiveToggle = (f: FeatureFlag) => {
    if (isReadOnly) return;
    const nextArchived = !f.archived;
    setFlagArchived(f.id, nextArchived, actor, nextArchived ? "Archived from inspector drawer" : "Restored from inspector drawer");
    toast({
      title: nextArchived ? "Flag archived" : "Flag restored",
      description: nextArchived
        ? `${f.name} was archived and disabled.`
        : `${f.name} is back in the active registry.`,
      variant: nextArchived ? "destructive" : "default",
    });
  };

  const resetCreateForm = () => {
    setCreateId("");
    setCreateName("");
    setCreateDesc("");
    setCreateScope("global");
    setCreateCategory("platform-infra");
    setCreateModuleId("none");
    setCreateEnv("all");
    setCreateOwner(actor);
    setCreateKillSwitch(false);
    setCreateEnabled(false);
    setCreateStage(25);
    setCreateCriterion("");
    setCreateError(null);
  };

  const handleCreateFlag = () => {
    if (isReadOnly) return;
    const result = createFeatureFlag(
      {
        id: createId,
        name: createName,
        description: createDesc,
        scope: createScope,
        category: createCategory,
        moduleId: createModuleId,
        environment: createEnv,
        owner: createOwner || actor,
        isKillSwitch: createKillSwitch,
        enabled: createEnabled,
        stage: createScope === "global" ? createStage : undefined,
        criterion: createScope === "global" ? createCriterion : undefined,
      },
      actor,
    );
    if (!result.ok) {
      setCreateError(result.error);
      return;
    }
    toast({
      title: "Feature flag created",
      description: `Created "${result.flag.id}" and recorded audit entry.`,
    });
    setCreateOpen(false);
    resetCreateForm();
  };

  const openConfirm = (f: FeatureFlag, mode: DialogMode, stage?: RolloutStage) => {
    if (isReadOnly) return;
    setStageDraft(stage ?? nextStage(f));
    setCriterionDraft(f.rollout?.criterion ?? "");
    setReasonDraft("");
    if (f.scope === "tenant-override") {
      setTenantDraft(
        blastRadiusFor(f).tenants.map((t) => t.id),
      );
    }
    setConfirm({ flagId: f.id, mode, stage });
  };

  const closeConfirm = () => setConfirm(null);

  const openKillSwitchGate = (f: FeatureFlag) => {
    if (isReadOnly) return;
    const r = blastRadiusFor(f);
    const nextEnabled = !f.enabled;
    setPendingAction({
      actionKey: "feature_flag.toggle",
      title: `Kill switch: ${nextEnabled ? "Enable" : "Disable"} ${f.name}`,
      consequence:
        "Kill switches impact live tenants and active trading accounts. Submits a two-operator approval request after 2FA verification.",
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

    closeConfirm();

    if (confirm.mode === "flip") {
      const nextEnabled = !flag.enabled;
      const targetStage: RolloutStage = flag.scope === "global" ? stageDraft : 100;
      const isGlobalDestructive = flag.scope === "global" && (!nextEnabled || targetStage === 100);
      setPendingAction({
        actionKey: "feature_flag.toggle",
        title: `${nextEnabled ? "Enable" : "Disable"} ${flag.name}`,
        consequence: isGlobalDestructive
          ? `Global flag change affecting ${r.tenants.length} live tenant(s). Persists and records an audit event after 2FA.`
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

  const handleToggleMatrixCell = (f: FeatureFlag, tenantId: string, tenantName: string, currentlyGranted: boolean) => {
    if (isReadOnly) return;
    setTenantFlagOverride(
      f.id,
      tenantId,
      !currentlyGranted,
      actor,
      "Updated via Tenant Override Matrix",
    );
    toast({
      title: !currentlyGranted ? "Override granted" : "Override revoked",
      description: `${f.name} ${!currentlyGranted ? "enabled" : "disabled"} for ${tenantName}.`,
    });
  };

  const handleExportCsv = () => {
    exportToCsv(
      flags,
      [
        { key: "id", header: "Flag ID", value: (f) => f.id },
        { key: "name", header: "Name", value: (f) => f.name },
        { key: "category", header: "Category", value: (f) => f.category ?? "platform-infra" },
        { key: "moduleId", header: "Module", value: (f) => f.moduleId ?? "" },
        { key: "scope", header: "Scope", value: (f) => f.scope },
        { key: "environment", header: "Environment", value: (f) => f.environment ?? "all" },
        { key: "enabled", header: "Enabled", value: (f) => (f.enabled ? "true" : "false") },
        { key: "archived", header: "Archived", value: (f) => (f.archived ? "true" : "false") },
        { key: "killSwitch", header: "Kill Switch", value: (f) => (f.isKillSwitch ? "yes" : "no") },
        { key: "stage", header: "Rollout %", value: (f) => f.rollout?.stage ?? (f.enabled ? 100 : 0) },
        { key: "owner", header: "Owner", value: (f) => f.owner ?? "" },
        { key: "tenants", header: "Affected Tenants", value: (f) => blastRadiusFor(f).tenants.length },
        { key: "accounts", header: "Affected Accounts", value: (f) => blastRadiusFor(f).accounts },
        { key: "updatedBy", header: "Updated By", value: (f) => f.updatedBy },
        { key: "updatedAt", header: "Updated At", value: (f) => f.updatedAt },
      ],
      `feature-flags-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const handleExportJson = () => {
    downloadJsonFile(`feature-flags-${new Date().toISOString().slice(0, 10)}.json`, {
      exportedAt: new Date().toISOString(),
      emergencyControlState: killSwitchControl,
      totalFlags: flags.length,
      flags,
    });
    toast({
      title: "JSON exported",
      description: `Downloaded ${flags.length} feature flag records.`,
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
              <Badge variant="outline" className="font-mono text-[10px] tabular-nums">
                {activeFlags.length} active flags
              </Badge>
              {archivedCount > 0 ? (
                <Badge variant="outline" className="font-mono text-[10px] tabular-nums">
                  {archivedCount} archived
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
                Feature Flags
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Control-plane toggles, real tenant feature gates, staged rollouts, kill switches, per-tenant overrides, and a live evaluation simulator.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              size="sm"
              disabled={isReadOnly}
              onClick={() => {
                resetCreateForm();
                setCreateOpen(true);
              }}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" /> Create Flag
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("emergency-controls")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <ShieldAlert className="h-3.5 w-3.5" /> Emergency Controls
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("approval-center")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <ShieldCheck className="h-3.5 w-3.5" /> Approval Center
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
          <DrawerReadOnlyNotice message="Read-only mode active — creating, toggling, editing, archiving, or overriding feature flags is disabled." />
        ) : null}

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

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Feature flag metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Registered Flags</span>
              <Flag className="h-4 w-4 shrink-0 text-primary" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {activeFlags.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
              {globalCount} global · {tenantOverrideFlags.length} tenant · {envCount} env
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Serving Traffic</span>
              <ToggleRight className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {enabledCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
              {partialRolloutCount} staged rollout{partialRolloutCount === 1 ? "" : "s"} in progress
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setActiveTab("registry");
              setStatusFilter((prev) => (prev === "kill-switch" ? "all" : "kill-switch"));
            }}
            className={cn(
              "flex flex-col justify-between rounded-xl border bg-card p-4 text-start transition-colors hover:border-primary/40",
              activeKillSwitches > 0 ? "border-rose-500/40" : "border-border/80",
              statusFilter === "kill-switch" && activeTab === "registry" && "ring-1 ring-primary/40",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Kill Switches</span>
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
              {activeKillSwitches} <span className="text-sm font-normal text-muted-foreground">/ {totalKillSwitches}</span>
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {activeKillSwitches > 0 ? "Active emergency halt(s)" : "Click to filter kill switches"}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("matrix")}
            className={cn(
              "flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40",
              activeTab === "matrix" && "ring-1 ring-primary/40",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Tenant Overrides &amp; Archived</span>
              <Users className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {totalTenantGrants} <span className="text-sm font-normal text-muted-foreground">/ {archivedCount} arch</span>
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
              Across {liveTenants.length} live firm{liveTenants.length === 1 ? "" : "s"}
            </p>
          </button>
        </section>

        {/* ══ ZONE 3: 4-Tab Workspace ══ */}
        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as FlagsTab)} className="space-y-4">
          <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 p-1">
            <TabsTrigger value="registry" className="gap-1.5 text-xs">
              <Flag className="h-3.5 w-3.5" />
              Flag Registry ({activeFlags.length})
            </TabsTrigger>
            <TabsTrigger value="matrix" className="gap-1.5 text-xs">
              <Users className="h-3.5 w-3.5" />
              Tenant Override Matrix ({tenantOverrideFlags.length})
            </TabsTrigger>
            <TabsTrigger value="simulator" className="gap-1.5 text-xs">
              <FlaskConical className="h-3.5 w-3.5" />
              Flag Simulator
            </TabsTrigger>
            <TabsTrigger value="history" className="gap-1.5 text-xs">
              <History className="h-3.5 w-3.5" />
              Change History &amp; Audit ({combinedHistory.length})
            </TabsTrigger>
          </TabsList>

          {/* ── Tab 1: Flag Registry ── */}
          <TabsContent value="registry" className="mt-0 space-y-4">
            <div className="space-y-3 rounded-xl border border-border/80 bg-card p-3.5">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="relative max-w-md flex-1">
                  <Search className="pointer-events-none absolute start-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search flag keys, names, modules, owners, tags…"
                    className="h-8 ps-8 text-xs"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Select value={scopeFilter} onValueChange={(v) => setScopeFilter(v as ScopeFilter)}>
                    <SelectTrigger className="h-8 w-40 text-xs" aria-label="Filter by scope">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Scopes</SelectItem>
                      <SelectItem value="global">Global</SelectItem>
                      <SelectItem value="tenant-override">Tenant Override</SelectItem>
                      <SelectItem value="environment">Environment</SelectItem>
                    </SelectContent>
                  </Select>

                  <Select value={envFilter} onValueChange={(v) => setEnvFilter(v as EnvFilter)}>
                    <SelectTrigger className="h-8 w-36 text-xs" aria-label="Filter by environment">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Envs</SelectItem>
                      <SelectItem value="production">Production</SelectItem>
                      <SelectItem value="staging">Staging</SelectItem>
                      <SelectItem value="canary">Canary</SelectItem>
                    </SelectContent>
                  </Select>

                  <Select value={sortBy} onValueChange={(v) => setSortBy(v as SortKey)}>
                    <SelectTrigger className="h-8 w-40 text-xs" aria-label="Sort flags">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="name">Sort: Name (A–Z)</SelectItem>
                      <SelectItem value="updated">Sort: Recently Updated</SelectItem>
                      <SelectItem value="blast">Sort: Blast Radius</SelectItem>
                      <SelectItem value="rollout">Sort: Rollout %</SelectItem>
                    </SelectContent>
                  </Select>

                  <div className="inline-flex rounded-md border bg-muted/40 p-0.5">
                    <button
                      type="button"
                      onClick={() => setViewMode("grid")}
                      aria-pressed={viewMode === "grid"}
                      className={cn(
                        "inline-flex h-7 items-center gap-1 rounded px-2.5 text-xs font-medium transition-colors",
                        viewMode === "grid"
                          ? "bg-card text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <LayoutGrid className="h-3.5 w-3.5" /> Grid
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode("table")}
                      aria-pressed={viewMode === "table"}
                      className={cn(
                        "inline-flex h-7 items-center gap-1 rounded px-2.5 text-xs font-medium transition-colors",
                        viewMode === "table"
                          ? "bg-card text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <List className="h-3.5 w-3.5" /> Table
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-2.5">
                {(
                  [
                    { id: "all", label: `All (${activeFlags.length})` },
                    { id: "enabled", label: `Enabled (${enabledCount})` },
                    { id: "disabled", label: `Disabled (${activeFlags.length - enabledCount})` },
                    { id: "kill-switch", label: `Kill Switches (${totalKillSwitches})` },
                    { id: "staged", label: `Staged (${partialRolloutCount})` },
                    { id: "archived", label: `Archived (${archivedCount})` },
                  ] as Array<{ id: StatusFilter; label: string }>
                ).map((pill) => (
                  <Button
                    key={pill.id}
                    size="sm"
                    variant={statusFilter === pill.id ? "default" : "outline"}
                    className="h-7 px-2.5 text-xs"
                    onClick={() => setStatusFilter(pill.id)}
                  >
                    {pill.label}
                  </Button>
                ))}

                <Separator orientation="vertical" className="mx-1 hidden h-5 sm:block" />

                <Button
                  size="sm"
                  variant={categoryFilter === "all" ? "secondary" : "ghost"}
                  className="h-7 px-2.5 text-xs"
                  onClick={() => setCategoryFilter("all")}
                >
                  All categories
                </Button>
                {(Object.entries(FLAG_CATEGORY_META) as Array<[FeatureFlagCategory, { shortLabel: string }]>).map(
                  ([key, meta]) => (
                    <Button
                      key={key}
                      size="sm"
                      variant={categoryFilter === key ? "secondary" : "ghost"}
                      className="h-7 px-2.5 text-xs"
                      onClick={() => setCategoryFilter(key)}
                    >
                      {meta.shortLabel}
                    </Button>
                  ),
                )}
              </div>
            </div>

            {filteredFlags.length === 0 ? (
              <Card>
                <CardContent className="py-12 text-center text-sm text-muted-foreground">
                  No feature flags match the active filters.
                  <div className="mt-3">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setSearchQuery("");
                        setScopeFilter("all");
                        setEnvFilter("all");
                        setStatusFilter("all");
                        setCategoryFilter("all");
                      }}
                    >
                      Clear filters
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ) : viewMode === "grid" ? (
              <div className="grid gap-3.5 md:grid-cols-2">
                {filteredFlags.map(({ flag: f, radius: r }) => {
                  const modName = f.moduleId ? moduleNameMap.get(f.moduleId) ?? f.moduleId : null;
                  const catMeta = f.category ? FLAG_CATEGORY_META[f.category] : null;
                  return (
                    <Card
                      key={f.id}
                      className={cn(
                        "flex flex-col",
                        f.isKillSwitch && f.enabled && "border-rose-500/45 ring-1 ring-rose-500/20",
                        f.archived && "opacity-75",
                      )}
                    >
                      <CardContent className="flex flex-1 flex-col p-4">
                        <div className="flex items-start gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {f.enabled ? (
                                <ToggleRight className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                              ) : (
                                <ToggleLeft className="h-4 w-4 shrink-0 text-muted-foreground" />
                              )}
                              <span className="text-sm font-semibold text-foreground">{f.name}</span>
                              {f.isKillSwitch ? (
                                <Badge variant="outline" className="border-rose-500/35 text-[9px] text-rose-700 dark:text-rose-400">
                                  KILL SWITCH
                                </Badge>
                              ) : null}
                              {f.archived ? (
                                <Badge variant="outline" className="text-[9px]">ARCHIVED</Badge>
                              ) : null}
                              {f.isCustom ? (
                                <Badge variant="secondary" className="text-[9px]">CUSTOM</Badge>
                              ) : null}
                            </div>

                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              <DrawerCopyButton
                                value={f.id}
                                label={f.id}
                                toastTitle="Flag key copied"
                                variant="ghost"
                                className="h-5 px-1 font-mono text-[10px] text-muted-foreground"
                              />
                              <StatusBadge tone={SCOPE_TONE(f.scope)}>{f.scope}</StatusBadge>
                              {f.environment && f.environment !== "all" ? (
                                <Badge variant="outline" className="h-4 px-1.5 text-[9px] capitalize">
                                  {f.environment}
                                </Badge>
                              ) : null}
                              {catMeta ? (
                                <Badge variant="outline" className="h-4 px-1.5 text-[9px]">
                                  {catMeta.shortLabel}
                                </Badge>
                              ) : null}
                            </div>
                          </div>

                          <Switch
                            checked={f.enabled}
                            disabled={isReadOnly || Boolean(f.archived)}
                            onCheckedChange={() =>
                              f.isKillSwitch ? openKillSwitchGate(f) : openConfirm(f, "flip")
                            }
                            aria-label={`Toggle ${f.name}`}
                          />
                        </div>

                        <p className="mt-2 flex-1 text-xs leading-relaxed text-muted-foreground">
                          {f.description}
                        </p>

                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <span className="font-medium tabular-nums text-foreground/80">
                            Affects {r.tenants.length} tenant{r.tenants.length === 1 ? "" : "s"} ·{" "}
                            {r.accounts.toLocaleString()} account{r.accounts === 1 ? "" : "s"}
                          </span>
                          {modName && f.moduleId ? (
                            <button
                              type="button"
                              onClick={() => navigate("module-detail", { module: f.moduleId! })}
                              className="inline-flex items-center gap-1 font-mono text-[10px] text-muted-foreground hover:text-primary"
                            >
                              <Blocks className="h-3 w-3" /> {modName}
                            </button>
                          ) : null}
                        </div>

                        {f.rollout ? (
                          <div className="mt-2.5 space-y-1.5 rounded-md border border-border/60 bg-muted/40 p-2.5 text-[11px]">
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1 font-medium text-foreground">
                                <Rocket className="h-3 w-3 text-primary" />
                                Rollout {f.rollout.stage}%
                              </span>
                              <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                                {f.rollout.history.length} stage event{f.rollout.history.length === 1 ? "" : "s"}
                              </span>
                            </div>
                            <Progress value={f.rollout.stage} className="h-1.5" />
                            <p className="text-muted-foreground">
                              Auto-rollback: <span className="text-foreground/85">{f.rollout.criterion}</span>
                            </p>
                          </div>
                        ) : null}

                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5 text-[10px] text-muted-foreground">
                          <span>
                            {f.owner ? `${f.owner} · ` : ""}Updated by {f.updatedBy} ·{" "}
                            {new Date(f.updatedAt).toLocaleDateString()}
                          </span>
                        </div>

                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-6 px-2 text-[10px]"
                            onClick={() => openInspector(f)}
                          >
                            <Eye className="me-1 h-3 w-3" /> Inspect
                          </Button>
                          {f.scope === "tenant-override" && !f.archived ? (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-6 px-2 text-[10px]"
                              onClick={() => setActiveTab("matrix")}
                            >
                              <Users className="me-1 h-3 w-3" /> Manage Tenants
                            </Button>
                          ) : null}
                          {f.rollout && f.enabled && !f.archived ? (
                            <>
                              {ROLLOUT_STAGES.filter((p) => p > f.rollout!.stage).map((p) => (
                                <Button
                                  key={p}
                                  size="sm"
                                  variant="outline"
                                  disabled={isReadOnly}
                                  className="h-6 px-2 text-[10px]"
                                  onClick={() => openConfirm(f, "stage", p)}
                                >
                                  Advance {p}%
                                </Button>
                              ))}
                              {f.rollout.stage > 0 ? (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={isReadOnly}
                                  className="h-6 px-2 text-[10px] text-destructive"
                                  onClick={() => openConfirm(f, "rollback")}
                                >
                                  <Undo2 className="me-1 h-3 w-3" /> Roll back
                                </Button>
                              ) : null}
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={isReadOnly}
                                className="h-6 px-2 text-[10px]"
                                onClick={() => openConfirm(f, "criterion")}
                              >
                                <Pencil className="me-1 h-3 w-3" /> Criterion
                              </Button>
                            </>
                          ) : null}
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            ) : (
              <Card>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Flag</TableHead>
                          <TableHead>Scope / Env</TableHead>
                          <TableHead>Category / Module</TableHead>
                          <TableHead className="text-end">Rollout</TableHead>
                          <TableHead className="text-end">Blast Radius</TableHead>
                          <TableHead className="text-end">Enabled</TableHead>
                          <TableHead className="text-end">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredFlags.map(({ flag: f, radius: r }) => (
                          <TableRow key={f.id}>
                            <TableCell>
                              <p className="text-xs font-semibold text-foreground">{f.name}</p>
                              <p className="font-mono text-[10px] text-muted-foreground">{f.id}</p>
                            </TableCell>
                            <TableCell>
                              <div className="flex flex-wrap gap-1">
                                <StatusBadge tone={SCOPE_TONE(f.scope)}>{f.scope}</StatusBadge>
                                <Badge variant="outline" className="h-4 px-1.5 text-[9px] capitalize">
                                  {f.environment ?? "all"}
                                </Badge>
                              </div>
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              <p>{f.category ? FLAG_CATEGORY_META[f.category].shortLabel : "—"}</p>
                              {f.moduleId ? (
                                <p className="font-mono text-[10px]">{f.moduleId}</p>
                              ) : null}
                            </TableCell>
                            <TableCell className="text-end font-mono text-xs tabular-nums">
                              {f.rollout ? `${f.rollout.stage}%` : f.enabled ? "100%" : "0%"}
                            </TableCell>
                            <TableCell className="text-end font-mono text-xs tabular-nums">
                              {r.tenants.length}t · {r.accounts}a
                            </TableCell>
                            <TableCell className="text-end">
                              <Switch
                                checked={f.enabled}
                                disabled={isReadOnly || Boolean(f.archived)}
                                aria-label={`Toggle ${f.name}`}
                                onCheckedChange={() =>
                                  f.isKillSwitch ? openKillSwitchGate(f) : openConfirm(f, "flip")
                                }
                              />
                            </TableCell>
                            <TableCell className="text-end">
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 px-2 text-xs"
                                onClick={() => openInspector(f)}
                              >
                                Inspect
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>
            )}

            <div className="rounded-lg border border-amber-500/20 bg-amber-50/30 p-3 text-xs text-muted-foreground dark:bg-amber-950/10">
              <p className="font-medium text-foreground">Governance policy</p>
              <p className="mt-1">
                Kill switches require 2FA verification and two-operator maker-checker approval.
                Tenant overrides manage per-firm <code>enabledFeatures</code> grants directly.
                Global flags support staged 0 / 25 / 50 / 100% rollouts with explicit auto-rollback criteria.
              </p>
            </div>
          </TabsContent>

          {/* ── Tab 2: Tenant Override Matrix ── */}
          <TabsContent value="matrix" className="mt-0 space-y-4">
            <div className="flex flex-col gap-3 rounded-xl border border-border/80 bg-card p-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative max-w-md flex-1">
                <Search className="pointer-events-none absolute start-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  value={matrixQuery}
                  onChange={(e) => setMatrixQuery(e.target.value)}
                  placeholder="Filter tenant-override flags…"
                  className="h-8 ps-8 text-xs"
                />
              </div>
              <Badge variant="outline" className="h-8 px-2.5 font-mono text-[11px] tabular-nums">
                {filteredMatrixFlags.length} flags × {liveTenants.length} firms
              </Badge>
            </div>

            <Card>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="min-w-[240px]">Tenant-Override Flag</TableHead>
                        <TableHead className="text-center">Granted</TableHead>
                        {liveTenants.map((t) => (
                          <TableHead key={t.id} className="min-w-[130px] text-center">
                            <button
                              type="button"
                              onClick={() => navigate("tenant-detail", { id: t.id })}
                              className="inline-flex flex-col items-center gap-0.5 hover:text-primary"
                            >
                              <span className="text-xs font-semibold">{t.name}</span>
                              <span className="font-mono text-[10px] font-normal capitalize text-muted-foreground">
                                {t.plan}
                              </span>
                            </button>
                          </TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredMatrixFlags.map((f) => {
                        const grantedCount = liveTenants.filter((t) =>
                          t.enabledFeatures.includes(f.id),
                        ).length;
                        return (
                          <TableRow key={f.id}>
                            <TableCell>
                              <button
                                type="button"
                                onClick={() => openInspector(f)}
                                className="text-start"
                              >
                                <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground hover:text-primary">
                                  {f.name}
                                  {f.isKillSwitch ? (
                                    <Badge variant="outline" className="border-rose-500/35 text-[8px] text-rose-700 dark:text-rose-400">
                                      KILL
                                    </Badge>
                                  ) : null}
                                </p>
                                <p className="font-mono text-[10px] text-muted-foreground">{f.id}</p>
                              </button>
                            </TableCell>
                            <TableCell className="text-center font-mono text-xs tabular-nums">
                              {grantedCount}/{liveTenants.length}
                            </TableCell>
                            {liveTenants.map((t) => {
                              const granted = t.enabledFeatures.includes(f.id);
                              return (
                                <TableCell key={t.id} className="text-center">
                                  <Switch
                                    checked={granted}
                                    disabled={isReadOnly}
                                    aria-label={`Override ${f.name} for ${t.name}`}
                                    onCheckedChange={() =>
                                      handleToggleMatrixCell(f, t.id, t.name, granted)
                                    }
                                  />
                                </TableCell>
                              );
                            })}
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* ── Tab 3: Live Flag Evaluation Simulator ── */}
          <TabsContent value="simulator" className="mt-0 space-y-4">
            <Card>
              <CardHeader className="pb-3">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
                  <div>
                    <h2 className="font-serif text-base font-semibold text-foreground">
                      Effective Flag Evaluation Simulator
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Evaluate every active flag deterministically for a tenant and target environment (includes emergency controls, env scoping, tenant overrides, and rollout hash buckets).
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="space-y-1">
                      <Label className="text-[10px] uppercase text-muted-foreground">Tenant</Label>
                      <Select value={simTenant?.id ?? ""} onValueChange={setSimTenantId}>
                        <SelectTrigger className="h-8 w-48 text-xs" aria-label="Simulator tenant">
                          <SelectValue placeholder="Select tenant" />
                        </SelectTrigger>
                        <SelectContent>
                          {liveTenants.map((t) => (
                            <SelectItem key={t.id} value={t.id}>
                              {t.name} ({t.plan})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px] uppercase text-muted-foreground">Environment</Label>
                      <Select value={simEnv} onValueChange={(v) => setSimEnv(v as TargetEnvironment)}>
                        <SelectTrigger className="h-8 w-36 text-xs" aria-label="Simulator environment">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="production">Production</SelectItem>
                          <SelectItem value="staging">Staging</SelectItem>
                          <SelectItem value="canary">Canary</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px] uppercase text-muted-foreground">Filter</Label>
                      <Input
                        value={simQuery}
                        onChange={(e) => setSimQuery(e.target.value)}
                        placeholder="Search flag…"
                        className="h-8 w-44 text-xs"
                      />
                    </div>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Flag</TableHead>
                        <TableHead>Result</TableHead>
                        <TableHead>Resolution Source</TableHead>
                        <TableHead className="text-end">Bucket</TableHead>
                        <TableHead>Explanation</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {simulatorRows.map(({ flag: f, result }) => {
                        const srcMeta = EVAL_SOURCE_META[result.source];
                        return (
                          <TableRow key={f.id}>
                            <TableCell>
                              <p className="text-xs font-semibold text-foreground">{f.name}</p>
                              <p className="font-mono text-[10px] text-muted-foreground">{f.id}</p>
                            </TableCell>
                            <TableCell>
                              <StatusBadge tone={result.active ? "success" : "muted"}>
                                {result.active ? "Active" : "Inactive"}
                              </StatusBadge>
                            </TableCell>
                            <TableCell>
                              <StatusBadge tone={srcMeta.tone}>{srcMeta.label}</StatusBadge>
                            </TableCell>
                            <TableCell className="text-end font-mono text-xs tabular-nums">
                              {result.bucket !== undefined ? `${result.bucket}/99` : "—"}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {result.reason}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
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
                      <h2 className="text-sm font-semibold">Change History &amp; Audit Trail</h2>
                      <p className="text-[11px] text-muted-foreground">
                        Unified feed of lifecycle <code>feature-flag.*</code> events and immutable Platform Audit Log entries.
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

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative min-w-[200px] flex-1">
                    <Search className="pointer-events-none absolute start-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                    <Input
                      value={historyQuery}
                      onChange={(e) => setHistoryQuery(e.target.value)}
                      placeholder="Filter by flag, actor, or action…"
                      className="h-7 ps-8 text-xs"
                    />
                  </div>
                  {(
                    [
                      { id: "all", label: "All" },
                      { id: "toggled", label: "Toggles" },
                      { id: "rollout", label: "Rollouts" },
                      { id: "override", label: "Tenant Overrides" },
                      { id: "lifecycle", label: "Create / Archive" },
                    ] as Array<{ id: HistoryActionFilter; label: string }>
                  ).map((pill) => (
                    <Button
                      key={pill.id}
                      size="sm"
                      variant={historyActionFilter === pill.id ? "secondary" : "ghost"}
                      className="h-7 px-2 text-xs"
                      onClick={() => setHistoryActionFilter(pill.id)}
                    >
                      {pill.label}
                    </Button>
                  ))}
                </div>
              </CardHeader>
              <CardContent>
                {combinedHistory.length === 0 ? (
                  <p className="rounded-lg border border-dashed py-8 text-center text-xs text-muted-foreground">
                    No flag changes recorded yet — create, toggle, or override a flag to populate this trail.
                  </p>
                ) : (
                  <ul className="divide-y divide-border/60">
                    {combinedHistory.map((row) => (
                      <li key={row.id} className="flex flex-col justify-between gap-1.5 py-2.5 text-xs sm:flex-row sm:items-start">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono font-semibold text-foreground">{row.action}</span>
                            <StatusBadge
                              tone={
                                row.severity === "critical"
                                  ? "danger"
                                  : row.severity === "warning"
                                    ? "warning"
                                    : "info"
                              }
                            >
                              {row.source}
                            </StatusBadge>
                          </div>
                          <p className="text-foreground/90">{row.detail}</p>
                          <p className="text-[11px] text-muted-foreground">
                            by {row.actor} · target <code>{row.target}</code>
                          </p>
                        </div>
                        <span className="shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground">
                          {new Date(row.at).toLocaleString()}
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

      {/* ══ Flag Inspector & Metadata Drawer (size="lg") ══ */}
      <Sheet open={inspectedFlag !== null} onOpenChange={(o) => !o && setInspectFlagId(null)}>
        <SheetContent size="lg">
          {inspectedFlag && inspectedRadius ? (
            <>
              <SheetHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <SheetTitle>{inspectedFlag.name}</SheetTitle>
                  <DrawerCopyButton
                    value={inspectedFlag.id}
                    label="Copy Key"
                    toastTitle="Flag key copied"
                    variant="ghost"
                    className="h-6 px-1.5 text-[10px]"
                  />
                </div>
                <SheetDescription>{inspectedFlag.description}</SheetDescription>
              </SheetHeader>

              <SheetBody className="space-y-5 text-xs">
                <div className="grid grid-cols-2 gap-2.5 rounded-lg border bg-muted/20 p-3">
                  <div>
                    <p className="text-muted-foreground">Scope</p>
                    <div className="mt-1">
                      <StatusBadge tone={SCOPE_TONE(inspectedFlag.scope)}>
                        {inspectedFlag.scope}
                      </StatusBadge>
                    </div>
                  </div>
                  <div>
                    <p className="text-muted-foreground">State</p>
                    <div className="mt-1">
                      <StatusBadge
                        tone={
                          inspectedFlag.archived
                            ? "muted"
                            : inspectedFlag.enabled
                              ? "success"
                              : "warning"
                        }
                      >
                        {inspectedFlag.archived
                          ? "Archived"
                          : inspectedFlag.enabled
                            ? "Enabled"
                            : "Disabled"}
                      </StatusBadge>
                    </div>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Blast Radius</p>
                    <p className="mt-0.5 font-mono font-semibold tabular-nums text-foreground">
                      {inspectedRadius.tenants.length} tenants · {inspectedRadius.accounts.toLocaleString()} accts
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Last Updated</p>
                    <p className="mt-0.5 font-medium text-foreground">
                      {inspectedFlag.updatedBy} · {new Date(inspectedFlag.updatedAt).toLocaleDateString()}
                    </p>
                  </div>
                </div>

                {inspectedFlag.moduleId ? (
                  <DrawerSection title="Linked Module">
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 gap-1.5 text-xs"
                        onClick={() => {
                          const modId = inspectedFlag.moduleId!;
                          setInspectFlagId(null);
                          navigate("module-detail", { module: modId });
                        }}
                      >
                        <Blocks className="h-3.5 w-3.5" />
                        Open {moduleNameMap.get(inspectedFlag.moduleId) ?? inspectedFlag.moduleId}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 gap-1.5 text-xs"
                        onClick={() => {
                          const modId = inspectedFlag.moduleId!;
                          setInspectFlagId(null);
                          navigate("module-settings", { module: modId });
                        }}
                      >
                        <Settings2 className="h-3.5 w-3.5" /> Module Settings
                      </Button>
                    </div>
                  </DrawerSection>
                ) : null}

                <DrawerSection
                  title="Affected Tenant Roster"
                  badge={
                    <Badge variant="outline" className="text-[10px] tabular-nums">
                      {inspectedRadius.tenants.length}
                    </Badge>
                  }
                >
                  {inspectedRadius.tenants.length === 0 ? (
                    <p className="rounded-md border border-dashed p-3 text-muted-foreground">
                      No active tenants currently carry this override.
                    </p>
                  ) : (
                    <div className="max-h-36 space-y-1 overflow-y-auto rounded-md border p-2">
                      {inspectedRadius.tenants.map((t) => (
                        <div key={t.id} className="flex items-center justify-between gap-2 px-1 py-0.5">
                          <span className="font-medium text-foreground">{t.name}</span>
                          <Badge variant="outline" className="text-[10px] capitalize">{t.plan}</Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </DrawerSection>

                {inspectedFlag.rollout ? (
                  <DrawerSection
                    title="Rollout History Timeline"
                    badge={
                      <Badge variant="outline" className="font-mono text-[10px] tabular-nums">
                        {inspectedFlag.rollout.stage}%
                      </Badge>
                    }
                  >
                    <p className="mb-2 text-[11px] text-muted-foreground">
                      Auto-rollback criterion: <span className="text-foreground">{inspectedFlag.rollout.criterion}</span>
                    </p>
                    <ul className="space-y-1.5">
                      {inspectedFlag.rollout.history
                        .slice()
                        .reverse()
                        .map((entry, idx) => (
                          <li
                            key={`${entry.at}-${idx}`}
                            className="flex items-center justify-between gap-2 rounded-md border bg-muted/20 px-2.5 py-1.5"
                          >
                            <span className="font-mono font-semibold text-foreground tabular-nums">
                              <Activity className="me-1 inline h-3 w-3 text-primary" />
                              {entry.pct}%
                            </span>
                            <span className="text-muted-foreground">{entry.by}</span>
                            <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                              {new Date(entry.at).toLocaleString()}
                            </span>
                          </li>
                        ))}
                    </ul>
                  </DrawerSection>
                ) : null}

                <DrawerSection title="Edit Metadata">
                  <div className="space-y-2.5">
                    <div className="space-y-1">
                      <Label className="text-[11px]" htmlFor="edit-flag-name">Display Name</Label>
                      <Input
                        id="edit-flag-name"
                        value={editName}
                        disabled={isReadOnly}
                        onChange={(e) => setEditName(e.target.value)}
                        className="h-8 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px]" htmlFor="edit-flag-desc">Description</Label>
                      <Textarea
                        id="edit-flag-desc"
                        value={editDesc}
                        disabled={isReadOnly}
                        onChange={(e) => setEditDesc(e.target.value)}
                        className="min-h-[60px] text-xs"
                      />
                    </div>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <div className="space-y-1">
                        <Label className="text-[11px]" htmlFor="edit-flag-owner">Owner</Label>
                        <Input
                          id="edit-flag-owner"
                          value={editOwner}
                          disabled={isReadOnly}
                          onChange={(e) => setEditOwner(e.target.value)}
                          className="h-8 text-xs"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px]">Category</Label>
                        <Select
                          value={editCategory}
                          disabled={isReadOnly}
                          onValueChange={(v) => setEditCategory(v as FeatureFlagCategory)}
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {(Object.entries(FLAG_CATEGORY_META) as Array<[FeatureFlagCategory, { label: string }]>).map(
                              ([key, meta]) => (
                                <SelectItem key={key} value={key}>{meta.label}</SelectItem>
                              ),
                            )}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <div className="space-y-1">
                        <Label className="text-[11px]">Environment</Label>
                        <Select
                          value={editEnv}
                          disabled={isReadOnly}
                          onValueChange={(v) => setEditEnv(v as FlagEnvironment)}
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {FLAG_ENVIRONMENTS.map((env) => (
                              <SelectItem key={env} value={env} className="capitalize">
                                {env === "all" ? "All environments" : env}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px]">Linked Module</Label>
                        <Select
                          value={editModuleId}
                          disabled={isReadOnly}
                          onValueChange={setEditModuleId}
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">None</SelectItem>
                            {allModules.map((m) => (
                              <SelectItem key={m.manifest.id} value={m.manifest.id}>
                                {m.manifest.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    <div className="flex justify-end pt-1">
                      <Button
                        size="sm"
                        disabled={isReadOnly}
                        onClick={handleSaveMetadata}
                        className="h-7 text-xs"
                      >
                        Save Metadata
                      </Button>
                    </div>
                  </div>
                </DrawerSection>
              </SheetBody>

              <SheetFooter className="flex-wrap sm:justify-between">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={isReadOnly}
                  onClick={() => handleArchiveToggle(inspectedFlag)}
                  className={cn(!inspectedFlag.archived && "text-destructive")}
                >
                  {inspectedFlag.archived ? (
                    <>
                      <ArchiveRestore className="me-1.5 h-3.5 w-3.5" /> Restore Flag
                    </>
                  ) : (
                    <>
                      <Archive className="me-1.5 h-3.5 w-3.5" /> Archive Flag
                    </>
                  )}
                </Button>
                <Button variant="outline" size="sm" onClick={() => setInspectFlagId(null)}>
                  Close
                </Button>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* ══ Create Feature Flag Drawer (size="md") ══ */}
      <Sheet open={createOpen} onOpenChange={setCreateOpen}>
        <SheetContent size="md">
          <SheetHeader>
            <SheetTitle>Create Feature Flag</SheetTitle>
            <SheetDescription>
              Register a new runtime flag, tenant gate, or emergency kill switch in the control plane.
            </SheetDescription>
          </SheetHeader>

          <SheetBody className="space-y-3.5 text-xs">
            {createError ? (
              <div className="rounded-md border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-800 dark:text-rose-300">
                {createError}
              </div>
            ) : null}

            <div className="space-y-1">
              <Label htmlFor="new-flag-id">Flag Key</Label>
              <Input
                id="new-flag-id"
                value={createId}
                onChange={(e) => {
                  setCreateId(e.target.value);
                  setCreateError(null);
                }}
                placeholder="e.g. payouts.instant-sepa"
                className="h-8 font-mono text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="new-flag-name">Display Name</Label>
              <Input
                id="new-flag-name"
                value={createName}
                onChange={(e) => {
                  setCreateName(e.target.value);
                  setCreateError(null);
                }}
                placeholder="e.g. Instant SEPA Payouts"
                className="h-8 text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="new-flag-desc">Description</Label>
              <Textarea
                id="new-flag-desc"
                value={createDesc}
                onChange={(e) => setCreateDesc(e.target.value)}
                placeholder="What behavior does this flag control?"
                className="min-h-[60px] text-xs"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Scope</Label>
                <Select value={createScope} onValueChange={(v) => setCreateScope(v as FeatureFlag["scope"])}>
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="global">Global</SelectItem>
                    <SelectItem value="tenant-override">Tenant Override</SelectItem>
                    <SelectItem value="environment">Environment</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Category</Label>
                <Select value={createCategory} onValueChange={(v) => setCreateCategory(v as FeatureFlagCategory)}>
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.entries(FLAG_CATEGORY_META) as Array<[FeatureFlagCategory, { label: string }]>).map(
                      ([key, meta]) => (
                        <SelectItem key={key} value={key}>{meta.label}</SelectItem>
                      ),
                    )}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Linked Module</Label>
                <Select value={createModuleId} onValueChange={setCreateModuleId}>
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None</SelectItem>
                    {allModules.map((m) => (
                      <SelectItem key={m.manifest.id} value={m.manifest.id}>
                        {m.manifest.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Environment</Label>
                <Select value={createEnv} onValueChange={(v) => setCreateEnv(v as FlagEnvironment)}>
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {FLAG_ENVIRONMENTS.map((env) => (
                      <SelectItem key={env} value={env} className="capitalize">
                        {env === "all" ? "All environments" : env}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="new-flag-owner">Owner Team</Label>
              <Input
                id="new-flag-owner"
                value={createOwner}
                onChange={(e) => setCreateOwner(e.target.value)}
                placeholder="e.g. Payments Team"
                className="h-8 text-xs"
              />
            </div>

            <div className="space-y-2.5 rounded-lg border bg-muted/20 p-3">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="new-flag-kill">Mark as Kill Switch (2-operator)</Label>
                <Switch
                  id="new-flag-kill"
                  checked={createKillSwitch}
                  onCheckedChange={setCreateKillSwitch}
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="new-flag-enabled">Enable immediately</Label>
                <Switch
                  id="new-flag-enabled"
                  checked={createEnabled}
                  onCheckedChange={setCreateEnabled}
                />
              </div>
            </div>

            {createScope === "global" ? (
              <div className="space-y-2">
                <Label>Initial Rollout Stage</Label>
                <div className="flex gap-1.5">
                  {ROLLOUT_STAGES.map((p) => (
                    <Button
                      key={p}
                      type="button"
                      size="sm"
                      variant={createStage === p ? "default" : "outline"}
                      className="h-7 flex-1 text-[11px] tabular-nums"
                      onClick={() => setCreateStage(p)}
                    >
                      {p}%
                    </Button>
                  ))}
                </div>
                <div className="space-y-1">
                  <Label htmlFor="new-flag-criterion">Auto-Rollback Criterion</Label>
                  <Textarea
                    id="new-flag-criterion"
                    value={createCriterion}
                    onChange={(e) => setCreateCriterion(e.target.value)}
                    placeholder="e.g. Error rate > 1% for 5 minutes"
                    className="min-h-[52px] text-xs"
                  />
                </div>
              </div>
            ) : null}
          </SheetBody>

          <SheetFooter>
            <Button variant="outline" size="sm" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" disabled={isReadOnly} onClick={handleCreateFlag}>
              Create Flag
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {/* ----- Confirm dialog (sibling to SensitiveActionDialog — never nested) ----- */}
      {flag && radius ? (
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
              <div className="rounded-md border bg-muted/40 p-3 text-xs">
                <p className="font-semibold tabular-nums">
                  Affects {radius.tenants.length} tenant{radius.tenants.length === 1 ? "" : "s"} ·{" "}
                  {radius.accounts.toLocaleString()} account{radius.accounts === 1 ? "" : "s"}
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
                  {radius.tenants.length > 8 ? (
                    <li className="text-muted-foreground">+{radius.tenants.length - 8} more tenant(s)</li>
                  ) : null}
                  {radius.tenants.length === 0 ? (
                    <li className="text-muted-foreground">
                      No tenant carries this override yet — pick tenants below.
                    </li>
                  ) : null}
                </ul>
              </div>

              {confirm?.mode === "flip" && flag.scope === "tenant-override" ? (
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
              ) : null}

              {confirm?.mode === "flip" && flag.enabled === false && flag.scope === "global" ? (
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
              ) : null}

              {confirm?.mode === "stage" && flag.rollout ? (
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
              ) : null}

              {confirm?.mode === "criterion" ||
              (confirm?.mode === "stage" && flag.scope === "global") ||
              (confirm?.mode === "flip" && flag.enabled === false && flag.scope === "global") ? (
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
              ) : null}

              {confirm?.mode === "rollback" || confirm?.mode === "stage" ? (
                <div className="space-y-1.5">
                  <Label className="text-xs" htmlFor="flag-reason">
                    Reason {confirm.mode === "rollback" ? "(required)" : "(optional)"}
                  </Label>
                  <Textarea
                    id="flag-reason"
                    value={reasonDraft}
                    onChange={(e) => setReasonDraft(e.target.value)}
                    placeholder={
                      confirm.mode === "rollback" ? "Why is this being pulled back?" : "Why advance now?"
                    }
                    className="min-h-[56px] text-xs"
                  />
                </div>
              ) : null}
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={closeConfirm}>
                Cancel
              </Button>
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
      ) : null}

      {/* Unified SensitiveActionDialog — sibling to Dialog & Sheets */}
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
