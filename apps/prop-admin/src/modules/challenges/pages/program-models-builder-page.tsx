"use client";

import * as React from "react";
import { ARCHETYPE_SHORT_LABELS, type PropFirmArchetype } from "@pfaas/platform-core";
import {
  Activity,
  Archive,
  CheckCircle2,
  Coins,
  Columns2,
  Copy,
  Download,
  Edit3,
  Layers,
  Lock,
  Plus,
  Rocket,
  RotateCcw,
  Search,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { hasPermission } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  upsertProgramModel,
  useTraderDeskStore,
  type ProgramModelBlueprint,
} from "@/lib/platform/trader-desk-store";
import { cn } from "@/lib/utils";
import {
  ARCHETYPE_MODEL_PRESETS,
  BILLING_CADENCE_LABELS,
  MODEL_TYPE_LABELS,
  buildProgramModelsCsvRows,
  computeFullProgramModelLedger,
  computePortfolioKpis,
  enrichProgramModels,
  filterAndSortProgramModels,
  inferDefaultMetaForModel,
  validateProgramModelForm,
  type BillingCadence,
  type EnrichedProgramModel,
  type ProgramModelExtendedMeta,
  type ProgramModelsFilter,
} from "@/modules/challenges/program-models-logic";
import {
  setProgramModelArchived,
  upsertProgramModelMeta,
  useProgramModelsLedgerMeta,
} from "@/modules/challenges/program-models-ledger-store";

function healthTone(band: "healthy" | "tight" | "unprofitable"): "success" | "warning" | "danger" {
  switch (band) {
    case "healthy":
      return "success";
    case "tight":
      return "warning";
    case "unprofitable":
      return "danger";
  }
}

function defaultFormBlueprint(): Omit<ProgramModelBlueprint, "id"> {
  return {
    name: "",
    modelType: "pay_after_pass",
    accountSizeUsd: 100000,
    upfrontFeeUsd: 49,
    deferredActivationFeeUsd: 499,
    drawdownMode: "Static 10%",
    profitSplitPct: 80,
    monthlyLeadsOrStarts: 400,
    passOrConversionRatePct: 16,
    expectedPayoutCostPerPassUsd: 650,
    conversionNudgeEnabled: true,
    published: true,
  };
}

function defaultFormMeta(): ProgramModelExtendedMeta {
  return {
    archetype: "forex_cfd",
    billingCadence: "pay_after_pass",
    monthlySubscriptionFeeUsd: 0,
    avgRetentionMonths: 1,
    resetFeeUsd: 79,
    resetAttachRatePct: 24,
    marketDataVendorFeeMonthlyUsd: 0,
    htbLocateFeePerShareUsd: 0,
    platformSeatCostUsd: 4,
    stablecoinRailsEnabled: true,
    affiliateDragPct: 12,
    pspFeePct: 3.5,
    trialToPaidConversionPct: 0,
    downstreamPaidTicketUsd: 0,
    maxContractsOrLots: "50 Std Lots",
    consistencyCapPct: 0,
    archived: false,
    notes: "",
  };
}

