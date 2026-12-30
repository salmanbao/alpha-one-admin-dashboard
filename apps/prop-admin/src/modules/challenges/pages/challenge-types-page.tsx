"use client";

import * as React from "react";
import {
  Activity,
  Archive,
  ArrowDown,
  ArrowUp,
  Columns2,
  Copy,
  DollarSign,
  Download,
  Edit3,
  Eye,
  EyeOff,
  Layers,
  Lock,
  PauseCircle,
  PlayCircle,
  Plus,
  Rocket,
  RotateCcw,
  Search,
  Star,
  TrendingUp,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { BulkActionsBar, useRowSelection } from "@/components/platform/selection";
import { useDetailOverlay } from "@/components/platform/detail-overlay";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import { usePublishedChallengeTemplates } from "@/modules/challenges/challenge-templates-store";
import {
  CATALOG_PLATFORMS,
  CATEGORY_LABELS,
  DRAWDOWN_LABELS,
  SEED_CHALLENGE_TYPES,
  STATUS_LABELS,
  buildChallengeTypesCsvRows,
  buildUnifiedChallengeTypes,
  computeChallengeTypesKpis,
  computeLifecycleBlastRadius,
  filterAndSortChallengeTypes,
  validateLifecycleReason,
  validateQuickCreateType,
  type ChallengeTypeCategory,
  type ChallengeTypeStatus,
  type ChallengeTypesFilter,
  type DrawdownModelKey,
  type EnrichedChallengeType,
  type QuickCreateTypeInput,
} from "@/modules/challenges/challenge-types-logic";
import {
  bulkTransitionChallengeTypeStatus,
  createCustomChallengeType,
  duplicateChallengeType,
  swapChallengeTypeOrder,
  toggleFeaturedChallengeType,
  transitionChallengeTypeStatus,
  updateChallengeTypeMeta,
  useChallengeTypesOpsState,
} from "@/modules/challenges/challenge-types-ops-store";

function statusTone(status: ChallengeTypeStatus): "success" | "warning" | "info" | "muted" | "danger" {
  switch (status) {
    case "published":
      return "success";
    case "paused":
      return "warning";
    case "unlisted":
      return "info";
    case "archived":
      return "danger";
    case "draft":
    default:
      return "muted";
  }
}

function defaultQuickCreate(): QuickCreateTypeInput {
  return {
    name: "",
    tagline: "",
    category: "2-step",
    drawdownModel: "static",
    phasesCount: 2,
    minSize: 10000,
    maxSize: 100000,
    entryFeeUsd: 99,
    fundedSplitPct: 80,
    targetPct: 8,
    dailyLossPct: 5,
    maxDrawdownPct: 10,
    feeRefundable: true,
    scalingEnabled: true,
    platforms: ["MT5", "cTrader"],
    initialStatus: "draft",
  };
}

interface PendingTransition {
  mode: "single" | "bulk";
  action: "pause" | "unlist" | "archive";
  toStatus: ChallengeTypeStatus;
  items: EnrichedChallengeType[];
}

export function ChallengeTypesPage() {
  const { navigate, user, runtime } = usePlatform();
  const { openPanel } = useDetailOverlay();
  const tenantId = runtime.tenant?.id ?? "tenant-alpha";

  const canCreate = hasPermission(user, "challenge.create");
  const canUpdate = hasPermission(user, "challenge.update");
  const canDelete = hasPermission(user, "challenge.delete");

  const ops = useChallengeTypesOpsState();
  const wizardTemplates = usePublishedChallengeTemplates();
  const liveChallenges = React.useMemo(() => getTenantChallenges(tenantId), [tenantId]);

  const [filter, setFilter] = React.useState<ChallengeTypesFilter>({
    search: "",
    status: "all",
    category: "all",
    drawdownModel: "all",
    sortBy: "order",
  });

  const [createOpen, setCreateOpen] = React.useState(false);
  const [createForm, setCreateForm] = React.useState<QuickCreateTypeInput>(defaultQuickCreate);
  const [editTarget, setEditTarget] = React.useState<EnrichedChallengeType | null>(null);
  const [editForm, setEditForm] = React.useState({
    name: "",
    tagline: "",
    fundedSplitPct: 80,
    feeRefundable: true,
    scalingEnabled: true,
  });

  const [inspectTarget, setInspectTarget] = React.useState<EnrichedChallengeType | null>(null);
  const [compareOpen, setCompareOpen] = React.useState(false);
  const [pendingTransition, setPendingTransition] = React.useState<PendingTransition | null>(null);
  const [transitionReason, setTransitionReason] = React.useState("");

  const unifiedTypes = React.useMemo(
    () =>
      buildUnifiedChallengeTypes(
        SEED_CHALLENGE_TYPES,
        wizardTemplates,
        ops.customTypes,
        ops.overridesById,
        liveChallenges,
      ),
    [wizardTemplates, ops.customTypes, ops.overridesById, liveChallenges],
  );

  const kpis = React.useMemo(() => computeChallengeTypesKpis(unifiedTypes), [unifiedTypes]);
  const visibleRows = React.useMemo(
    () => filterAndSortChallengeTypes(unifiedTypes, filter),
    [unifiedTypes, filter],
  );
  const visibleIds = React.useMemo(() => visibleRows.map((r) => r.id), [visibleRows]);
  const selection = useRowSelection("challenge-types", visibleIds);

  const selectedRecords = React.useMemo(
    () => unifiedTypes.filter((r) => selection.selectedIds.has(r.id)),
    [unifiedTypes, selection.selectedIds],
  );

  const compareRecords = React.useMemo(() => {
    if (selectedRecords.length >= 2) return selectedRecords.slice(0, 3);
    return unifiedTypes.filter((r) => r.status !== "archived").slice(0, 3);
  }, [selectedRecords, unifiedTypes]);

  const nextOrder = React.useMemo(
    () => Math.max(0, ...unifiedTypes.map((r) => r.displayOrder)) + 1,
    [unifiedTypes],
  );

  const createErrors = React.useMemo(
    () =>
      validateQuickCreateType(
        createForm,
        unifiedTypes.map((r) => r.name),
      ),
    [createForm, unifiedTypes],
  );

  const actor = user?.name || "Admin";

  const handleOpenCreate = () => {
    setCreateForm(defaultQuickCreate());
    setCreateOpen(true);
  };

  const handleSubmitCreate = () => {
    if (!canCreate) return;
    if (createErrors.length > 0) {
      toast({
        title: "Cannot create challenge type",
        description: createErrors[0],
        variant: "destructive",
      });
      return;
    }
    const created = createCustomChallengeType(createForm, actor, nextOrder);
    setCreateOpen(false);
    toast({
      title: "Challenge type created",
      description: `"${created.name}" saved as ${STATUS_LABELS[created.status]}.`,
    });
  };

  const handleOpenEditMeta = (row: EnrichedChallengeType) => {
    setEditTarget(row);
    setEditForm({
      name: row.name,
      tagline: row.tagline,
      fundedSplitPct: row.fundedSplitPct,
      feeRefundable: row.feeRefundable,
      scalingEnabled: row.scalingEnabled,
    });
  };

  const handleSaveEditMeta = () => {
    if (!editTarget || !canUpdate) return;
    if (!editForm.name.trim()) {
      toast({ title: "Program name is required", variant: "destructive" });
      return;
    }
    updateChallengeTypeMeta(
      editTarget.id,
      editTarget.name,
      {
        name: editForm.name.trim(),
        tagline: editForm.tagline.trim(),
        fundedSplitPct: Math.min(100, Math.max(0, editForm.fundedSplitPct)),
        feeRefundable: editForm.feeRefundable,
        scalingEnabled: editForm.scalingEnabled,
      },
      actor,
    );
    setEditTarget(null);
    toast({ title: "Program updated", description: `Saved metadata for "${editForm.name.trim()}".` });
  };

  const requestTransition = (
    items: EnrichedChallengeType[],
    action: "pause" | "unlist" | "archive",
    mode: "single" | "bulk",
  ) => {
    const toStatus: ChallengeTypeStatus =
      action === "pause" ? "paused" : action === "unlist" ? "unlisted" : "archived";
    setTransitionReason("");
    setPendingTransition({ mode, action, toStatus, items });
  };

  const handleConfirmTransition = () => {
    if (!pendingTransition) return;
    const reasonErr = validateLifecycleReason(transitionReason);
    if (reasonErr) {
      toast({ title: "Audit reason required", description: reasonErr, variant: "destructive" });
      return;
    }
    const reason = transitionReason.trim();
    if (pendingTransition.mode === "single") {
      const target = pendingTransition.items[0];
      transitionChallengeTypeStatus(
        target.id,
        target.name,
        target.status,
        pendingTransition.toStatus,
        reason,
        actor,
      );
      toast({
        title: `${target.name} ${pendingTransition.toStatus}`,
        description: `Reason recorded in audit trail. Existing evaluations remain unaffected.`,
      });
    } else {
      bulkTransitionChallengeTypeStatus(
        pendingTransition.items.map((i) => ({ id: i.id, name: i.name, status: i.status })),
        pendingTransition.toStatus,
        reason,
        actor,
      );
      selection.clear();
      toast({
        title: `Updated ${pendingTransition.items.length} challenge type(s)`,
        description: `Transitioned to ${STATUS_LABELS[pendingTransition.toStatus]}.`,
      });
    }
    setPendingTransition(null);
    setTransitionReason("");
  };

  const handlePublishInstant = (row: EnrichedChallengeType) => {
    if (!canUpdate) return;
    transitionChallengeTypeStatus(
      row.id,
      row.name,
      row.status,
      "published",
      "Published from Challenge Types catalog",
      actor,
    );
    toast({
      title: `${row.name} published`,
      description: "Now visible and purchasable in the catalog.",
    });
  };

  const handleDuplicate = (row: EnrichedChallengeType) => {
    if (!canCreate) return;
    const copy = duplicateChallengeType(row, actor, nextOrder);
    toast({
      title: "Program duplicated",
      description: `"${copy.name}" created as a draft.`,
    });
  };

  const handleExportCsv = () => {
    const csvRows = buildChallengeTypesCsvRows(visibleRows);
    exportToCsv("challenge-types-catalog.csv", csvRows);
    toast({ title: "Exported catalog CSV", description: `${visibleRows.length} program(s) exported.` });
  };

  const toggleCreatePlatform = (plat: string) => {
    setCreateForm((prev) => ({
      ...prev,
      platforms: prev.platforms.includes(plat)
        ? prev.platforms.filter((p) => p !== plat)
        : [...prev.platforms, plat],
    }));
  };

  const pendingBlastSummary = React.useMemo(() => {
    if (!pendingTransition) return null;
    const totals = pendingTransition.items.reduce(
      (acc, item) => {
        const b = computeLifecycleBlastRadius(item, pendingTransition.action);
        return {
          sold: acc.sold + b.sold30dImpacted,
          rev: acc.rev + b.revenue30dAtRiskUsd,
          active: acc.active + b.activeEvalsGrandfathered,
          cap: acc.cap + b.capitalExposureUsd,
          high: acc.high || b.severity === "high",
          med: acc.med || b.severity === "medium",
        };
      },
      { sold: 0, rev: 0, active: 0, cap: 0, high: false, med: false },
    );
    return {
      ...totals,
      severity: totals.high ? "high" : totals.med ? "medium" : "low",
    };
  }, [pendingTransition]);

  const statusTabs: { key: "all" | ChallengeTypeStatus; label: string; count: number }[] = [
    { key: "all", label: "All Active", count: kpis.totalCount - kpis.archivedCount },
    { key: "published", label: "Published", count: kpis.publishedCount },
    { key: "paused", label: "Paused", count: kpis.pausedCount },
    { key: "unlisted", label: "Unlisted", count: kpis.unlistedCount },
    { key: "draft", label: "Draft", count: kpis.draftCount },
    { key: "archived", label: "Archived", count: kpis.archivedCount },
  ];

  const inspectHistory = React.useMemo(
    () =>
      inspectTarget
        ? ops.history.filter((h) => h.typeId === inspectTarget.id)
        : [],
    [inspectTarget, ops.history],
  );

  return (
    <Page>
      <PageHeader
        title="Challenge Types"
        description="Manage reusable evaluation & instant-funded templates, lifecycle visibility, ordering, and catalog economics."
        icon={Layers}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={handleExportCsv}>
              <Download className="mr-1.5 h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button variant="outline" size="sm" onClick={() => setCompareOpen(true)}>
              <Columns2 className="mr-1.5 h-3.5 w-3.5" />
              Compare ({compareRecords.length})
            </Button>
            <Button variant="outline" size="sm" disabled={!canCreate} onClick={handleOpenCreate}>
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              Quick Create
            </Button>
            <Button size="sm" disabled={!canCreate} onClick={() => navigate("challenge-wizard")}>
              <Rocket className="mr-1.5 h-3.5 w-3.5" />
              7-Step Wizard
            </Button>
          </>
        }
      />

      <PageContent className="space-y-6">
        {!canCreate && !canUpdate ? (
          <div className="flex items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-300">
            <Lock className="h-4 w-4 shrink-0" />
            <span>
              <strong>Read-only view:</strong> Your role lacks <code>challenge.create</code> and{" "}
              <code>challenge.update</code> permissions.
            </span>
          </div>
        ) : null}

        {/* Portfolio KPI Strip */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            label="Published Programs"
            value={kpis.publishedCount}
            deltaLabel={`${kpis.pausedCount} paused · ${kpis.unlistedCount} unlisted · ${kpis.draftCount} draft · ${kpis.archivedCount} archived`}
            icon={Layers}
            tone="positive"
          />
          <MetricCard
            label="30d Fee Revenue"
            value={formatCurrency(kpis.revenue30dUsd)}
            deltaLabel={`${kpis.sold30d.toLocaleString()} seats · avg ${formatCurrency(kpis.avgTicketUsd)} paid`}
            icon={DollarSign}
            tone="info"
          />
          <MetricCard
            label="Active Evaluations"
            value={kpis.totalActiveEvals.toLocaleString()}
            deltaLabel={`${formatCurrency(kpis.activeCapitalExposureUsd)} active capital`}
            icon={Activity}
            tone="default"
          />
          <MetricCard
            label="Blended Pass Rate"
            value={`${kpis.blendedPassRatePct}%`}
            deltaLabel="Weighted across evaluation programs"
            icon={TrendingUp}
            tone={kpis.blendedPassRatePct > 20 ? "warning" : "positive"}
          />
        </div>

        {/* Status Tabs + Search & Filters */}
        <Card>
          <CardContent className="space-y-4 p-4">
            <div className="flex flex-wrap gap-2">
              {statusTabs.map((tab) => {
                const active = filter.status === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setFilter((f) => ({ ...f, status: tab.key }))}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                      active
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    {tab.label}
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0 text-[10px] font-semibold",
                        active ? "bg-primary-foreground/20 text-primary-foreground" : "bg-muted text-foreground",
                      )}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
              <div className="relative md:col-span-5">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  value={filter.search}
                  onChange={(e) => setFilter((f) => ({ ...f, search: e.target.value }))}
                  placeholder="Search name, rule summary, platform, slug..."
                  className="pl-8 text-xs"
                />
              </div>
              <div className="md:col-span-2">
                <Select
                  value={filter.category}
                  onValueChange={(v) =>
                    setFilter((f) => ({ ...f, category: v as ChallengeTypesFilter["category"] }))
                  }
                >
                  <SelectTrigger className="text-xs">
                    <SelectValue placeholder="All Models" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Models</SelectItem>
                    {Object.entries(CATEGORY_LABELS).map(([k, lbl]) => (
                      <SelectItem key={k} value={k}>
                        {lbl}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="md:col-span-3">
                <Select
                  value={filter.drawdownModel}
                  onValueChange={(v) =>
                    setFilter((f) => ({ ...f, drawdownModel: v as ChallengeTypesFilter["drawdownModel"] }))
                  }
                >
                  <SelectTrigger className="text-xs">
                    <SelectValue placeholder="All Drawdown" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Drawdown Models</SelectItem>
                    {Object.entries(DRAWDOWN_LABELS).map(([k, lbl]) => (
                      <SelectItem key={k} value={k}>
                        {lbl}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="md:col-span-2">
                <Select
                  value={filter.sortBy}
                  onValueChange={(v) =>
                    setFilter((f) => ({ ...f, sortBy: v as ChallengeTypesFilter["sortBy"] }))
                  }
                >
                  <SelectTrigger className="text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="order">Display Order</SelectItem>
                    <SelectItem value="revenue">30d Revenue</SelectItem>
                    <SelectItem value="sold">30d Sold</SelectItem>
                    <SelectItem value="active">Active Evals</SelectItem>
                    <SelectItem value="passRate">Pass Rate</SelectItem>
                    <SelectItem value="name">Name (A–Z)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Bulk Actions Bar */}
        {selection.count > 0 ? (
          <BulkActionsBar
            count={selection.count}
            total={visibleRows.length}
            onClear={selection.clear}
          >
            <Button
              size="sm"
              variant="outline"
              disabled={!canUpdate}
              onClick={() => {
                bulkTransitionChallengeTypeStatus(
                  selectedRecords.map((r) => ({ id: r.id, name: r.name, status: r.status })),
                  "published",
                  "Bulk published from Challenge Types catalog",
                  actor,
                );
                selection.clear();
                toast({ title: `Published ${selectedRecords.length} challenge type(s)` });
              }}
            >
              <PlayCircle className="mr-1.5 h-3.5 w-3.5" />
              Publish
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!canUpdate}
              onClick={() => requestTransition(selectedRecords, "pause", "bulk")}
            >
              <PauseCircle className="mr-1.5 h-3.5 w-3.5" />
              Pause
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!canDelete}
              onClick={() => requestTransition(selectedRecords, "archive", "bulk")}
            >
              <Archive className="mr-1.5 h-3.5 w-3.5" />
              Archive
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={selectedRecords.length < 2}
              onClick={() => setCompareOpen(true)}
            >
              <Columns2 className="mr-1.5 h-3.5 w-3.5" />
              Compare ({Math.min(3, selectedRecords.length)})
            </Button>
          </BulkActionsBar>
        ) : null}

        {/* Catalog Table */}
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="w-10 px-3 py-3 text-center">
                    <Checkbox
                      checked={selection.isAllSelected(visibleIds) && visibleIds.length > 0}
                      onCheckedChange={() => selection.toggleAll(visibleIds)}
                      aria-label="Select all visible challenge types"
                    />
                  </th>
                  <th className="px-2 py-3 text-center">Order</th>
                  <th className="px-3 py-3 text-left">Program</th>
                  <th className="px-3 py-3 text-left">Model &amp; Rules</th>
                  <th className="px-3 py-3 text-left">Tiers &amp; Pricing</th>
                  <th className="px-3 py-3 text-right">30d Sales</th>
                  <th className="px-3 py-3 text-right">Active Evals</th>
                  <th className="px-3 py-3 text-left">Status</th>
                  <th className="px-3 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {visibleRows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-10 text-center text-sm text-muted-foreground">
                      No challenge types match your current filters.
                    </td>
                  </tr>
                ) : (
                  visibleRows.map((row, idx) => (
                    <tr
                      key={row.id}
                      className="cursor-pointer transition-colors hover:bg-muted/30"
                      onClick={() => setInspectTarget(row)}
                    >
                      <td
                        className="px-3 py-3 text-center"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Checkbox
                          checked={selection.isSelected(row.id)}
                          onCheckedChange={() => selection.toggle(row.id)}
                          aria-label={`Select ${row.name}`}
                        />
                      </td>
                      <td
                        className="px-2 py-3 text-center"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex flex-col items-center gap-0.5">
                          {filter.sortBy === "order" && canUpdate ? (
                            <div className="flex items-center gap-0.5">
                              <button
                                type="button"
                                aria-label={`Move ${row.name} up`}
                                disabled={idx === 0}
                                className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30"
                                onClick={() => {
                                  const prev = visibleRows[idx - 1];
                                  swapChallengeTypeOrder(row.id, row.displayOrder, prev.id, prev.displayOrder, actor);
                                }}
                              >
                                <ArrowUp className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Move ${row.name} down`}
                                disabled={idx === visibleRows.length - 1}
                                className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30"
                                onClick={() => {
                                  const next = visibleRows[idx + 1];
                                  swapChallengeTypeOrder(row.id, row.displayOrder, next.id, next.displayOrder, actor);
                                }}
                              >
                                <ArrowDown className="h-3 w-3" />
                              </button>
                            </div>
                          ) : (
                            <span className="font-mono text-[11px] text-muted-foreground">#{row.displayOrder}</span>
                          )}
                          <button
                            type="button"
                            disabled={!canUpdate}
                            aria-label={row.featured ? `Unfeature ${row.name}` : `Feature ${row.name}`}
                            onClick={() => toggleFeaturedChallengeType(row.id, row.name, !row.featured, actor)}
                            className="rounded p-0.5 hover:bg-muted disabled:opacity-40"
                          >
                            <Star
                              className={cn(
                                "h-3.5 w-3.5",
                                row.featured ? "fill-amber-400 text-amber-500" : "text-muted-foreground/50",
                              )}
                            />
                          </button>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-foreground">{row.name}</span>
                          {row.source === "wizard" ? (
                            <Badge variant="outline" className="text-[10px]">Wizard</Badge>
                          ) : row.source === "custom" ? (
                            <Badge variant="secondary" className="text-[10px]">Custom</Badge>
                          ) : null}
                          {row.featured ? (
                            <Badge className="bg-amber-500/15 text-[10px] text-amber-700 hover:bg-amber-500/20 dark:text-amber-300">
                              Featured
                            </Badge>
                          ) : null}
                        </div>
                        <p className="mt-0.5 max-w-[260px] truncate text-xs text-muted-foreground">
                          {row.tagline}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap items-center gap-1">
                          <Badge variant="outline" className="text-[10px]">
                            {CATEGORY_LABELS[row.category]}
                          </Badge>
                          <Badge variant="secondary" className="text-[10px]">
                            {DRAWDOWN_LABELS[row.drawdownModel]}
                          </Badge>
                        </div>
                        <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                          {row.phaseSummary}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-xs">
                        <p className="font-medium text-foreground">
                          ${Math.round(row.minSizeUsd / 1000)}K–${Math.round(row.maxSizeUsd / 1000)}K ({row.sizes.length})
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {row.maxFeeUsd === 0
                            ? "Free"
                            : `${formatCurrency(row.minFeeUsd)}–${formatCurrency(row.maxFeeUsd)}`}{" "}
                          · {row.fundedSplitPct}% split{row.feeRefundable ? " · Refund" : ""}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-right">
                        <p className="font-mono text-xs font-semibold text-foreground">
                          {row.sold30d.toLocaleString()}
                        </p>
                        <p className="font-mono text-[11px] text-muted-foreground">
                          {row.revenue30dUsd === 0 ? "$0" : formatCurrency(row.revenue30dUsd)}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-right">
                        <p className="font-mono text-xs font-semibold text-foreground">
                          {row.totalActiveEvals.toLocaleString()}
                        </p>
                        <p className="font-mono text-[11px] text-muted-foreground">
                          Pass {row.passRatePct}%
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <StatusBadge tone={statusTone(row.status)}>
                          {STATUS_LABELS[row.status]}
                        </StatusBadge>
                      </td>
                      <td
                        className="px-3 py-3 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7"
                            title="Inspect program"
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
                            title="Edit metadata"
                            aria-label={`Edit ${row.name}`}
                            onClick={() => handleOpenEditMeta(row)}
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </Button>
                          {row.status === "published" ? (
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7 text-amber-600 hover:text-amber-700"
                              disabled={!canUpdate}
                              title="Pause sales"
                              aria-label={`Pause ${row.name}`}
                              onClick={() => requestTransition([row], "pause", "single")}
                            >
                              <PauseCircle className="h-3.5 w-3.5" />
                            </Button>
                          ) : row.status !== "archived" ? (
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7 text-emerald-600 hover:text-emerald-700"
                              disabled={!canUpdate}
                              title="Publish to catalog"
                              aria-label={`Publish ${row.name}`}
                              onClick={() => handlePublishInstant(row)}
                            >
                              <PlayCircle className="h-3.5 w-3.5" />
                            </Button>
                          ) : (
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7 text-emerald-600 hover:text-emerald-700"
                              disabled={!canUpdate}
                              title="Restore as draft"
                              aria-label={`Restore ${row.name}`}
                              onClick={() => {
                                transitionChallengeTypeStatus(
                                  row.id,
                                  row.name,
                                  row.status,
                                  "draft",
                                  "Restored from archive",
                                  actor,
                                );
                                toast({ title: `Restored ${row.name}`, description: "Returned to Draft status." });
                              }}
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {row.status === "published" ? (
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7"
                              disabled={!canUpdate}
                              title="Unlist from marketplace"
                              aria-label={`Unlist ${row.name}`}
                              onClick={() => requestTransition([row], "unlist", "single")}
                            >
                              <EyeOff className="h-3.5 w-3.5" />
                            </Button>
                          ) : null}
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7"
                            disabled={!canCreate}
                            title="Duplicate as draft"
                            aria-label={`Duplicate ${row.name}`}
                            onClick={() => handleDuplicate(row)}
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </Button>
                          {row.status !== "archived" ? (
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7 text-muted-foreground hover:text-destructive"
                              disabled={!canDelete}
                              title="Archive program"
                              aria-label={`Archive ${row.name}`}
                              onClick={() => requestTransition([row], "archive", "single")}
                            >
                              <Archive className="h-3.5 w-3.5" />
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </PageContent>

      {/* Quick Create Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Quick Create Challenge Type</DialogTitle>
            <DialogDescription>
              Create a reusable challenge template immediately. Use the 7-Step Wizard for full actuarial modeling and add-on configuration.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="ct-new-name" className="text-xs">Program Name</Label>
                <Input
                  id="ct-new-name"
                  placeholder="e.g., 2-Step Swing Pro"
                  value={createForm.name}
                  onChange={(e) => setCreateForm((f) => ({ ...f, name: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ct-new-cat" className="text-xs">Category</Label>
                <Select
                  value={createForm.category}
                  onValueChange={(v) => {
                    const cat = v as ChallengeTypeCategory;
                    setCreateForm((f) => ({
                      ...f,
                      category: cat,
                      phasesCount:
                        cat === "instant" ? 0 : cat === "2-step" ? 2 : cat === "3-step" ? 3 : 1,
                    }));
                  }}
                >
                  <SelectTrigger id="ct-new-cat">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(CATEGORY_LABELS).map(([k, lbl]) => (
                      <SelectItem key={k} value={k}>
                        {lbl}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="ct-new-tag" className="text-xs">Short Description</Label>
              <Input
                id="ct-new-tag"
                placeholder="One-line summary shown in the catalog."
                value={createForm.tagline}
                onChange={(e) => setCreateForm((f) => ({ ...f, tagline: e.target.value }))}
              />
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="space-y-1">
                <Label className="text-xs">Min Size ($)</Label>
                <Input
                  type="number"
                  value={createForm.minSize}
                  onChange={(e) => setCreateForm((f) => ({ ...f, minSize: Number(e.target.value) || 0 }))}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Max Size ($)</Label>
                <Input
                  type="number"
                  value={createForm.maxSize}
                  onChange={(e) => setCreateForm((f) => ({ ...f, maxSize: Number(e.target.value) || 0 }))}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Base Fee ($)</Label>
                <Input
                  type="number"
                  value={createForm.entryFeeUsd}
                  onChange={(e) => setCreateForm((f) => ({ ...f, entryFeeUsd: Number(e.target.value) || 0 }))}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Split (%)</Label>
                <Input
                  type="number"
                  value={createForm.fundedSplitPct}
                  onChange={(e) => setCreateForm((f) => ({ ...f, fundedSplitPct: Number(e.target.value) || 0 }))}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="space-y-1">
                <Label className="text-xs">Drawdown Model</Label>
                <Select
                  value={createForm.drawdownModel}
                  onValueChange={(v) =>
                    setCreateForm((f) => ({ ...f, drawdownModel: v as DrawdownModelKey }))
                  }
                >
                  <SelectTrigger className="text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(DRAWDOWN_LABELS).map(([k, lbl]) => (
                      <SelectItem key={k} value={k}>
                        {lbl}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Target (%)</Label>
                <Input
                  type="number"
                  disabled={createForm.category === "instant"}
                  value={createForm.targetPct}
                  onChange={(e) => setCreateForm((f) => ({ ...f, targetPct: Number(e.target.value) || 0 }))}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Daily Loss (%)</Label>
                <Input
                  type="number"
                  value={createForm.dailyLossPct}
                  onChange={(e) => setCreateForm((f) => ({ ...f, dailyLossPct: Number(e.target.value) || 0 }))}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Max DD (%)</Label>
                <Input
                  type="number"
                  value={createForm.maxDrawdownPct}
                  onChange={(e) => setCreateForm((f) => ({ ...f, maxDrawdownPct: Number(e.target.value) || 0 }))}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Platforms</Label>
              <div className="flex flex-wrap gap-1.5">
                {CATALOG_PLATFORMS.map((plat) => {
                  const active = createForm.platforms.includes(plat);
                  return (
                    <button
                      key={plat}
                      type="button"
                      onClick={() => toggleCreatePlatform(plat)}
                      className={cn(
                        "rounded-full border px-2.5 py-1 text-xs font-medium",
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background text-muted-foreground hover:bg-muted",
                      )}
                    >
                      {plat}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="flex items-center justify-between rounded-lg border px-3 py-2 text-xs">
                <span>Refundable Fee</span>
                <Switch
                  checked={createForm.feeRefundable}
                  onCheckedChange={(checked) => setCreateForm((f) => ({ ...f, feeRefundable: checked }))}
                />
              </div>
              <div className="flex items-center justify-between rounded-lg border px-3 py-2 text-xs">
                <span>Scaling Plan</span>
                <Switch
                  checked={createForm.scalingEnabled}
                  onCheckedChange={(checked) => setCreateForm((f) => ({ ...f, scalingEnabled: checked }))}
                />
              </div>
              <Select
                value={createForm.initialStatus}
                onValueChange={(v) =>
                  setCreateForm((f) => ({ ...f, initialStatus: v as QuickCreateTypeInput["initialStatus"] }))
                }
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="draft">Save as Draft</SelectItem>
                  <SelectItem value="unlisted">Save as Unlisted</SelectItem>
                  <SelectItem value="published">Publish Immediately</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {createErrors.length > 0 && createForm.name.length > 0 ? (
              <p className="text-xs font-medium text-destructive">{createErrors[0]}</p>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button onClick={handleSubmitCreate}>Create Challenge Type</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Metadata Dialog */}
      <Dialog open={Boolean(editTarget)} onOpenChange={(o) => !o && setEditTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Program Metadata</DialogTitle>
            <DialogDescription>
              Updates display copy and headline funded terms. Use the Edit Panel for full phase rule versioning.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Name</Label>
              <Input
                value={editForm.name}
                onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Tagline</Label>
              <Textarea
                rows={2}
                value={editForm.tagline}
                onChange={(e) => setEditForm((f) => ({ ...f, tagline: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Default Funded Split (%)</Label>
              <Input
                type="number"
                min={0}
                max={100}
                value={editForm.fundedSplitPct}
                onChange={(e) =>
                  setEditForm((f) => ({ ...f, fundedSplitPct: Number(e.target.value) || 0 }))
                }
              />
            </div>
            <div className="flex items-center justify-between rounded-lg border px-3 py-2 text-xs">
              <span>Fee Refundable on 1st Payout</span>
              <Switch
                checked={editForm.feeRefundable}
                onCheckedChange={(c) => setEditForm((f) => ({ ...f, feeRefundable: c }))}
              />
            </div>
            <div className="flex items-center justify-between rounded-lg border px-3 py-2 text-xs">
              <span>Scaling Plan Enabled</span>
              <Switch
                checked={editForm.scalingEnabled}
                onCheckedChange={(c) => setEditForm((f) => ({ ...f, scalingEnabled: c }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditTarget(null)}>Cancel</Button>
            <Button onClick={handleSaveEditMeta}>Save Changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Blast-Radius Confirmation Dialog */}
      <Dialog
        open={Boolean(pendingTransition)}
        onOpenChange={(o) => {
          if (!o) {
            setPendingTransition(null);
            setTransitionReason("");
          }
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="capitalize">
              {pendingTransition?.action} {pendingTransition?.items.length === 1 ? pendingTransition.items[0].name : `${pendingTransition?.items.length ?? 0} Challenge Types`}?
            </DialogTitle>
            <DialogDescription>
              Review the operational blast radius before recording this lifecycle transition.
            </DialogDescription>
          </DialogHeader>

          {pendingBlastSummary ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 rounded-xl border bg-muted/30 p-3 text-xs">
                <div>
                  <p className="text-muted-foreground">30d Seats Impacted</p>
                  <p className="font-mono text-sm font-bold">{pendingBlastSummary.sold.toLocaleString()}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">30d Revenue at Risk</p>
                  <p className="font-mono text-sm font-bold">{formatCurrency(pendingBlastSummary.rev)}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Grandfathered Active Evals</p>
                  <p className="font-mono text-sm font-bold">{pendingBlastSummary.active.toLocaleString()}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Severity</p>
                  <StatusBadge
                    tone={
                      pendingBlastSummary.severity === "high"
                        ? "danger"
                        : pendingBlastSummary.severity === "medium"
                          ? "warning"
                          : "success"
                    }
                  >
                    {pendingBlastSummary.severity.toUpperCase()}
                  </StatusBadge>
                </div>
              </div>

              <p className="text-xs text-muted-foreground">
                Existing active evaluations are never revoked — traders continue to completion under grandfathered rules.
              </p>

              <div className="space-y-1.5">
                <Label htmlFor="ct-reason" className="text-xs font-semibold">
                  Audit Reason (required, min 8 chars)
                </Label>
                <Textarea
                  id="ct-reason"
                  rows={2}
                  value={transitionReason}
                  onChange={(e) => setTransitionReason(e.target.value)}
                  placeholder="Document why this program is being paused, unlisted, or archived..."
                />
              </div>
            </div>
          ) : null}

          <DialogFooter>
            <Button variant="outline" onClick={() => setPendingTransition(null)}>Cancel</Button>
            <Button
              variant={pendingTransition?.action === "archive" ? "destructive" : "default"}
              onClick={handleConfirmTransition}
            >
              Confirm {pendingTransition?.action}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Program Inspector Dialog */}
      <Dialog open={Boolean(inspectTarget)} onOpenChange={(o) => !o && setInspectTarget(null)}>
        <DialogContent className="max-w-2xl">
          {inspectTarget ? (
            <>
              <DialogHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <DialogTitle>{inspectTarget.name}</DialogTitle>
                  <StatusBadge tone={statusTone(inspectTarget.status)}>
                    {STATUS_LABELS[inspectTarget.status]}
                  </StatusBadge>
                </div>
                <DialogDescription>{inspectTarget.tagline}</DialogDescription>
              </DialogHeader>

              <Tabs defaultValue="tiers">
                <TabsList className="grid w-full grid-cols-3">
                  <TabsTrigger value="tiers">Overview &amp; Tiers</TabsTrigger>
                  <TabsTrigger value="rules">Rules &amp; Platforms</TabsTrigger>
                  <TabsTrigger value="history">Audit History ({inspectHistory.length})</TabsTrigger>
                </TabsList>

                <TabsContent value="tiers" className="space-y-4 pt-3">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-lg border p-2.5 text-xs">
                      <p className="text-muted-foreground">30d Revenue</p>
                      <p className="font-mono font-bold">{formatCurrency(inspectTarget.revenue30dUsd)}</p>
                    </div>
                    <div className="rounded-lg border p-2.5 text-xs">
                      <p className="text-muted-foreground">30d Sold</p>
                      <p className="font-mono font-bold">{inspectTarget.sold30d}</p>
                    </div>
                    <div className="rounded-lg border p-2.5 text-xs">
                      <p className="text-muted-foreground">Active Evals</p>
                      <p className="font-mono font-bold">{inspectTarget.totalActiveEvals.toLocaleString()}</p>
                    </div>
                    <div className="rounded-lg border p-2.5 text-xs">
                      <p className="text-muted-foreground">Pass Rate</p>
                      <p className="font-mono font-bold">{inspectTarget.passRatePct}%</p>
                    </div>
                  </div>
                  <div className="overflow-x-auto rounded-lg border">
                    <table className="w-full text-xs">
                      <thead className="bg-muted/50 uppercase text-muted-foreground">
                        <tr>
                          <th className="px-3 py-2 text-left">Account Size</th>
                          <th className="px-3 py-2 text-right">Entry Fee</th>
                          <th className="px-3 py-2 text-right">Fee / $10K</th>
                          <th className="px-3 py-2 text-right">Split %</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {inspectTarget.sizes.map((s) => (
                          <tr key={s.size}>
                            <td className="px-3 py-2 font-mono font-semibold">{formatCurrency(s.size)}</td>
                            <td className="px-3 py-2 text-right font-mono">{formatCurrency(s.feeUsd)}</td>
                            <td className="px-3 py-2 text-right font-mono">
                              {s.size > 0 ? formatCurrency((s.feeUsd / s.size) * 10000) : "$0"}
                            </td>
                            <td className="px-3 py-2 text-right font-mono">{s.splitPct}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </TabsContent>

                <TabsContent value="rules" className="space-y-3 pt-3 text-xs">
                  <div className="grid grid-cols-2 gap-3 rounded-lg border p-3">
                    <div>
                      <p className="text-muted-foreground">Model</p>
                      <p className="font-semibold">{CATEGORY_LABELS[inspectTarget.category]} ({inspectTarget.phasesCount} phases)</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Drawdown</p>
                      <p className="font-semibold">{DRAWDOWN_LABELS[inspectTarget.drawdownModel]} ({inspectTarget.drawdownBasis})</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Phase Rules</p>
                      <p className="font-mono font-semibold">{inspectTarget.phaseSummary}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Commercial Policy</p>
                      <p className="font-semibold">
                        {inspectTarget.feeRefundable ? "Refundable fee" : "Non-refundable"} ·{" "}
                        {inspectTarget.scalingEnabled ? "Scaling enabled" : "No scaling"}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {inspectTarget.platforms.map((p) => (
                      <Badge key={p} variant="outline">{p}</Badge>
                    ))}
                  </div>
                  {inspectTarget.lastActionReason ? (
                    <div className="rounded-lg border bg-muted/40 p-3">
                      <p className="font-semibold">Last Lifecycle Note</p>
                      <p className="text-muted-foreground">{inspectTarget.lastActionReason}</p>
                    </div>
                  ) : null}
                  <div className="flex flex-wrap gap-2 pt-2">
                    <Button size="sm" variant="outline" onClick={() => { setInspectTarget(null); openPanel("challenge-edit", { id: inspectTarget.name }); }}>
                      Open Edit Panel
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => { setInspectTarget(null); navigate("challenge-marketplace"); }}>
                      Marketplace
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => { setInspectTarget(null); navigate("challenge-commercial-policy"); }}>
                      Commercial Policy
                    </Button>
                  </div>
                </TabsContent>

                <TabsContent value="history" className="pt-3">
                  {inspectHistory.length === 0 ? (
                    <p className="rounded-lg border border-dashed p-6 text-center text-xs text-muted-foreground">
                      No session lifecycle changes recorded yet for this program.
                    </p>
                  ) : (
                    <div className="divide-y rounded-lg border text-xs">
                      {inspectHistory.map((h) => (
                        <div key={h.id} className="space-y-0.5 p-3">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold">{h.action}</span>
                            <span className="text-muted-foreground">{new Date(h.at).toLocaleString()}</span>
                          </div>
                          <p className="text-muted-foreground">
                            By {h.actor}
                            {h.fromStatus && h.toStatus ? ` · ${h.fromStatus} → ${h.toStatus}` : ""}
                          </p>
                          {h.reason ? <p className="italic text-foreground">“{h.reason}”</p> : null}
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

      {/* Side-by-Side Comparison Dialog */}
      <Dialog open={compareOpen} onOpenChange={setCompareOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Compare Challenge Programs</DialogTitle>
            <DialogDescription>
              Side-by-side matrix of {compareRecords.length} program(s). Select 2–3 rows in the table to customize the comparison.
            </DialogDescription>
          </DialogHeader>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-xs">
              <thead className="bg-muted/50">
                <tr>
                  <th className="px-3 py-2.5 text-left font-semibold text-muted-foreground">Attribute</th>
                  {compareRecords.map((r) => (
                    <th key={r.id} className="px-3 py-2.5 text-left font-bold text-foreground">
                      {r.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                <tr>
                  <td className="px-3 py-2 text-muted-foreground">Status</td>
                  {compareRecords.map((r) => (
                    <td key={r.id} className="px-3 py-2">
                      <StatusBadge tone={statusTone(r.status)}>{STATUS_LABELS[r.status]}</StatusBadge>
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-3 py-2 text-muted-foreground">Category</td>
                  {compareRecords.map((r) => <td key={r.id} className="px-3 py-2 font-medium">{CATEGORY_LABELS[r.category]}</td>)}
                </tr>
                <tr>
                  <td className="px-3 py-2 text-muted-foreground">Drawdown Model</td>
                  {compareRecords.map((r) => <td key={r.id} className="px-3 py-2">{DRAWDOWN_LABELS[r.drawdownModel]} ({r.drawdownBasis})</td>)}
                </tr>
                <tr>
                  <td className="px-3 py-2 text-muted-foreground">Phase Rules</td>
                  {compareRecords.map((r) => <td key={r.id} className="px-3 py-2 font-mono">{r.phaseSummary}</td>)}
                </tr>
                <tr>
                  <td className="px-3 py-2 text-muted-foreground">Account Sizes</td>
                  {compareRecords.map((r) => <td key={r.id} className="px-3 py-2 font-mono">{formatCurrency(r.minSizeUsd)}–{formatCurrency(r.maxSizeUsd)}</td>)}
                </tr>
                <tr>
                  <td className="px-3 py-2 text-muted-foreground">Fee Range</td>
                  {compareRecords.map((r) => <td key={r.id} className="px-3 py-2 font-mono">{r.maxFeeUsd === 0 ? "Free" : `${formatCurrency(r.minFeeUsd)}–${formatCurrency(r.maxFeeUsd)}`}</td>)}
                </tr>
                <tr>
                  <td className="px-3 py-2 text-muted-foreground">Funded Split</td>
                  {compareRecords.map((r) => <td key={r.id} className="px-3 py-2 font-mono">{r.fundedSplitPct}%</td>)}
                </tr>
                <tr>
                  <td className="px-3 py-2 text-muted-foreground">Refundable / Scaling</td>
                  {compareRecords.map((r) => <td key={r.id} className="px-3 py-2">{r.feeRefundable ? "Refund" : "Non-refund"} · {r.scalingEnabled ? "Scaling" : "No scaling"}</td>)}
                </tr>
                <tr>
                  <td className="px-3 py-2 text-muted-foreground">30d Sales / Revenue</td>
                  {compareRecords.map((r) => <td key={r.id} className="px-3 py-2 font-mono">{r.sold30d} ({formatCurrency(r.revenue30dUsd)})</td>)}
                </tr>
                <tr>
                  <td className="px-3 py-2 text-muted-foreground">Active Evals / Pass Rate</td>
                  {compareRecords.map((r) => <td key={r.id} className="px-3 py-2 font-mono">{r.totalActiveEvals.toLocaleString()} ({r.passRatePct}%)</td>)}
                </tr>
              </tbody>
            </table>
          </div>
          <DialogFooter>
            <Button onClick={() => setCompareOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
