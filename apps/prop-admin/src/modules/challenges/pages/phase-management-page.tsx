"use client";

import * as React from "react";
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  Eye,
  GitBranch,
  Layers,
  Lock,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  TrendingUp,
  Users,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { BulkActionsBar, useRowSelection } from "@/components/platform/selection";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { exportToCsv } from "@/lib/platform/export-utils";
import { getTenantChallenges } from "@/lib/platform/mock-data";
import { hasPermission } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import { cn } from "@/lib/utils";
import {
  DRAWDOWN_LABELS,
  PHASE_PROGRAMS,
  STAGE_LABELS,
  TRANSITION_LABELS,
  auditPhaseLadders,
  buildPhasesCsvRows,
  computePhaseManagementKpis,
  computeProgramFunnel,
  enrichPhasesWithLiveChallenges,
  filterAndOrderPhases,
  getEligibleMigrationTargets,
  validateMigrationDelete,
  validatePhaseForm,
  type BulkPhasePatch,
  type EnrichedPhaseRecord,
  type PhaseDrawdownModel,
  type PhaseFormInput,
  type PhaseManagementFilter,
  type PhaseStageType,
  type PhaseTransitionMode,
} from "@/modules/challenges/phase-management-logic";
import {
  bulkUpdatePhases,
  clonePhase,
  createPhase,
  deleteAndMigratePhase,
  reorderPhaseInProgram,
  resetPhasesToSeed,
  updatePhase,
  usePhaseManagementState,
} from "@/modules/challenges/phase-management-ops-store";

function stageTone(stage: PhaseStageType): "info" | "warning" | "success" {
  switch (stage) {
    case "evaluation":
      return "info";
    case "verification":
      return "warning";
    case "funded":
      return "success";
  }
}

function defaultPhaseForm(programId = "prog-2step"): PhaseFormInput {
  const prog = PHASE_PROGRAMS.find((p) => p.id === programId) ?? PHASE_PROGRAMS[0];
  return {
    programId: prog.id,
    programName: prog.name,
    name: "",
    stageType: "verification",
    profitTargetPct: 5,
    dailyDrawdownPct: 5,
    maxDrawdownPct: 10,
    drawdownModel: "static",
    minTradingDays: 4,
    maxCalendarDays: 0,
    leverage: "1:100",
    profitSplitPct: 0,
    brokerGroup: "demo\\Alpha-Custom-P3",
    platform: "MT5",
    transitionMode: "auto_on_target",
    requireFlatPositions: true,
    kycRequiredOnEntry: false,
    consistencyCapPct: 0,
  };
}