export function ProgramModelsBuilderPage() {
  const { tenant, user, navigate } = usePlatform();
  const currency = tenant?.currency ?? "USD";
  const canUpdate = hasPermission(user, "challenge.update");
  const actor = user?.name || "Admin";

  const store = useTraderDeskStore();
  const metaById = useProgramModelsLedgerMeta();

  const [filter, setFilter] = React.useState<ProgramModelsFilter>({
    search: "",
    archetype: "all",
    modelType: "all",
    status: "active",
    sortBy: "margin",
  });

  const [formOpen, setFormOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [formBlueprint, setFormBlueprint] = React.useState<Omit<ProgramModelBlueprint, "id">>(
    defaultFormBlueprint,
  );
  const [formMeta, setFormMeta] = React.useState<ProgramModelExtendedMeta>(defaultFormMeta);

  const [inspectTarget, setInspectTarget] = React.useState<EnrichedProgramModel | null>(null);
  const [compareOpen, setCompareOpen] = React.useState(false);

  const enriched = React.useMemo(
    () => enrichProgramModels(store.programModels, metaById),
    [store.programModels, metaById],
  );
  const kpis = React.useMemo(() => computePortfolioKpis(enriched), [enriched]);
  const visible = React.useMemo(
    () => filterAndSortProgramModels(enriched, filter),
    [enriched, filter],
  );

  const compareList = React.useMemo(
    () => enriched.filter((r) => !r.meta.archived).slice(0, 3),
    [enriched],
  );

  const formErrors = React.useMemo(
    () => validateProgramModelForm(formBlueprint, formMeta),
    [formBlueprint, formMeta],
  );
  const liveFormLedger = React.useMemo(
    () => computeFullProgramModelLedger({ ...formBlueprint, id: editingId ?? "preview" }, formMeta),
    [formBlueprint, formMeta, editingId],
  );

  const openPresetModal = (presetId: string) => {
    const preset = ARCHETYPE_MODEL_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setEditingId(null);
    setFormBlueprint({ ...preset.blueprint });
    setFormMeta({ ...preset.meta });
    setFormOpen(true);
  };

  const openCreateModal = () => {
    setEditingId(null);
    setFormBlueprint(defaultFormBlueprint());
    setFormMeta(defaultFormMeta());
    setFormOpen(true);
  };

  const openEditModal = (item: EnrichedProgramModel) => {
    setEditingId(item.model.id);
    const { id: _ignore, ...rest } = item.model;
    setFormBlueprint({ ...rest });
    setFormMeta({ ...item.meta });
    setFormOpen(true);
  };

  const handleSaveForm = () => {
    if (!canUpdate) return;
    if (formErrors.length > 0) {
      toast({
        title: "Cannot save program model",
        description: formErrors[0],
        variant: "destructive",
      });
      return;
    }
    const targetId = editingId ?? `PM-${Date.now().toString(36).toUpperCase().slice(-4)}`;
    const record: ProgramModelBlueprint = {
      ...formBlueprint,
      id: targetId,
      name: formBlueprint.name.trim(),
    };
    upsertProgramModel(record);
    upsertProgramModelMeta(targetId, formMeta, record.name, actor);
    setFormOpen(false);
    toast({
      title: editingId ? "Program model updated" : "Program model published",
      description: `${record.name} (${ARCHETYPE_SHORT_LABELS[formMeta.archetype]} · ${BILLING_CADENCE_LABELS[formMeta.billingCadence]}) saved.`,
    });
  };

  const handleDuplicate = (item: EnrichedProgramModel) => {
    if (!canUpdate) return;
    const newId = `PM-${Date.now().toString(36).toUpperCase().slice(-4)}`;
    const copy: ProgramModelBlueprint = {
      ...item.model,
      id: newId,
      name: `${item.model.name} (Copy)`,
      published: false,
    };
    upsertProgramModel(copy);
    upsertProgramModelMeta(newId, { ...item.meta, archived: false }, copy.name, actor);
    toast({
      title: "Model duplicated as draft",
      description: `"${copy.name}" is ready for fee & rail adjustments.`,
    });
  };

  const handleExportCsv = () => {
    exportToCsv("program-models-fee-ledger.csv", buildProgramModelsCsvRows(visible));
    toast({
      title: "Exported fee ledger CSV",
      description: `${visible.length} program model(s) exported.`,
    });
  };

  const statusTabs: { key: ProgramModelsFilter["status"]; label: string; count: number }[] = [
    { key: "active", label: "Active", count: kpis.totalActive },
    { key: "live", label: "Live", count: kpis.liveCount },
    { key: "draft", label: "Draft", count: kpis.draftCount },
    { key: "archived", label: "Archived", count: kpis.archivedCount },
  ];

  return (
    <Page>
      <PageHeader
        title="Program Models & Fee Ledger Builder"
        description="Institutional P&L modeling across Forex, Futures (CME subscriptions & data), Equities/Options (OPRA & HTB locates), and Crypto (stablecoin rails)."
        icon={Rocket}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={handleExportCsv}>
              <Download className="mr-1.5 h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={compareList.length < 2}
              onClick={() => setCompareOpen(true)}
            >
              <Columns2 className="mr-1.5 h-3.5 w-3.5" />
              Compare ({compareList.length})
            </Button>
            <Button variant="outline" size="sm" onClick={() => navigate("challenge-types")}>
              <Layers className="mr-1.5 h-3.5 w-3.5" />
              Challenge Types
            </Button>
            <Button size="sm" disabled={!canUpdate} onClick={openCreateModal}>
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              New Program Model
            </Button>
          </>
        }
      />

      <PageContent className="space-y-6">
        {!canUpdate ? (
          <div className="flex items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-300">
            <Lock className="h-4 w-4 shrink-0" />
            <span>
              <strong>Read-only view:</strong> Your role lacks <code>challenge.update</code> permission. You can inspect P&amp;L waterfalls and stress tests, but creating or editing models is restricted.
            </span>
          </div>
        ) : null}

        {/* One-Click Archetype Blueprint Presets */}
        <Card>
          <CardContent className="flex flex-wrap items-center gap-2 p-4">
            <span className="mr-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Launch from Preset
            </span>
            {ARCHETYPE_MODEL_PRESETS.map((preset) => (
              <Button
                key={preset.id}
                type="button"
                size="sm"
                variant="outline"
                disabled={!canUpdate}
                className="h-8 text-xs"
                onClick={() => openPresetModal(preset.id)}
              >
                {preset.label}
                <Badge variant="secondary" className="ml-1.5 px-1.5 py-0 text-[10px]">
                  {preset.badge}
                </Badge>
              </Button>
            ))}
          </CardContent>
        </Card>

        {/* 4-Card True Portfolio P&L KPI Strip */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            label="Live Program Models"
            value={kpis.liveCount}
            deltaLabel={`${kpis.draftCount} draft · ${kpis.archivedCount} archived`}
            tone="positive"
            icon={Rocket}
          />
          <MetricCard
            label="Monthly Gross Revenue"
            value={formatCurrency(kpis.grossMonthlyRevenueUsd, currency)}
            deltaLabel={`${kpis.totalMonthlyStarts.toLocaleString()} monthly starts (incl. subs & resets)`}
            tone="info"
            icon={TrendingUp}
          />
          <MetricCard
            label="Vendor & Payout Drag"
            value={formatCurrency(kpis.totalVendorPassThroughUsd + kpis.totalPayoutLiabilityUsd, currency)}
            deltaLabel={`Data/seats ${formatCurrency(kpis.totalVendorPassThroughUsd, currency)} · Payouts ${formatCurrency(kpis.totalPayoutLiabilityUsd, currency)}`}
            tone="warning"
            icon={Coins}
          />
          <MetricCard
            label="True Net Monthly Margin"
            value={formatCurrency(kpis.netMonthlyMarginUsd, currency)}
            deltaLabel={`${kpis.blendedMarginPct}% blended after vendor, affil, PSP & payouts`}
            tone={kpis.netMonthlyMarginUsd < 0 ? "negative" : kpis.blendedMarginPct < 20 ? "warning" : "positive"}
            icon={Sparkles}
          />
        </div>

        {/* Status Tabs + Search & Filters */}
        <Card>
          <CardContent className="space-y-4 p-4">
            <div className="flex flex-wrap gap-2">
              {statusTabs.map((t) => {
                const active = filter.status === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setFilter((f) => ({ ...f, status: t.key }))}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium",
                      active
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background text-muted-foreground hover:bg-muted",
                    )}
                  >
                    {t.label}
                    <span className="rounded-full bg-background/20 px-1.5 text-[10px] font-semibold">
                      {t.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
              <div className="relative md:col-span-5">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  className="pl-8 text-xs"
                  placeholder="Search model name, drawdown, cadence, notes..."
                  value={filter.search}
                  onChange={(e) => setFilter((f) => ({ ...f, search: e.target.value }))}
                />
              </div>
              <div className="md:col-span-2">
                <Select
                  value={filter.archetype}
                  onValueChange={(v) => setFilter((f) => ({ ...f, archetype: v as ProgramModelsFilter["archetype"] }))}
                >
                  <SelectTrigger className="text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Archetypes</SelectItem>
                    <SelectItem value="forex_cfd">Forex &amp; CFD</SelectItem>
                    <SelectItem value="futures">Futures (CME)</SelectItem>
                    <SelectItem value="equities_options">Equities &amp; Options</SelectItem>
                    <SelectItem value="crypto">Crypto Perps</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="md:col-span-3">
                <Select
                  value={filter.modelType}
                  onValueChange={(v) => setFilter((f) => ({ ...f, modelType: v as ProgramModelsFilter["modelType"] }))}
                >
                  <SelectTrigger className="text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Funnel Types</SelectItem>
                    {Object.entries(MODEL_TYPE_LABELS).map(([k, lbl]) => (
                      <SelectItem key={k} value={k}>{lbl}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="md:col-span-2">
                <Select
                  value={filter.sortBy}
                  onValueChange={(v) => setFilter((f) => ({ ...f, sortBy: v as ProgramModelsFilter["sortBy"] }))}
                >
                  <SelectTrigger className="text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="margin">Net Margin ($)</SelectItem>
                    <SelectItem value="revenue">Gross Rev ($)</SelectItem>
                    <SelectItem value="marginPct">Margin %</SelectItem>
                    <SelectItem value="starts">Starts / Mo</SelectItem>
                    <SelectItem value="name">Name (A–Z)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Model Cards Grid */}
        {visible.length === 0 ? (
          <Card>
            <CardContent className="p-10 text-center text-sm text-muted-foreground">
              No program models match the active filters.
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {visible.map((item) => {
              const { model, meta, ledger } = item;
              return (
                <Card key={model.id} className={cn(meta.archived && "opacity-75")}>
                  <CardHeader className="pb-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <CardTitle className="text-base">{model.name}</CardTitle>
                          <Badge variant="outline" className="text-[10px]">
                            {ARCHETYPE_SHORT_LABELS[meta.archetype]}
                          </Badge>
                          <Badge variant="secondary" className="text-[10px]">
                            {BILLING_CADENCE_LABELS[meta.billingCadence]}
                          </Badge>
                          <StatusBadge tone={healthTone(ledger.healthBand)}>
                            {ledger.netMarginPct}% margin
                          </StatusBadge>
                        </div>
                        <CardDescription className="text-xs">
                          {MODEL_TYPE_LABELS[model.modelType]} · {formatCurrency(model.accountSizeUsd, currency)} · {model.drawdownMode} · {model.profitSplitPct}% split
                        </CardDescription>
                      </div>
                      <Switch
                        disabled={!canUpdate || meta.archived}
                        checked={model.published}
                        onCheckedChange={(checked) => {
                          upsertProgramModel({ ...model, published: checked });
                          toast({
                            title: checked ? "Model Published to Storefront" : "Model Unpublished",
                            description: model.name,
                          });
                        }}
                      />
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-3 text-xs">
                    {/* Fee Structure */}
                    <div className="grid grid-cols-2 gap-2 rounded-md border bg-muted/20 p-2.5 font-mono tabular-nums sm:grid-cols-4">
                      <div>
                        <div className="text-[10px] uppercase text-muted-foreground">Upfront</div>
                        <div className="font-semibold">{formatCurrency(model.upfrontFeeUsd, currency)}</div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase text-muted-foreground">Deferred</div>
                        <div className="font-semibold">{formatCurrency(model.deferredActivationFeeUsd, currency)}</div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase text-muted-foreground">Sub / Mo</div>
                        <div className="font-semibold">
                          {meta.billingCadence === "monthly_subscription"
                            ? `${formatCurrency(meta.monthlySubscriptionFeeUsd, currency)}×${meta.avgRetentionMonths}`
                            : "—"}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase text-muted-foreground">Reset</div>
                        <div className="font-semibold">
                          {meta.resetFeeUsd > 0 ? `${formatCurrency(meta.resetFeeUsd, currency)} (${meta.resetAttachRatePct}%)` : "—"}
                        </div>
                      </div>
                    </div>

                    {/* Archetype Vendor & Rail Strip */}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border border-dashed px-2.5 py-2 text-[11px] text-muted-foreground">
                      <Coins className="h-3.5 w-3.5 text-primary" />
                      <span>Data: <strong className="text-foreground">${meta.marketDataVendorFeeMonthlyUsd}/mo</strong></span>
                      <span>·</span>
                      <span>Seat: <strong className="text-foreground">${meta.platformSeatCostUsd}/mo</strong></span>
                      {meta.htbLocateFeePerShareUsd > 0 ? (
                        <>
                          <span>·</span>
                          <span>HTB: <strong className="text-foreground">${meta.htbLocateFeePerShareUsd}/sh</strong></span>
                        </>
                      ) : null}
                      <span>·</span>
                      <span>Affil+PSP: <strong className="text-foreground">{meta.affiliateDragPct + meta.pspFeePct}%</strong></span>
                      <span>·</span>
                      <span>Rails: <strong className="text-foreground">{meta.stablecoinRailsEnabled ? "USDT/USDC" : "Fiat Only"}</strong></span>
                    </div>

                    {/* True P&L Row */}
                    <div className="grid grid-cols-2 gap-2 text-[11px] font-mono tabular-nums sm:grid-cols-4">
                      <div className="rounded border p-2">
                        <div className="text-[10px] text-muted-foreground">Starts / Mo</div>
                        <div className="font-semibold">{ledger.projectedStarts.toLocaleString()}</div>
                      </div>
                      <div className="rounded border p-2">
                        <div className="text-[10px] text-muted-foreground">Gross Rev</div>
                        <div className="font-semibold text-emerald-600 dark:text-emerald-400">
                          {formatCurrency(ledger.grossMonthlyRevenueUsd, currency)}
                        </div>
                      </div>
                      <div className="rounded border p-2">
                        <div className="text-[10px] text-muted-foreground">All Costs</div>
                        <div className="font-semibold text-rose-600 dark:text-rose-400">
                          -{formatCurrency(ledger.totalMonthlyCostUsd, currency)}
                        </div>
                      </div>
                      <div className="rounded border p-2">
                        <div className="text-[10px] text-muted-foreground">Net Margin</div>
                        <div className={cn("font-semibold", ledger.netMonthlyMarginUsd < 0 ? "text-destructive" : "text-primary")}>
                          {formatCurrency(ledger.netMonthlyMarginUsd, currency)}
                        </div>
                      </div>
                    </div>

                    {/* Actions Footer */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant={meta.archived ? "secondary" : model.published ? "default" : "outline"} className="text-[10px]">
                          {meta.archived ? "Archived" : model.published ? "Live" : "Draft"}
                        </Badge>
                        {model.conversionNudgeEnabled ? (
                          <Badge variant="outline" className="border-emerald-500/40 text-[10px] text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="mr-1 h-3 w-3" />
                            Nudges On
                          </Badge>
                        ) : null}
                        <span className="text-[11px] text-muted-foreground font-mono">
                          BE Pass: {ledger.breakEvenPassRatePct}%
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1">
                        <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => setInspectTarget(item)}>
                          <Activity className="mr-1 h-3 w-3" />
                          Stress Test
                        </Button>
                        <Button size="sm" variant="outline" className="h-7 text-[11px]" disabled={!canUpdate} onClick={() => openEditModal(item)}>
                          <Edit3 className="mr-1 h-3 w-3" />
                          Edit
                        </Button>
                        <Button size="sm" variant="ghost" className="h-7 px-2 text-[11px]" disabled={!canUpdate} onClick={() => handleDuplicate(item)} title="Duplicate">
                          <Copy className="h-3 w-3" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-[11px]"
                          disabled={!canUpdate}
                          onClick={() => {
                            upsertProgramModel({
                              ...model,
                              conversionNudgeEnabled: !model.conversionNudgeEnabled,
                            });
                            toast({
                              title: "Conversion nudges updated",
                              description: `${model.name}: ${!model.conversionNudgeEnabled ? "enabled" : "paused"}.`,
                            });
                          }}
                        >
                          {model.conversionNudgeEnabled ? "Pause Nudges" : "Nudges"}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-[11px] text-muted-foreground hover:text-destructive"
                          disabled={!canUpdate}
                          onClick={() => {
                            setProgramModelArchived(model.id, !meta.archived, meta, model.name, actor);
                            toast({
                              title: meta.archived ? "Model restored" : "Model archived",
                              description: model.name,
                            });
                          }}
                          title={meta.archived ? "Restore" : "Archive"}
                        >
                          {meta.archived ? <RotateCcw className="h-3 w-3" /> : <Archive className="h-3 w-3" />}
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </PageContent>

      {/* Create / Edit Program Model & Fee Ledger Dialog */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingId ? "Edit Program Model & Fee Ledger" : "Create Multi-Asset Program Model"}</DialogTitle>
            <DialogDescription>
              Configure archetype economics, recurring billing, reset fees, and vendor pass-throughs.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3 py-2 text-xs">
            <span>Live Net Margin Preview:</span>
            <div className="flex items-center gap-2 font-mono font-bold">
              <span>{formatCurrency(liveFormLedger.netMonthlyMarginUsd, currency)} / mo</span>
              <StatusBadge tone={healthTone(liveFormLedger.healthBand)}>
                {liveFormLedger.netMarginPct}%
              </StatusBadge>
            </div>
          </div>

          <Tabs defaultValue="core" className="space-y-3">
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="core">Core &amp; Pricing</TabsTrigger>
              <TabsTrigger value="funnel">Subs, Resets &amp; Funnel</TabsTrigger>
              <TabsTrigger value="rails">Vendor &amp; Rails</TabsTrigger>
            </TabsList>

            <TabsContent value="core" className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Storefront Name</Label>
                  <Input
                    value={formBlueprint.name}
                    onChange={(e) => setFormBlueprint((b) => ({ ...b, name: e.target.value }))}
                    placeholder="e.g., $50K CME Futures Combine"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Archetype</Label>
                  <Select
                    value={formMeta.archetype}
                    onValueChange={(v) => setFormMeta((m) => ({ ...m, archetype: v as PropFirmArchetype }))}
                  >
                    <SelectTrigger className="text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="forex_cfd">Forex &amp; CFD</SelectItem>
                      <SelectItem value="futures">Futures (CME / Rithmic)</SelectItem>
                      <SelectItem value="equities_options">Equities &amp; Options</SelectItem>
                      <SelectItem value="crypto">Crypto 24/7 Perps</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Funnel Type</Label>
                  <Select
                    value={formBlueprint.modelType}
                    onValueChange={(v) =>
                      setFormBlueprint((b) => ({ ...b, modelType: v as ProgramModelBlueprint["modelType"] }))
                    }
                  >
                    <SelectTrigger className="text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {Object.entries(MODEL_TYPE_LABELS).map(([k, lbl]) => (
                        <SelectItem key={k} value={k}>{lbl}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Drawdown Mode</Label>
                  <Select
                    value={formBlueprint.drawdownMode}
                    onValueChange={(v) =>
                      setFormBlueprint((b) => ({ ...b, drawdownMode: v as ProgramModelBlueprint["drawdownMode"] }))
                    }
                  >
                    <SelectTrigger className="text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Trailing EOD 8%">Trailing EOD 8%</SelectItem>
                      <SelectItem value="Static 10%">Static 10%</SelectItem>
                      <SelectItem value="Static 6%">Static 6%</SelectItem>
                      <SelectItem value="Intraday Trailing 5%">Intraday Trailing 5%</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="space-y-1">
                  <Label className="text-xs">Size ($)</Label>
                  <Input type="number" value={formBlueprint.accountSizeUsd} onChange={(e) => setFormBlueprint((b) => ({ ...b, accountSizeUsd: Number(e.target.value) || 0 }))} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Upfront ($)</Label>
                  <Input type="number" value={formBlueprint.upfrontFeeUsd} onChange={(e) => setFormBlueprint((b) => ({ ...b, upfrontFeeUsd: Number(e.target.value) || 0 }))} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Deferred ($)</Label>
                  <Input type="number" value={formBlueprint.deferredActivationFeeUsd} onChange={(e) => setFormBlueprint((b) => ({ ...b, deferredActivationFeeUsd: Number(e.target.value) || 0 }))} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Split (%)</Label>
                  <Input type="number" value={formBlueprint.profitSplitPct} onChange={(e) => setFormBlueprint((b) => ({ ...b, profitSplitPct: Number(e.target.value) || 0 }))} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex items-center justify-between rounded-lg border px-3 py-2">
                  <span>Publish Immediately</span>
                  <Switch checked={formBlueprint.published} onCheckedChange={(c) => setFormBlueprint((b) => ({ ...b, published: c }))} />
                </div>
                <div className="flex items-center justify-between rounded-lg border px-3 py-2">
                  <span>Auto Conversion Nudges</span>
                  <Switch checked={formBlueprint.conversionNudgeEnabled} onCheckedChange={(c) => setFormBlueprint((b) => ({ ...b, conversionNudgeEnabled: c }))} />
                </div>
              </div>
            </TabsContent>

            <TabsContent value="funnel" className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label className="text-xs">Billing Cadence</Label>
                  <Select
                    value={formMeta.billingCadence}
                    onValueChange={(v) => setFormMeta((m) => ({ ...m, billingCadence: v as BillingCadence }))}
                  >
                    <SelectTrigger className="text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {Object.entries(BILLING_CADENCE_LABELS).map(([k, lbl]) => (
                        <SelectItem key={k} value={k}>{lbl}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Monthly Sub ($)</Label>
                  <Input type="number" value={formMeta.monthlySubscriptionFeeUsd} onChange={(e) => setFormMeta((m) => ({ ...m, monthlySubscriptionFeeUsd: Number(e.target.value) || 0 }))} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Avg Retention (mo)</Label>
                  <Input type="number" step={0.1} value={formMeta.avgRetentionMonths} onChange={(e) => setFormMeta((m) => ({ ...m, avgRetentionMonths: Number(e.target.value) || 1 }))} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Starts / Mo</Label>
                  <Input type="number" value={formBlueprint.monthlyLeadsOrStarts} onChange={(e) => setFormBlueprint((b) => ({ ...b, monthlyLeadsOrStarts: Number(e.target.value) || 0 }))} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Pass / Conv Rate %</Label>
                  <Input type="number" value={formBlueprint.passOrConversionRatePct} onChange={(e) => setFormBlueprint((b) => ({ ...b, passOrConversionRatePct: Number(e.target.value) || 0 }))} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Est. Payout / Pass ($)</Label>
                  <Input type="number" value={formBlueprint.expectedPayoutCostPerPassUsd} onChange={(e) => setFormBlueprint((b) => ({ ...b, expectedPayoutCostPerPassUsd: Number(e.target.value) || 0 }))} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Reset Fee ($)</Label>
                  <Input type="number" value={formMeta.resetFeeUsd} onChange={(e) => setFormMeta((m) => ({ ...m, resetFeeUsd: Number(e.target.value) || 0 }))} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Reset Attach %</Label>
                  <Input type="number" value={formMeta.resetAttachRatePct} onChange={(e) => setFormMeta((m) => ({ ...m, resetAttachRatePct: Number(e.target.value) || 0 }))} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Trial → Paid Conv %</Label>
                  <Input type="number" value={formMeta.trialToPaidConversionPct} onChange={(e) => setFormMeta((m) => ({ ...m, trialToPaidConversionPct: Number(e.target.value) || 0 }))} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Affiliate Drag %</Label>
                  <Input type="number" value={formMeta.affiliateDragPct} onChange={(e) => setFormMeta((m) => ({ ...m, affiliateDragPct: Number(e.target.value) || 0 }))} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">PSP Fee %</Label>
                  <Input type="number" step={0.5} value={formMeta.pspFeePct} onChange={(e) => setFormMeta((m) => ({ ...m, pspFeePct: Number(e.target.value) || 0 }))} />
                </div>
              </div>
            </TabsContent>

            <TabsContent value="rails" className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label className="text-xs">CME/OPRA Data ($/mo)</Label>
                  <Input type="number" value={formMeta.marketDataVendorFeeMonthlyUsd} onChange={(e) => setFormMeta((m) => ({ ...m, marketDataVendorFeeMonthlyUsd: Number(e.target.value) || 0 }))} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Platform Seat ($/mo)</Label>
                  <Input type="number" value={formMeta.platformSeatCostUsd} onChange={(e) => setFormMeta((m) => ({ ...m, platformSeatCostUsd: Number(e.target.value) || 0 }))} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">HTB Locate ($/sh)</Label>
                  <Input type="number" step={0.001} value={formMeta.htbLocateFeePerShareUsd} onChange={(e) => setFormMeta((m) => ({ ...m, htbLocateFeePerShareUsd: Number(e.target.value) || 0 }))} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Max Size / Lots</Label>
                  <Input value={formMeta.maxContractsOrLots} onChange={(e) => setFormMeta((m) => ({ ...m, maxContractsOrLots: e.target.value }))} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Consistency Cap %</Label>
                  <Input type="number" value={formMeta.consistencyCapPct} onChange={(e) => setFormMeta((m) => ({ ...m, consistencyCapPct: Number(e.target.value) || 0 }))} />
                </div>
                <div className="flex items-end justify-between rounded-lg border px-3 py-2">
                  <span>Stablecoin Rails</span>
                  <Switch checked={formMeta.stablecoinRailsEnabled} onCheckedChange={(c) => setFormMeta((m) => ({ ...m, stablecoinRailsEnabled: c }))} />
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Operator Notes</Label>
                <Textarea rows={2} value={formMeta.notes} onChange={(e) => setFormMeta((m) => ({ ...m, notes: e.target.value }))} placeholder="Fee pass-through notes, exchange rules, or campaign details..." />
              </div>
            </TabsContent>
          </Tabs>

          {formErrors.length > 0 && formBlueprint.name.length > 0 ? (
            <p className="text-xs font-medium text-destructive">{formErrors[0]}</p>
          ) : null}

          <DialogFooter>
            <Button variant="outline" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button onClick={handleSaveForm}>{editingId ? "Save Changes" : "Publish Model Blueprint"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* P&L Waterfall & Stress-Test Inspector */}
      <Dialog open={Boolean(inspectTarget)} onOpenChange={(o) => !o && setInspectTarget(null)}>
        <DialogContent className="max-w-2xl">
          {inspectTarget ? (
            <>
              <DialogHeader>
                <DialogTitle>{inspectTarget.model.name} — Monthly P&amp;L &amp; Stress Test</DialogTitle>
                <DialogDescription>
                  {ARCHETYPE_SHORT_LABELS[inspectTarget.meta.archetype]} · {BILLING_CADENCE_LABELS[inspectTarget.meta.billingCadence]} · Revenue/Start {formatCurrency(inspectTarget.ledger.revenuePerStartUsd, currency)}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="divide-y rounded-lg border">
                    <div className="bg-muted/40 px-3 py-1.5 font-semibold">Revenue Waterfall / Mo</div>
                    <div className="flex justify-between px-3 py-1.5"><span>Upfront Fees</span><span className="font-mono">{formatCurrency(inspectTarget.ledger.upfrontRevenueUsd, currency)}</span></div>
                    <div className="flex justify-between px-3 py-1.5"><span>Deferred Activation</span><span className="font-mono">{formatCurrency(inspectTarget.ledger.deferredRevenueUsd, currency)}</span></div>
                    <div className="flex justify-between px-3 py-1.5"><span>Recurring Subscriptions</span><span className="font-mono">{formatCurrency(inspectTarget.ledger.subscriptionRevenueUsd, currency)}</span></div>
                    <div className="flex justify-between px-3 py-1.5"><span>Reset Fees</span><span className="font-mono">{formatCurrency(inspectTarget.ledger.resetRevenueUsd, currency)}</span></div>
                    <div className="flex justify-between px-3 py-1.5"><span>Trial → Paid Conversions</span><span className="font-mono">{formatCurrency(inspectTarget.ledger.trialConversionRevenueUsd, currency)}</span></div>
                    <div className="flex justify-between bg-muted/30 px-3 py-2 font-bold"><span>Gross Revenue</span><span className="font-mono text-emerald-600 dark:text-emerald-400">{formatCurrency(inspectTarget.ledger.grossMonthlyRevenueUsd, currency)}</span></div>
                  </div>
                  <div className="divide-y rounded-lg border">
                    <div className="bg-muted/40 px-3 py-1.5 font-semibold">Cost Waterfall / Mo</div>
                    <div className="flex justify-between px-3 py-1.5"><span>Vendor Data &amp; Seats</span><span className="font-mono text-rose-600">-{formatCurrency(inspectTarget.ledger.vendorDataAndSeatCostUsd, currency)}</span></div>
                    <div className="flex justify-between px-3 py-1.5"><span>Affiliate &amp; PSP Drag</span><span className="font-mono text-rose-600">-{formatCurrency(inspectTarget.ledger.acquisitionDragUsd, currency)}</span></div>
                    <div className="flex justify-between px-3 py-1.5"><span>Est. Funded Payouts</span><span className="font-mono text-rose-600">-{formatCurrency(inspectTarget.ledger.projectedPayoutLiabilityUsd, currency)}</span></div>
                    <div className="flex justify-between bg-muted/30 px-3 py-2 font-bold">
                      <span>True Net Margin</span>
                      <span className="font-mono text-primary">
                        {formatCurrency(inspectTarget.ledger.netMonthlyMarginUsd, currency)} ({inspectTarget.ledger.netMarginPct}%)
                      </span>
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/50 uppercase text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 text-left">Stress Scenario</th>
                        <th className="px-3 py-2 text-right">Pass %</th>
                        <th className="px-3 py-2 text-right">Affil %</th>
                        <th className="px-3 py-2 text-right">Net Margin ($)</th>
                        <th className="px-3 py-2 text-right">Margin %</th>
                        <th className="px-3 py-2 text-left">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {inspectTarget.ledger.stressScenarios.map((sc) => (
                        <tr key={sc.id}>
                          <td className="px-3 py-2 font-medium">{sc.label}</td>
                          <td className="px-3 py-2 text-right font-mono">{sc.passRatePct}%</td>
                          <td className="px-3 py-2 text-right font-mono">{sc.affiliateDragPct}%</td>
                          <td className="px-3 py-2 text-right font-mono font-semibold">{formatCurrency(sc.netMonthlyMarginUsd, currency)}</td>
                          <td className="px-3 py-2 text-right font-mono">{sc.netMarginPct}%</td>
                          <td className="px-3 py-2">
                            <StatusBadge tone={sc.healthy ? "success" : "warning"}>
                              {sc.healthy ? "Resilient" : "Watch"}
                            </StatusBadge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              <DialogFooter>
                <Button onClick={() => setInspectTarget(null)}>Close</Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Side-by-Side Comparison Dialog */}
      <Dialog open={compareOpen} onOpenChange={setCompareOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Compare Program Models</DialogTitle>
            <DialogDescription>Side-by-side unit economics and fee rails across {compareList.length} active model(s).</DialogDescription>
          </DialogHeader>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-xs">
              <thead className="bg-muted/50">
                <tr>
                  <th className="px-3 py-2 text-left text-muted-foreground">Metric</th>
                  {compareList.map((c) => <th key={c.model.id} className="px-3 py-2 text-left font-bold">{c.model.name}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y">
                <tr><td className="px-3 py-2 text-muted-foreground">Archetype</td>{compareList.map((c) => <td key={c.model.id} className="px-3 py-2">{ARCHETYPE_SHORT_LABELS[c.meta.archetype]}</td>)}</tr>
                <tr><td className="px-3 py-2 text-muted-foreground">Billing Cadence</td>{compareList.map((c) => <td key={c.model.id} className="px-3 py-2">{BILLING_CADENCE_LABELS[c.meta.billingCadence]}</td>)}</tr>
                <tr><td className="px-3 py-2 text-muted-foreground">Gross Revenue / Mo</td>{compareList.map((c) => <td key={c.model.id} className="px-3 py-2 font-mono">{formatCurrency(c.ledger.grossMonthlyRevenueUsd, currency)}</td>)}</tr>
                <tr><td className="px-3 py-2 text-muted-foreground">Vendor Cost / Mo</td>{compareList.map((c) => <td key={c.model.id} className="px-3 py-2 font-mono">{formatCurrency(c.ledger.vendorDataAndSeatCostUsd, currency)}</td>)}</tr>
                <tr><td className="px-3 py-2 text-muted-foreground">True Net Margin</td>{compareList.map((c) => <td key={c.model.id} className="px-3 py-2 font-mono font-bold">{formatCurrency(c.ledger.netMonthlyMarginUsd, currency)} ({c.ledger.netMarginPct}%)</td>)}</tr>
                <tr><td className="px-3 py-2 text-muted-foreground">Break-Even Pass %</td>{compareList.map((c) => <td key={c.model.id} className="px-3 py-2 font-mono">{c.ledger.breakEvenPassRatePct}%</td>)}</tr>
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