export function PhaseManagementPage() {
  const { navigate, user, runtime } = usePlatform();
  const tenantId = runtime.tenant?.id ?? "tenant-alpha";
  const canUpdate = hasPermission(user, "challenge.update");
  const canCreate = hasPermission(user, "challenge.create") || canUpdate;
  const actor = user?.name || "Admin";

  const store = usePhaseManagementState();
  const liveChallenges = React.useMemo(() => getTenantChallenges(tenantId), [tenantId]);

  const [filter, setFilter] = React.useState<PhaseManagementFilter>({
    programId: "all",
    stageType: "all",
    drawdownModel: "all",
    search: "",
  });

  const [formOpen, setFormOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [form, setForm] = React.useState<PhaseFormInput>(() => defaultPhaseForm());

  const [deleteTarget, setDeleteTarget] = React.useState<EnrichedPhaseRecord | null>(null);
  const [migrationTargetId, setMigrationTargetId] = React.useState<string>("");
  const [migrationReason, setMigrationReason] = React.useState<string>("");

  const [bulkOpen, setBulkOpen] = React.useState(false);
  const [bulkForm, setBulkForm] = React.useState({
    dailyDrawdownPct: "",
    maxDrawdownPct: "",
    minTradingDays: "",
    leverage: "keep",
    requireFlatPositions: "keep",
    reason: "",
  });

  const [inspectTarget, setInspectTarget] = React.useState<EnrichedPhaseRecord | null>(null);

  const enrichedPhases = React.useMemo(
    () => enrichPhasesWithLiveChallenges(store.phases, liveChallenges),
    [store.phases, liveChallenges],
  );
  const healthIssues = React.useMemo(() => auditPhaseLadders(store.phases), [store.phases]);
  const kpis = React.useMemo(
    () => computePhaseManagementKpis(enrichedPhases, healthIssues),
    [enrichedPhases, healthIssues],
  );
  const visiblePhases = React.useMemo(
    () => filterAndOrderPhases(enrichedPhases, filter),
    [enrichedPhases, filter],
  );
  const visibleIds = React.useMemo(() => visiblePhases.map((p) => p.id), [visiblePhases]);
  const selection = useRowSelection("phase-management", visibleIds);

  const funnelProgramId = filter.programId === "all" ? "prog-2step" : filter.programId;
  const funnel = React.useMemo(
    () => computeProgramFunnel(enrichedPhases, funnelProgramId),
    [enrichedPhases, funnelProgramId],
  );

  const formErrors = React.useMemo(() => validatePhaseForm(form), [form]);

  const deleteEligibility = React.useMemo(
    () =>
      deleteTarget
        ? getEligibleMigrationTargets(enrichedPhases, deleteTarget)
        : { canDelete: true, blockReason: null, targets: [] },
    [deleteTarget, enrichedPhases],
  );

  const handleOpenCreate = () => {
    setEditingId(null);
    setForm(defaultPhaseForm(filter.programId === "all" ? "prog-2step" : filter.programId));
    setFormOpen(true);
  };

  const handleOpenEdit = (row: EnrichedPhaseRecord) => {
    setEditingId(row.id);
    setForm({
      programId: row.programId,
      programName: row.programName,
      name: row.name,
      stageType: row.stageType,
      profitTargetPct: row.profitTargetPct,
      dailyDrawdownPct: row.dailyDrawdownPct,
      maxDrawdownPct: row.maxDrawdownPct,
      drawdownModel: row.drawdownModel,
      minTradingDays: row.minTradingDays,
      maxCalendarDays: row.maxCalendarDays,
      leverage: row.leverage,
      profitSplitPct: row.profitSplitPct,
      brokerGroup: row.brokerGroup,
      platform: row.platform,
      transitionMode: row.transitionMode,
      requireFlatPositions: row.requireFlatPositions,
      kycRequiredOnEntry: row.kycRequiredOnEntry,
      consistencyCapPct: row.consistencyCapPct,
    });
    setFormOpen(true);
  };

  const handleSubmitForm = () => {
    if (!canCreate) return;
    if (formErrors.length > 0) {
      toast({ title: "Fix validation errors", description: formErrors[0], variant: "destructive" });
      return;
    }
    if (editingId) {
      updatePhase(editingId, form, actor);
      toast({ title: "Phase updated", description: `Saved "${form.name}".` });
    } else {
      const created = createPhase(form, actor);
      toast({ title: "Phase created", description: `Added "${created.name}" to ${created.programName}.` });
    }
    setFormOpen(false);
  };

  const handleOpenDelete = (row: EnrichedPhaseRecord) => {
    setDeleteTarget(row);
    const elig = getEligibleMigrationTargets(enrichedPhases, row);
    setMigrationTargetId(elig.targets[0]?.id ?? "");
    setMigrationReason("");
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget || !canUpdate) return;
    if (!deleteEligibility.canDelete) return;
    const errs = validateMigrationDelete(
      migrationTargetId,
      migrationReason,
      deleteTarget.totalActiveTraders,
    );
    if (errs.length > 0) {
      toast({ title: "Cannot delete phase", description: errs[0], variant: "destructive" });
      return;
    }
    const entry = deleteAndMigratePhase(deleteTarget.id, migrationTargetId, migrationReason, actor);
    setDeleteTarget(null);
    if (entry) {
      toast({
        title: "Phase deleted & traders migrated",
        description: `${entry.migratedTraders.toLocaleString()} trader(s) moved to ${entry.targetPhaseName}.`,
      });
    }
  };

  const handleConfirmBulkEdit = () => {
    if (!canUpdate) return;
    if (bulkForm.reason.trim().length < 8) {
      toast({
        title: "Audit reason required",
        description: "Enter at least 8 characters describing this bulk edit.",
        variant: "destructive",
      });
      return;
    }
    const patch: BulkPhasePatch = {};
    if (bulkForm.dailyDrawdownPct !== "") patch.dailyDrawdownPct = Number(bulkForm.dailyDrawdownPct);
    if (bulkForm.maxDrawdownPct !== "") patch.maxDrawdownPct = Number(bulkForm.maxDrawdownPct);
    if (bulkForm.minTradingDays !== "") patch.minTradingDays = Number(bulkForm.minTradingDays);
    if (bulkForm.leverage !== "keep") patch.leverage = bulkForm.leverage;
    if (bulkForm.requireFlatPositions !== "keep") {
      patch.requireFlatPositions = bulkForm.requireFlatPositions === "true";
    }
    bulkUpdatePhases(Array.from(selection.selectedIds), patch, bulkForm.reason.trim(), actor);
    toast({
      title: `Updated ${selection.count} phase(s)`,
      description: "Bulk objective edit persisted and audited.",
    });
    selection.clear();
    setBulkOpen(false);
    setBulkForm({
      dailyDrawdownPct: "",
      maxDrawdownPct: "",
      minTradingDays: "",
      leverage: "keep",
      requireFlatPositions: "keep",
      reason: "",
    });
  };

  const handleExportCsv = () => {
    exportToCsv("phase-management-ladders.csv", buildPhasesCsvRows(visiblePhases));
    toast({ title: "Exported phase CSV", description: `${visiblePhases.length} stage(s) exported.` });
  };

  return (
    <Page>
      <PageHeader
        title="Phase Management"
        description="Configure multi-program evaluation ladders, broker-group mappings, promotion gates, and safe trader migrations."
        icon={GitBranch}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={handleExportCsv}>
              <Download className="mr-1.5 h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button variant="outline" size="sm" onClick={() => navigate("phase-migration-tool")}>
              <GitBranch className="mr-1.5 h-3.5 w-3.5" />
              Migration Tool
            </Button>
            <Button variant="outline" size="sm" onClick={() => navigate("bulk-phase-editor")}>
              <SlidersHorizontal className="mr-1.5 h-3.5 w-3.5" />
              Bulk Editor
            </Button>
            <Button size="sm" disabled={!canCreate} onClick={handleOpenCreate}>
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              Add Phase
            </Button>
          </>
        }
      />

      <PageContent className="space-y-6">
        {!canUpdate ? (
          <div className="flex items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-300">
            <Lock className="h-4 w-4 shrink-0" />
            <span>
              <strong>Read-only view:</strong> Your role lacks <code>challenge.update</code> permission. Creating, editing, reordering, or deleting phases is restricted.
            </span>
          </div>
        ) : null}

        {/* KPI Strip */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            label="Configured Stages"
            value={kpis.totalPhases}
            deltaLabel={`${kpis.totalPrograms} programs · ${kpis.fundedStageCount} funded stages`}
            icon={Layers}
            tone="info"
          />
          <MetricCard
            label="Active Traders in Ladders"
            value={kpis.totalActiveTraders.toLocaleString()}
            deltaLabel="Live tenant evaluations + funded base"
            icon={Users}
            tone="default"
          />
          <MetricCard
            label="Avg Eval Stage Pass Rate"
            value={`${kpis.avgEvalPassRatePct}%`}
            deltaLabel="Across evaluation & verification stages"
            icon={TrendingUp}
            tone="positive"
          />
          <MetricCard
            label="Ladder Health"
            value={kpis.healthIssueCount === 0 ? "Healthy" : `${kpis.healthIssueCount} Alert${kpis.healthIssueCount === 1 ? "" : "s"}`}
            deltaLabel={kpis.healthIssueCount === 0 ? "All ladders structurally valid" : "Review integrity issues below"}
            icon={kpis.healthIssueCount === 0 ? CheckCircle2 : ShieldAlert}
            tone={
              healthIssues.some((i) => i.severity === "error")
                ? "negative"
                : kpis.healthIssueCount > 0
                  ? "warning"
                  : "positive"
            }
          />
        </div>

        {/* Ladder Integrity Alert Panel */}
        {healthIssues.length > 0 ? (
          <Card className="border-amber-500/40 bg-amber-500/5">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm">
                <AlertTriangle className="h-4 w-4 text-amber-500" />
                Ladder Integrity Alerts ({healthIssues.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {healthIssues.map((issue) => (
                <div key={issue.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card px-3 py-2">
                  <div>
                    <p className="font-semibold">{issue.title}</p>
                    <p className="text-muted-foreground">{issue.detail}</p>
                  </div>
                  <StatusBadge tone={issue.severity === "error" ? "danger" : "warning"}>
                    {issue.severity}
                  </StatusBadge>
                </div>
              ))}
            </CardContent>
          </Card>
        ) : null}

        {/* Program Filter Pills & Visual Progression Funnel */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">
                  Stage Progression Funnel — {funnel.programName}
                </CardTitle>
                <CardDescription>
                  End-to-end conversion rate: <strong className="text-foreground">{funnel.endToEndPassRatePct}%</strong> across {funnel.stages.length} stage(s).
                </CardDescription>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setFilter((f) => ({ ...f, programId: "all" }))}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-medium",
                    filter.programId === "all"
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background text-muted-foreground hover:bg-muted",
                  )}
                >
                  All Programs
                </button>
                {PHASE_PROGRAMS.map((prog) => (
                  <button
                    key={prog.id}
                    type="button"
                    onClick={() => setFilter((f) => ({ ...f, programId: prog.id }))}
                    className={cn(
                      "rounded-full border px-3 py-1 text-xs font-medium",
                      filter.programId === prog.id
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background text-muted-foreground hover:bg-muted",
                    )}
                  >
                    {prog.name}
                  </button>
                ))}
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="flex items-stretch gap-2 overflow-x-auto pb-1">
              {funnel.stages.map((st, idx) => (
                <React.Fragment key={st.id}>
                  <button
                    type="button"
                    onClick={() => setInspectTarget(st)}
                    className="min-w-[200px] flex-1 rounded-xl border bg-muted/20 p-3 text-left transition-colors hover:bg-muted/50"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-bold text-muted-foreground">
                        STAGE {st.order}
                      </span>
                      <StatusBadge tone={stageTone(st.stageType)}>
                        {STAGE_LABELS[st.stageType]}
                      </StatusBadge>
                    </div>
                    <p className="mt-1 truncate text-xs font-bold text-foreground">{st.name}</p>
                    <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                      {st.stageType === "funded"
                        ? `${st.profitSplitPct}% split`
                        : `+${st.profitTargetPct}% target`}{" "}
                      · {st.dailyDrawdownPct}% / {st.maxDrawdownPct}%
                    </p>
                    <p className="mt-1 truncate font-mono text-[10px] text-muted-foreground">
                      {st.brokerGroup}
                    </p>
                    <div className="mt-2 flex items-center justify-between border-t pt-1.5 text-[11px]">
                      <span className="font-semibold">{st.totalActiveTraders.toLocaleString()} active</span>
                      <span className="font-mono text-emerald-600 dark:text-emerald-400">
                        {st.stageType === "funded" ? "Terminal" : `${st.stagePassRatePct}% pass`}
                      </span>
                    </div>
                  </button>
                  {idx < funnel.stages.length - 1 ? (
                    <div className="flex shrink-0 items-center text-muted-foreground">
                      <ArrowRight className="h-4 w-4" />
                    </div>
                  ) : null}
                </React.Fragment>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Search & Filter Bar */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-6">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              className="pl-8 text-xs"
              placeholder="Search phase name, program, broker group, platform..."
              value={filter.search}
              onChange={(e) => setFilter((f) => ({ ...f, search: e.target.value }))}
            />
          </div>
          <div className="md:col-span-3">
            <Select
              value={filter.stageType}
              onValueChange={(v) =>
                setFilter((f) => ({ ...f, stageType: v as PhaseManagementFilter["stageType"] }))
              }
            >
              <SelectTrigger className="text-xs">
                <SelectValue placeholder="All Stage Types" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Stage Types</SelectItem>
                <SelectItem value="evaluation">Evaluation</SelectItem>
                <SelectItem value="verification">Verification</SelectItem>
                <SelectItem value="funded">Funded</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="md:col-span-3">
            <Select
              value={filter.drawdownModel}
              onValueChange={(v) =>
                setFilter((f) => ({ ...f, drawdownModel: v as PhaseManagementFilter["drawdownModel"] }))
              }
            >
              <SelectTrigger className="text-xs">
                <SelectValue placeholder="All Drawdown Models" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Drawdown Models</SelectItem>
                <SelectItem value="static">Static</SelectItem>
                <SelectItem value="eod_trailing">EOD Trailing</SelectItem>
                <SelectItem value="intraday_trailing">Intraday Trailing</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Bulk Actions Bar */}
        {selection.count > 0 ? (
          <BulkActionsBar
            count={selection.count}
            total={visiblePhases.length}
            onClear={selection.clear}
          >
            <Button
              size="sm"
              variant="outline"
              disabled={!canUpdate}
              onClick={() => setBulkOpen(true)}
            >
              <SlidersHorizontal className="mr-1.5 h-3.5 w-3.5" />
              Bulk Edit Rules
            </Button>
          </BulkActionsBar>
        ) : null}

        {/* Phase Ladder Table */}
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="w-10 px-3 py-3 text-center">
                    <Checkbox
                      checked={selection.isAllSelected(visibleIds) && visibleIds.length > 0}
                      onCheckedChange={() => selection.toggleAll(visibleIds)}
                      aria-label="Select all visible phases"
                    />
                  </th>
                  <th className="px-2 py-3 text-center">Order</th>
                  <th className="px-3 py-3 text-left">Program &amp; Phase</th>
                  <th className="px-3 py-3 text-left">Objectives</th>
                  <th className="px-3 py-3 text-left">Timing &amp; Split</th>
                  <th className="px-3 py-3 text-left">Broker Group</th>
                  <th className="px-3 py-3 text-left">Promotion</th>
                  <th className="px-3 py-3 text-right">Active / Pass</th>
                  <th className="px-3 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {visiblePhases.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-10 text-center text-sm text-muted-foreground">
                      No phases match the active filters.
                    </td>
                  </tr>
                ) : (
                  visiblePhases.map((row) => {
                    const sameProg = store.phases
                      .filter((p) => p.programId === row.programId)
                      .sort((a, b) => a.order - b.order);
                    const idxInProg = sameProg.findIndex((p) => p.id === row.id);
                    return (
                      <tr
                        key={row.id}
                        className="cursor-pointer transition-colors hover:bg-muted/30"
                        onClick={() => setInspectTarget(row)}
                      >
                        <td className="px-3 py-3 text-center" onClick={(e) => e.stopPropagation()}>
                          <Checkbox
                            checked={selection.isSelected(row.id)}
                            onCheckedChange={() => selection.toggle(row.id)}
                            aria-label={`Select ${row.name}`}
                          />
                        </td>
                        <td className="px-2 py-3 text-center" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-center gap-1">
                            <span className="font-mono text-xs font-bold">#{row.order}</span>
                            {canUpdate ? (
                              <div className="flex flex-col">
                                <button
                                  type="button"
                                  aria-label={`Move ${row.name} up`}
                                  disabled={idxInProg <= 0}
                                  className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30"
                                  onClick={() => reorderPhaseInProgram(row.id, "up", actor)}
                                >
                                  <ArrowUp className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Move ${row.name} down`}
                                  disabled={idxInProg >= sameProg.length - 1}
                                  className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30"
                                  onClick={() => reorderPhaseInProgram(row.id, "down", actor)}
                                >
                                  <ArrowDown className="h-3 w-3" />
                                </button>
                              </div>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-foreground">{row.name}</span>
                            <StatusBadge tone={stageTone(row.stageType)}>
                              {STAGE_LABELS[row.stageType]}
                            </StatusBadge>
                          </div>
                          <p className="text-xs text-muted-foreground">{row.programName}</p>
                        </td>
                        <td className="px-3 py-3 text-xs">
                          <p className="font-mono font-semibold">
                            {row.stageType === "funded" ? "—" : `${row.profitTargetPct}%`} / {row.dailyDrawdownPct}% / {row.maxDrawdownPct}%
                          </p>
                          <Badge variant="secondary" className="mt-1 text-[10px]">
                            {DRAWDOWN_LABELS[row.drawdownModel]}
                          </Badge>
                        </td>
                        <td className="px-3 py-3 text-xs text-muted-foreground">
                          <p>
                            {row.minTradingDays}d min · {row.maxCalendarDays === 0 ? "Unlimited" : `${row.maxCalendarDays}d max`}
                          </p>
                          <p className="font-mono text-[11px]">
                            {row.leverage} · {row.stageType === "funded" ? `${row.profitSplitPct}% split` : row.consistencyCapPct > 0 ? `${row.consistencyCapPct}% cap` : "No cap"}
                          </p>
                        </td>
                        <td className="px-3 py-3">
                          <p className="font-mono text-[11px] font-medium text-foreground">{row.brokerGroup}</p>
                          <Badge variant="outline" className="mt-0.5 text-[10px]">{row.platform}</Badge>
                        </td>
                        <td className="px-3 py-3 text-xs">
                          <p className="font-medium">{TRANSITION_LABELS[row.transitionMode]}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {row.kycRequiredOnEntry ? "KYC gate · " : ""}
                            {row.requireFlatPositions ? "Flat pos" : "Open ok"}
                          </p>
                        </td>
                        <td className="px-3 py-3 text-right">
                          <p className="font-mono text-xs font-semibold">{row.totalActiveTraders.toLocaleString()}</p>
                          <p className="font-mono text-[11px] text-muted-foreground">
                            {row.stageType === "funded" ? "Live" : `${row.stagePassRatePct}% pass`}
                          </p>
                        </td>
                        <td className="px-3 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7"
                              title="Inspect stage"
                              aria-label={`Inspect ${row.name}`}
                              onClick={() => setInspectTarget(row)}
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7"
                              disabled={!canUpdate}
                              title="Edit phase"
                              aria-label={`Edit ${row.name}`}
                              onClick={() => handleOpenEdit(row)}
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7"
                              disabled={!canCreate}
                              title="Clone phase"
                              aria-label={`Clone ${row.name}`}
                              onClick={() => {
                                const c = clonePhase(row, actor);
                                toast({ title: "Phase cloned", description: `Created "${c.name}".` });
                              }}
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7 text-muted-foreground hover:text-destructive"
                              disabled={!canUpdate}
                              title="Delete & migrate traders"
                              aria-label={`Delete ${row.name}`}
                              onClick={() => handleOpenDelete(row)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </Card>

        {canUpdate ? (
          <div className="flex justify-end">
            <Button
              size="sm"
              variant="ghost"
              className="text-xs text-muted-foreground"
              onClick={() => {
                resetPhasesToSeed(actor);
                toast({ title: "Reset ladders to baseline seed" });
              }}
            >
              <RotateCcw className="mr-1.5 h-3 w-3" />
              Reset Baseline Seed
            </Button>
          </div>
        ) : null}
      </PageContent>

      {/* Add / Edit Phase Dialog */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingId ? "Edit Phase" : "Add Phase to Ladder"}</DialogTitle>
            <DialogDescription>
              Define stage objectives, broker group mapping, leverage, and promotion transition rules.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label className="text-xs">Program</Label>
                <Select
                  disabled={Boolean(editingId)}
                  value={form.programId}
                  onValueChange={(v) => {
                    const prog = PHASE_PROGRAMS.find((p) => p.id === v);
                    setForm((f) => ({
                      ...f,
                      programId: v,
                      programName: prog?.name ?? v,
                    }));
                  }}
                >
                  <SelectTrigger className="text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PHASE_PROGRAMS.map((p) => (
                      <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Stage Type</Label>
                <Select
                  value={form.stageType}
                  onValueChange={(v) =>
                    setForm((f) => ({ ...f, stageType: v as PhaseStageType }))
                  }
                >
                  <SelectTrigger className="text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="evaluation">Evaluation</SelectItem>
                    <SelectItem value="verification">Verification</SelectItem>
                    <SelectItem value="funded">Funded</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Drawdown Model</Label>
                <Select
                  value={form.drawdownModel}
                  onValueChange={(v) =>
                    setForm((f) => ({ ...f, drawdownModel: v as PhaseDrawdownModel }))
                  }
                >
                  <SelectTrigger className="text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="static">Static</SelectItem>
                    <SelectItem value="eod_trailing">EOD Trailing</SelectItem>
                    <SelectItem value="intraday_trailing">Intraday Trailing</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Phase Name</Label>
              <Input
                placeholder="e.g., Phase 3 — Consistency"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              />
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="space-y-1">
                <Label className="text-xs">Target %</Label>
                <Input
                  type="number"
                  disabled={form.stageType === "funded"}
                  value={form.profitTargetPct}
                  onChange={(e) => setForm((f) => ({ ...f, profitTargetPct: Number(e.target.value) || 0 }))}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Daily DD %</Label>
                <Input
                  type="number"
                  value={form.dailyDrawdownPct}
                  onChange={(e) => setForm((f) => ({ ...f, dailyDrawdownPct: Number(e.target.value) || 0 }))}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Max DD %</Label>
                <Input
                  type="number"
                  value={form.maxDrawdownPct}
                  onChange={(e) => setForm((f) => ({ ...f, maxDrawdownPct: Number(e.target.value) || 0 }))}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Consistency Cap %</Label>
                <Input
                  type="number"
                  value={form.consistencyCapPct}
                  onChange={(e) => setForm((f) => ({ ...f, consistencyCapPct: Number(e.target.value) || 0 }))}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="space-y-1">
                <Label className="text-xs">Min Trading Days</Label>
                <Input
                  type="number"
                  value={form.minTradingDays}
                  onChange={(e) => setForm((f) => ({ ...f, minTradingDays: Number(e.target.value) || 0 }))}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Max Days (0 = Unl)</Label>
                <Input
                  type="number"
                  value={form.maxCalendarDays}
                  onChange={(e) => setForm((f) => ({ ...f, maxCalendarDays: Number(e.target.value) || 0 }))}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Leverage</Label>
                <Select
                  value={form.leverage}
                  onValueChange={(v) => setForm((f) => ({ ...f, leverage: v }))}
                >
                  <SelectTrigger className="text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1:30">1:30</SelectItem>
                    <SelectItem value="1:50">1:50</SelectItem>
                    <SelectItem value="1:100">1:100</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Profit Split %</Label>
                <Input
                  type="number"
                  value={form.profitSplitPct}
                  onChange={(e) => setForm((f) => ({ ...f, profitSplitPct: Number(e.target.value) || 0 }))}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label className="text-xs">Broker Group Mapping</Label>
                <Input
                  className="font-mono text-xs"
                  value={form.brokerGroup}
                  onChange={(e) => setForm((f) => ({ ...f, brokerGroup: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Platform</Label>
                <Select
                  value={form.platform}
                  onValueChange={(v) => setForm((f) => ({ ...f, platform: v }))}
                >
                  <SelectTrigger className="text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="MT5">MT5</SelectItem>
                    <SelectItem value="cTrader">cTrader</SelectItem>
                    <SelectItem value="TradeLocker">TradeLocker</SelectItem>
                    <SelectItem value="DXTrade">DXTrade</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Transition Mode</Label>
                <Select
                  value={form.transitionMode}
                  onValueChange={(v) =>
                    setForm((f) => ({ ...f, transitionMode: v as PhaseTransitionMode }))
                  }
                >
                  <SelectTrigger className="text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto_on_target">Auto Promote</SelectItem>
                    <SelectItem value="manual_review">Manual Review</SelectItem>
                    <SelectItem value="kyc_gated">KYC Gated</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex items-center justify-between rounded-lg border px-3 py-2 text-xs">
                <span>Require Flat Positions on Promotion</span>
                <Switch
                  checked={form.requireFlatPositions}
                  onCheckedChange={(c) => setForm((f) => ({ ...f, requireFlatPositions: c }))}
                />
              </div>
              <div className="flex items-center justify-between rounded-lg border px-3 py-2 text-xs">
                <span>KYC Required on Stage Entry</span>
                <Switch
                  checked={form.kycRequiredOnEntry}
                  onCheckedChange={(c) => setForm((f) => ({ ...f, kycRequiredOnEntry: c }))}
                />
              </div>
            </div>

            {formErrors.length > 0 && form.name.length > 0 ? (
              <p className="text-xs font-medium text-destructive">{formErrors[0]}</p>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button onClick={handleSubmitForm}>{editingId ? "Save Phase" : "Create Phase"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Safe Delete & Migrate Dialog */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Delete Phase &amp; Migrate Traders</DialogTitle>
            <DialogDescription>
              {deleteTarget ? `${deleteTarget.programName} · ${deleteTarget.name}` : ""}
            </DialogDescription>
          </DialogHeader>
          {deleteTarget ? (
            <div className="space-y-4 text-xs">
              <div className="rounded-lg border bg-muted/30 p-3">
                <p>
                  Active traders to migrate:{" "}
                  <strong className="font-mono">{deleteTarget.totalActiveTraders.toLocaleString()}</strong>
                </p>
              </div>
              {!deleteEligibility.canDelete ? (
                <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-destructive">
                  {deleteEligibility.blockReason}
                </div>
              ) : (
                <>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Destination Phase</Label>
                    <Select value={migrationTargetId} onValueChange={setMigrationTargetId}>
                      <SelectTrigger className="text-xs">
                        <SelectValue placeholder="Choose migration target..." />
                      </SelectTrigger>
                      <SelectContent>
                        {deleteEligibility.targets.map((t) => (
                          <SelectItem key={t.id} value={t.id} className="text-xs">
                            {t.programName} · {t.name} ({STAGE_LABELS[t.stageType]})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Audit Reason (min 8 chars)</Label>
                    <Textarea
                      rows={2}
                      value={migrationReason}
                      onChange={(e) => setMigrationReason(e.target.value)}
                      placeholder="Explain why this stage is being removed and where traders are moving..."
                    />
                  </div>
                </>
              )}
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button
              variant="destructive"
              disabled={!deleteEligibility.canDelete}
              onClick={handleConfirmDelete}
            >
              Delete &amp; Migrate
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Bulk Edit Selected Phases Dialog */}
      <Dialog open={bulkOpen} onOpenChange={setBulkOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Bulk Edit {selection.count} Phase(s)</DialogTitle>
            <DialogDescription>
              Leave any field blank to keep each phase&apos;s current value unchanged.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Daily DD %</Label>
                <Input
                  type="number"
                  placeholder="Keep current"
                  value={bulkForm.dailyDrawdownPct}
                  onChange={(e) => setBulkForm((b) => ({ ...b, dailyDrawdownPct: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Max DD %</Label>
                <Input
                  type="number"
                  placeholder="Keep current"
                  value={bulkForm.maxDrawdownPct}
                  onChange={(e) => setBulkForm((b) => ({ ...b, maxDrawdownPct: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Min Trading Days</Label>
                <Input
                  type="number"
                  placeholder="Keep current"
                  value={bulkForm.minTradingDays}
                  onChange={(e) => setBulkForm((b) => ({ ...b, minTradingDays: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Leverage</Label>
                <Select
                  value={bulkForm.leverage}
                  onValueChange={(v) => setBulkForm((b) => ({ ...b, leverage: v }))}
                >
                  <SelectTrigger className="text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="keep">Keep current</SelectItem>
                    <SelectItem value="1:30">1:30</SelectItem>
                    <SelectItem value="1:50">1:50</SelectItem>
                    <SelectItem value="1:100">1:100</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Audit Reason (min 8 chars)</Label>
              <Textarea
                rows={2}
                value={bulkForm.reason}
                onChange={(e) => setBulkForm((b) => ({ ...b, reason: e.target.value }))}
                placeholder="Reason for bulk phase rule update..."
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBulkOpen(false)}>Cancel</Button>
            <Button onClick={handleConfirmBulkEdit}>Apply Bulk Update</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Inspector & Migration Ledger Dialog */}
      <Dialog open={Boolean(inspectTarget)} onOpenChange={(o) => !o && setInspectTarget(null)}>
        <DialogContent className="max-w-xl">
          {inspectTarget ? (
            <>
              <DialogHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <DialogTitle>{inspectTarget.name}</DialogTitle>
                  <StatusBadge tone={stageTone(inspectTarget.stageType)}>
                    {STAGE_LABELS[inspectTarget.stageType]}
                  </StatusBadge>
                </div>
                <DialogDescription>{inspectTarget.programName} · Stage #{inspectTarget.order}</DialogDescription>
              </DialogHeader>
              <Tabs defaultValue="spec">
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="spec">Stage Specification</TabsTrigger>
                  <TabsTrigger value="migrations">Migration Log ({store.migrationLog.length})</TabsTrigger>
                </TabsList>
                <TabsContent value="spec" className="space-y-3 pt-3 text-xs">
                  <div className="grid grid-cols-2 gap-3 rounded-lg border p-3">
                    <div>
                      <p className="text-muted-foreground">Profit Target</p>
                      <p className="font-mono font-bold">{inspectTarget.stageType === "funded" ? "None (Funded)" : `${inspectTarget.profitTargetPct}%`}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Daily / Max Drawdown</p>
                      <p className="font-mono font-bold">{inspectTarget.dailyDrawdownPct}% / {inspectTarget.maxDrawdownPct}%</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Broker Group</p>
                      <p className="font-mono font-semibold">{inspectTarget.brokerGroup}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Transition Mode</p>
                      <p className="font-semibold">{TRANSITION_LABELS[inspectTarget.transitionMode]}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Active Traders</p>
                      <p className="font-mono font-bold">{inspectTarget.totalActiveTraders.toLocaleString()}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Avg Days to Pass</p>
                      <p className="font-mono font-bold">{inspectTarget.avgDaysToPass || "—"}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" onClick={() => { setInspectTarget(null); navigate("phase-detail"); }}>
                      <Activity className="mr-1.5 h-3.5 w-3.5" />
                      Open Phase Detail
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => { setInspectTarget(null); handleOpenEdit(inspectTarget); }} disabled={!canUpdate}>
                      <Edit3 className="mr-1.5 h-3.5 w-3.5" />
                      Edit Stage
                    </Button>
                  </div>
                </TabsContent>
                <TabsContent value="migrations" className="pt-3 text-xs">
                  {store.migrationLog.length === 0 ? (
                    <p className="rounded-lg border border-dashed p-6 text-center text-muted-foreground">
                      No phase deletions or trader migrations recorded in this session.
                    </p>
                  ) : (
                    <div className="divide-y rounded-lg border">
                      {store.migrationLog.map((m) => (
                        <div key={m.id} className="space-y-0.5 p-3">
                          <p className="font-semibold">
                            {m.deletedPhaseName} → {m.targetPhaseName} ({m.migratedTraders.toLocaleString()} traders)
                          </p>
                          <p className="text-muted-foreground">{m.actor} · {new Date(m.at).toLocaleString()}</p>
                          <p className="italic">“{m.reason}”</p>
                        </div>
                      ))}
                    </div>
                  )}
                </TabsContent>
              </Tabs>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </Page>
  );
}
