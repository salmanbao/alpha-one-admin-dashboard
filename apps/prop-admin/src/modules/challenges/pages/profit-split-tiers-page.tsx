"use client";

import * as React from "react";
import {
  AlertCircle,
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  DollarSign,
  Download,
  Layers,
  Lock,
  Pencil,
  Percent,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Star,
  Trash2,
  TrendingUp,
  Unlock,
  Users,
  XCircle,
  Zap,
} from "lucide-react";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { BulkActionsBar, useRowSelection } from "@/components/platform/selection";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
import { toast } from "@/hooks/use-toast";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  getTenantAccounts,
  getTenantBreaches,
  getTenantKyc,
} from "@/lib/platform/mock-data";
import { hasPermission } from "@/lib/platform/permission-engine";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  addProfitSplitTier,
  checkFirstPayoutEligibility,
  getAllTierProgress,
  getProfitSplitTiers,
  releaseFirstPayoutHold,
  removeProfitSplitTier,
  setDefaultTier,
  updateProfitSplitTier,
  useProfitSplitVersion,
  type ProfitSplitTier,
} from "@/lib/profit-split-tiers-store";
import { cn } from "@/lib/utils";
import {
  auditTierPolicy,
  buildFallbackProgressFromAccounts,
  buildHoldRegisterCsvRows,
  computePayoutEconomicsSimulation,
  enrichTierAccounts,
  filterTierAccounts,
  validateReleaseJustification,
  validateTierForm,
  type EnrichedTierAccount,
  type HoldStatusBucket,
  type TierAccountFilter,
  type TierFormInput,
} from "@/modules/challenges/profit-split-tiers-logic";

function defaultTierForm(): TierFormInput {
  return {
    name: "",
    description: "",
    traderSplitPct: 85,
    minProfitPct: 15,
    holdMinDays: 7,
    holdMinProfitPct: 3,
    holdMinCycles: 1,
    requireZeroBreaches: true,
    expressPayout: false,
    weekendPass: false,
    prioritySupport: true,
    customLeverage: false,
    dedicatedAccountManager: false,
  };
}

export function ProfitSplitTiersPage() {
  const { runtime, user, navigate } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const canUpdate = hasPermission(user, "challenge.update");
  const operatorName = user?.name ?? "operator";
  const splitVersion = useProfitSplitVersion();

  const tiers = React.useMemo(() => {
    void splitVersion;
    return getProfitSplitTiers();
  }, [splitVersion]);

  const accounts = React.useMemo(() => getTenantAccounts(tid), [tid]);
  const breaches = React.useMemo(() => getTenantBreaches(tid), [tid]);
  const kycRecords = React.useMemo(() => getTenantKyc(tid), [tid]);

  const rawProgress = React.useMemo(() => {
    void splitVersion;
    const stored = getAllTierProgress();
    return stored.length > 0 ? stored : buildFallbackProgressFromAccounts(accounts, tiers);
  }, [splitVersion, accounts, tiers]);

  const enrichedRows = React.useMemo(
    () =>
      enrichTierAccounts({
        progressRows: rawProgress,
        tiers,
        kycRecords,
        breaches,
      }),
    [rawProgress, tiers, kycRecords, breaches],
  );

  const tierIssues = React.useMemo(() => auditTierPolicy(tiers), [tiers]);

  const [filter, setFilter] = React.useState<TierAccountFilter>({
    search: "",
    holdFilter: "all",
    tierId: "all",
  });
  const [monthlyGrossProfitPool, setMonthlyGrossProfitPool] = React.useState<number>(500000);
  const [quickCheckId, setQuickCheckId] = React.useState("");

  // Inspect dialog
  const [inspectTarget, setInspectTarget] = React.useState<EnrichedTierAccount | null>(null);
  const [eligibilityReason, setEligibilityReason] = React.useState<string | null>(null);

  // Release single or bulk dialog
  const [releaseTargets, setReleaseTargets] = React.useState<string[]>([]);
  const [releaseNote, setReleaseNote] = React.useState("");
  const [releaseOpen, setReleaseOpen] = React.useState(false);

  // Tier CRUD modal
  const [tierModalOpen, setTierModalOpen] = React.useState(false);
  const [editingTier, setEditingTier] = React.useState<ProfitSplitTier | null>(null);
  const [tierForm, setTierForm] = React.useState<TierFormInput>(defaultTierForm);

  const visibleRows = React.useMemo(
    () => filterTierAccounts(enrichedRows, filter),
    [enrichedRows, filter],
  );
  const selectableHoldIds = React.useMemo(
    () => visibleRows.filter((r) => r.holdBucket !== "released").map((r) => r.progress.accountId),
    [visibleRows],
  );
  const selection = useRowSelection("profit-split-holds", selectableHoldIds);

  const economics = React.useMemo(
    () => computePayoutEconomicsSimulation(tiers, enrichedRows, monthlyGrossProfitPool),
    [tiers, enrichedRows, monthlyGrossProfitPool],
  );

  const readyCount = enrichedRows.filter((r) => r.holdBucket === "ready_for_release").length;
  const onHoldCount = enrichedRows.filter((r) => r.holdBucket === "on_hold").length;
  const releasedCount = enrichedRows.filter((r) => r.holdBucket === "released").length;

  const openNewTier = () => {
    setEditingTier(null);
    setTierForm(defaultTierForm());
    setTierModalOpen(true);
  };

  const openEditTier = (t: ProfitSplitTier) => {
    setEditingTier(t);
    setTierForm({
      name: t.name,
      description: t.description,
      traderSplitPct: t.traderSplitPct,
      minProfitPct: t.minProfitPct,
      holdMinDays: t.firstPayoutHold?.minTradingDays ?? 14,
      holdMinProfitPct: t.firstPayoutHold?.minProfitPct ?? 2,
      holdMinCycles: t.firstPayoutHold?.minProfitableCycles ?? 1,
      requireZeroBreaches: t.firstPayoutHold?.requireZeroBreaches ?? true,
      expressPayout: t.benefits.expressPayout,
      weekendPass: t.benefits.weekendPass,
      prioritySupport: t.benefits.prioritySupport,
      customLeverage: t.benefits.customLeverage,
      dedicatedAccountManager: t.benefits.dedicatedAccountManager,
    });
    setTierModalOpen(true);
  };

  const handleSaveTier = () => {
    if (!canUpdate) return;
    const errs = validateTierForm(tierForm);
    if (errs.length > 0) {
      toast({ variant: "destructive", title: "Invalid tier configuration", description: errs[0] });
      return;
    }
    if (editingTier) {
      updateProfitSplitTier(
        editingTier.id,
        {
          name: tierForm.name.trim(),
          description: tierForm.description.trim() || editingTier.description,
          traderSplitPct: tierForm.traderSplitPct,
          minProfitPct: tierForm.minProfitPct,
          firstPayoutHold: {
            minTradingDays: tierForm.holdMinDays,
            minProfitPct: tierForm.holdMinProfitPct,
            minProfitableCycles: tierForm.holdMinCycles,
            requireZeroBreaches: tierForm.requireZeroBreaches,
          },
          benefits: {
            expressPayout: tierForm.expressPayout,
            weekendPass: tierForm.weekendPass,
            prioritySupport: tierForm.prioritySupport,
            customLeverage: tierForm.customLeverage,
            dedicatedAccountManager: tierForm.dedicatedAccountManager,
          },
        },
        operatorName,
      );
      toast({ title: "Tier updated", description: `${tierForm.name.trim()} (${tierForm.traderSplitPct}% split) saved.` });
    } else {
      addProfitSplitTier(
        {
          name: tierForm.name.trim(),
          description: tierForm.description.trim() || `${tierForm.traderSplitPct}% trader split tier`,
          minProfitPct: tierForm.minProfitPct,
          traderSplitPct: tierForm.traderSplitPct,
          minProfitableCycles: tierForm.holdMinCycles,
          minTradingDays: tierForm.holdMinDays,
          requireZeroBreaches: tierForm.requireZeroBreaches,
          firstPayoutHold: {
            minTradingDays: tierForm.holdMinDays,
            minProfitPct: tierForm.holdMinProfitPct,
            minProfitableCycles: tierForm.holdMinCycles,
            requireZeroBreaches: tierForm.requireZeroBreaches,
          },
          benefits: {
            expressPayout: tierForm.expressPayout,
            weekendPass: tierForm.weekendPass,
            prioritySupport: tierForm.prioritySupport,
            customLeverage: tierForm.customLeverage,
            dedicatedAccountManager: tierForm.dedicatedAccountManager,
          },
          order: tiers.length + 1,
        },
        operatorName,
      );
      toast({ title: "Tier created", description: `${tierForm.name.trim()} added to policy.` });
    }
    setTierModalOpen(false);
  };

  const openReleaseDialog = (accountIds: string[]) => {
    setReleaseTargets(accountIds);
    setReleaseNote("");
    setReleaseOpen(true);
  };

  const handleConfirmRelease = () => {
    if (!canUpdate) return;
    const err = validateReleaseJustification(releaseNote);
    if (err) {
      toast({ variant: "destructive", title: "Justification required", description: err });
      return;
    }
    let released = 0;
    for (const id of releaseTargets) {
      const ok = releaseFirstPayoutHold(id, `${operatorName} (${releaseNote.trim()})`);
      if (ok) released++;
    }
    toast({
      title: `Released ${released} hold(s)`,
      description: `Recorded justification for ${releaseTargets.length} selected account(s).`,
    });
    selection.clear();
    setReleaseOpen(false);
    setReleaseTargets([]);
  };

  const handleQuickCheck = () => {
    const id = quickCheckId.trim();
    if (!id) return;
    const match = enrichedRows.find(
      (r) =>
        r.progress.accountId.toLowerCase() === id.toLowerCase() ||
        (r.progress.traderName ?? "").toLowerCase().includes(id.toLowerCase()),
    );
    const res = checkFirstPayoutEligibility(match?.progress.accountId ?? id);
    if (!match) {
      toast({
        variant: "destructive",
        title: "Account not found in register",
        description: res.reason ?? `No tracking record for ${id}.`,
      });
      return;
    }
    setInspectTarget(match);
    setEligibilityReason(res.eligible ? null : res.reason ?? match.holdSummary);
  };

  const handleExportCsv = () => {
    exportToCsv("first-payout-hold-register.csv", buildHoldRegisterCsvRows(visibleRows));
    toast({ title: "Exported hold register CSV", description: `${visibleRows.length} account(s) exported.` });
  };

  const tierColumns: Column<ProfitSplitTier>[] = [
    {
      key: "name",
      header: "Tier Level",
      cell: (t) => (
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500/10 text-xs font-bold text-emerald-600">
            #{t.order}
          </div>
          <div>
            <div className="font-medium text-foreground">{t.name}</div>
            <div className="text-[11px] text-muted-foreground">{t.description}</div>
          </div>
        </div>
      ),
      sortValue: (t) => t.order,
    },
    {
      key: "split",
      header: "Trader / Firm Split",
      cell: (t) => (
        <StatusBadge tone="success">
          {t.traderSplitPct}% / {100 - t.traderSplitPct}%
        </StatusBadge>
      ),
      sortValue: (t) => t.traderSplitPct,
    },
    {
      key: "minProfitPct",
      header: "Threshold",
      cell: (t) => (
        <span className="font-mono text-xs">
          {t.minProfitPct > 0 ? `+${t.minProfitPct}%` : "Base (0%)"}
        </span>
      ),
      sortValue: (t) => t.minProfitPct,
    },
    {
      key: "hold",
      header: "First-Payout Gate",
      cell: (t) => {
        const h = t.firstPayoutHold;
        if (!h) return <span className="text-xs text-muted-foreground">None</span>;
        return (
          <span className="font-mono text-[11px] text-muted-foreground">
            {h.minTradingDays}d · +{h.minProfitPct}% · {h.minProfitableCycles} cyc
            {h.requireZeroBreaches ? " · 0 brch" : ""}
          </span>
        );
      },
    },
    {
      key: "benefits",
      header: "Perks",
      cell: (t) => (
        <div className="flex flex-wrap gap-1">
          {t.benefits.expressPayout ? <Badge variant="secondary" className="text-[10px]"><Zap className="mr-0.5 h-2.5 w-2.5 text-amber-500" />Express</Badge> : null}
          {t.benefits.weekendPass ? <Badge variant="secondary" className="text-[10px]">Weekend</Badge> : null}
          {t.benefits.prioritySupport ? <Badge variant="secondary" className="text-[10px]">Priority</Badge> : null}
          {t.benefits.customLeverage ? <Badge variant="secondary" className="text-[10px]">Custom Lev</Badge> : null}
          {t.benefits.dedicatedAccountManager ? <Badge variant="secondary" className="text-[10px] text-emerald-600">VIP Rep</Badge> : null}
        </div>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      cell: (t) => (
        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs"
            disabled={!canUpdate}
            title="Set as default entry tier"
            onClick={() => {
              setDefaultTier(t.id, operatorName);
              toast({ title: "Default tier updated", description: `${t.name} is now the entry tier.` });
            }}
          >
            <Star className="h-3 w-3" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs"
            disabled={!canUpdate}
            onClick={() => openEditTier(t)}
          >
            <Pencil className="mr-1 h-3 w-3" /> Edit
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs text-rose-600 hover:text-rose-700"
            disabled={!canUpdate || tiers.length <= 1}
            onClick={() => {
              removeProfitSplitTier(t.id, operatorName);
              toast({ title: "Tier removed", description: t.name });
            }}
          >
            <Trash2 className="h-3 w-3" />
          </Button>
        </div>
      ),
    },
  ];

  const holdTabs: { key: "all" | HoldStatusBucket; label: string; count: number }[] = [
    { key: "all", label: "All", count: enrichedRows.length },
    { key: "ready_for_release", label: "Ready for Release", count: readyCount },
    { key: "on_hold", label: "On Hold", count: onHoldCount },
    { key: "released", label: "Released", count: releasedCount },
  ];

  return (
    <Page>
      <PageHeader
        title="Profit-Split Tiers & First-Payout Hold"
        description="Manage tiered trader/firm profit splits, enforce first-payout holds, and model payout retention economics."
        icon={Layers}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={handleExportCsv}>
              <Download className="mr-1.5 h-3.5 w-3.5" />
              Export Hold CSV
            </Button>
            <Button variant="outline" size="sm" onClick={() => navigate("scaling-plan")}>
              <TrendingUp className="mr-1.5 h-3.5 w-3.5" />
              Scaling Plan
            </Button>
            <Button variant="outline" size="sm" onClick={() => navigate("payouts")}>
              <DollarSign className="mr-1.5 h-3.5 w-3.5" />
              Payouts
            </Button>
            <Button size="sm" disabled={!canUpdate} onClick={openNewTier}>
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              Add Tier
            </Button>
          </>
        }
      />

      <PageContent className="space-y-5">
        {!canUpdate ? (
          <div className="flex items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-300">
            <Lock className="h-4 w-4 shrink-0" />
            <span>
              <strong>Read-only view:</strong> Your role lacks <code>challenge.update</code> permission. Tier edits and hold releases are disabled.
            </span>
          </div>
        ) : null}

        {/* KPI Strip */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            label="Enrolled Accounts"
            value={enrichedRows.length}
            deltaLabel={`${tiers.length} progression tiers configured`}
            icon={Users}
          />
          <MetricCard
            label="Ready for Release"
            value={readyCount}
            deltaLabel="Passed hold criteria, awaiting sign-off"
            icon={Clock}
            tone={readyCount > 0 ? "warning" : "positive"}
          />
          <MetricCard
            label="Active Holds"
            value={onHoldCount}
            deltaLabel={`${releasedCount} holds already released`}
            icon={Lock}
            tone={onHoldCount > 0 ? "default" : "positive"}
          />
          <MetricCard
            label="Blended Trader / Firm Split"
            value={`${economics.blendedTraderSplitPct}% / ${economics.blendedFirmRetentionPct}%`}
            deltaLabel={`Firm retains ${formatCurrency(economics.totalFirmRetainedUsd, currency)} / mo`}
            icon={Percent}
            tone="info"
          />
        </div>

        {/* Tier Integrity Issues */}
        {tierIssues.length > 0 ? (
          <Card className="border-amber-500/40 bg-amber-500/5">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm">
                <AlertTriangle className="h-4 w-4 text-amber-500" />
                Tier Policy Integrity Checks ({tierIssues.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {tierIssues.map((issue) => (
                <div key={issue.id} className="flex items-center justify-between gap-2 rounded-lg border bg-card px-3 py-2">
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

        <Tabs defaultValue="holds" className="space-y-4">
          <TabsList className="flex flex-wrap justify-start">
            <TabsTrigger value="holds">First-Payout Hold Register ({enrichedRows.length})</TabsTrigger>
            <TabsTrigger value="tiers">Tier Progression Policy ({tiers.length})</TabsTrigger>
            <TabsTrigger value="economics">Payout Split Economics</TabsTrigger>
          </TabsList>

          {/* TAB 1: First-Payout Hold Register */}
          <TabsContent value="holds" className="space-y-4">
            <Card>
              <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="flex items-center gap-2 text-sm font-semibold">
                    <ShieldAlert className="h-4 w-4 text-emerald-600" />
                    First-Payout Gate Inspector
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Look up any account ID or trader name to verify hold eligibility before payout.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    className="h-8 w-52 text-xs"
                    placeholder="Account ID or trader name..."
                    value={quickCheckId}
                    onChange={(e) => setQuickCheckId(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleQuickCheck()}
                  />
                  <Button size="sm" className="h-8 text-xs" onClick={handleQuickCheck}>
                    Check Gate
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="space-y-3 p-4">
                <div className="flex flex-wrap gap-1.5">
                  {holdTabs.map((t) => {
                    const active = filter.holdFilter === t.key;
                    return (
                      <button
                        key={t.key}
                        type="button"
                        onClick={() => setFilter((f) => ({ ...f, holdFilter: t.key }))}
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
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="relative sm:col-span-2">
                    <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      className="pl-8 text-xs"
                      placeholder="Search account ID, trader, tier..."
                      value={filter.search}
                      onChange={(e) => setFilter((f) => ({ ...f, search: e.target.value }))}
                    />
                  </div>
                  <Select
                    value={filter.tierId}
                    onValueChange={(v) => setFilter((f) => ({ ...f, tierId: v }))}
                  >
                    <SelectTrigger className="text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Tiers</SelectItem>
                      {tiers.map((t) => (
                        <SelectItem key={t.id} value={t.id}>{t.name} ({t.traderSplitPct}%)</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </CardContent>
            </Card>

            {selection.count > 0 ? (
              <BulkActionsBar
                count={selection.count}
                total={selectableHoldIds.length}
                onClear={selection.clear}
              >
                <Button
                  size="sm"
                  disabled={!canUpdate}
                  onClick={() => openReleaseDialog(Array.from(selection.selectedIds))}
                >
                  <Unlock className="mr-1.5 h-3.5 w-3.5" />
                  Release Selected ({selection.count})
                </Button>
              </BulkActionsBar>
            ) : null}

            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="border-b bg-muted/50 uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="w-10 px-3 py-3 text-center">
                        <Checkbox
                          checked={selection.isAllSelected(selectableHoldIds) && selectableHoldIds.length > 0}
                          onCheckedChange={() => selection.toggleAll(selectableHoldIds)}
                          aria-label="Select all held accounts"
                        />
                      </th>
                      <th className="px-3 py-3 text-left">Account / Trader</th>
                      <th className="px-3 py-3 text-left">Tier (Trader / Firm)</th>
                      <th className="px-3 py-3 text-right">Profit %</th>
                      <th className="px-3 py-3 text-right">Days / Cycles</th>
                      <th className="px-3 py-3 text-left">Breaches &amp; KYC</th>
                      <th className="px-3 py-3 text-left">First-Payout Hold</th>
                      <th className="px-3 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {visibleRows.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">
                          No accounts match your filter.
                        </td>
                      </tr>
                    ) : (
                      visibleRows.map((row) => {
                        const isSelectable = row.holdBucket !== "released";
                        return (
                          <tr key={row.progress.accountId} className="hover:bg-muted/30">
                            <td className="px-3 py-2.5 text-center">
                              {isSelectable ? (
                                <Checkbox
                                  checked={selection.isSelected(row.progress.accountId)}
                                  onCheckedChange={() => selection.toggle(row.progress.accountId)}
                                  aria-label={`Select ${row.progress.accountId}`}
                                />
                              ) : null}
                            </td>
                            <td className="px-3 py-2.5">
                              <p className="font-mono font-semibold text-foreground">{row.progress.accountId}</p>
                              <p className="text-[11px] text-muted-foreground">{row.progress.traderName ?? "Trader"}</p>
                            </td>
                            <td className="px-3 py-2.5">
                              <span className="font-medium">{row.tierName}</span>
                              <p className="font-mono text-[11px] text-muted-foreground">
                                {row.traderSplitPct}% / {row.firmRetentionPct}%
                              </p>
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                              +{row.progress.cumulativeProfitPct.toFixed(1)}%
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono">
                              {row.progress.tradingDays}d / {row.progress.profitableCycles}c
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="flex flex-wrap items-center gap-1">
                                <Badge variant={row.progress.totalBreaches > 0 || row.openBreachesCount > 0 ? "destructive" : "outline"} className="text-[10px]">
                                  {row.progress.totalBreaches + row.openBreachesCount} brch
                                </Badge>
                                <Badge variant="secondary" className="text-[10px] capitalize">
                                  KYC: {row.kycStatus}
                                </Badge>
                              </div>
                            </td>
                            <td className="px-3 py-2.5">
                              <StatusBadge
                                tone={
                                  row.holdBucket === "released"
                                    ? "success"
                                    : row.holdBucket === "ready_for_release"
                                      ? "warning"
                                      : "danger"
                                }
                              >
                                {row.holdSummary}
                              </StatusBadge>
                            </td>
                            <td className="px-3 py-2.5 text-right">
                              <div className="flex items-center justify-end gap-1">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 px-2 text-xs"
                                  onClick={() => {
                                    setInspectTarget(row);
                                    const res = checkFirstPayoutEligibility(row.progress.accountId);
                                    setEligibilityReason(res.eligible ? null : res.reason ?? row.holdSummary);
                                  }}
                                >
                                  Inspect
                                </Button>
                                {row.holdBucket !== "released" ? (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-7 px-2 text-xs"
                                    disabled={!canUpdate}
                                    onClick={() => openReleaseDialog([row.progress.accountId])}
                                  >
                                    <Unlock className="mr-1 h-3 w-3" /> Release
                                  </Button>
                                ) : null}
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
          </TabsContent>

          {/* TAB 2: Tier Progression Policy */}
          <TabsContent value="tiers">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Award className="h-4 w-4 text-amber-500" />
                  Tier Progression Policy
                </CardTitle>
                <CardDescription>
                  Automated split upgrades unlocked via cumulative profit and clean trading metrics.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <DataTable
                  columns={tierColumns}
                  data={tiers}
                  rowKey={(t) => t.id}
                  emptyTitle="No tiers configured"
                  emptyDescription="Click Add Tier to create your first profit-split tier."
                />
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 3: Payout Split Economics Simulator */}
          <TabsContent value="economics" className="space-y-4">
            <Card>
              <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle className="text-base">Monthly Payout-Retention Economics</CardTitle>
                  <CardDescription>
                    Models how tier distribution impacts total trader payouts vs. firm-retained profit.
                  </CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {[250000, 500000, 1000000, 2500000].map((amt) => (
                    <Button
                      key={amt}
                      size="sm"
                      variant={monthlyGrossProfitPool === amt ? "default" : "outline"}
                      className="h-7 text-xs font-mono"
                      onClick={() => setMonthlyGrossProfitPool(amt)}
                    >
                      ${amt >= 1000000 ? `${amt / 1000000}M` : `${amt / 1000}K`}
                    </Button>
                  ))}
                  <Input
                    type="number"
                    className="h-8 w-32 font-mono text-xs"
                    value={monthlyGrossProfitPool}
                    onChange={(e) => setMonthlyGrossProfitPool(Math.max(0, Number(e.target.value) || 0))}
                  />
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-lg border bg-muted/30 p-3">
                    <p className="text-[10px] font-semibold uppercase text-muted-foreground">Total Trader Payouts</p>
                    <p className="mt-1 font-mono text-lg font-bold">{formatCurrency(economics.totalTraderPayoutUsd, currency)}</p>
                    <p className="text-[11px] text-muted-foreground">Blended {economics.blendedTraderSplitPct}% share</p>
                  </div>
                  <div className="rounded-lg border bg-muted/30 p-3">
                    <p className="text-[10px] font-semibold uppercase text-muted-foreground">Firm Retained Profit</p>
                    <p className="mt-1 font-mono text-lg font-bold text-emerald-600 dark:text-emerald-400">
                      {formatCurrency(economics.totalFirmRetainedUsd, currency)}
                    </p>
                    <p className="text-[11px] text-muted-foreground">Blended {economics.blendedFirmRetentionPct}% retained</p>
                  </div>
                  <div className="rounded-lg border bg-muted/30 p-3">
                    <p className="text-[10px] font-semibold uppercase text-muted-foreground">+5% Split Shift Cost</p>
                    <p className="mt-1 font-mono text-lg font-bold text-rose-600 dark:text-rose-400">
                      -{formatCurrency(economics.plus5PctShiftCostUsd, currency)}
                    </p>
                    <p className="text-[11px] text-muted-foreground">Monthly margin impact per +5% avg split</p>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/50 uppercase text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 text-left">Tier</th>
                        <th className="px-3 py-2 text-right">Accounts</th>
                        <th className="px-3 py-2 text-right">Share %</th>
                        <th className="px-3 py-2 text-right">Split (T / F)</th>
                        <th className="px-3 py-2 text-right">Gross Pool</th>
                        <th className="px-3 py-2 text-right">Trader Payout</th>
                        <th className="px-3 py-2 text-right">Firm Retained</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y font-mono">
                      {economics.distribution.map((d) => (
                        <tr key={d.tierId}>
                          <td className="px-3 py-2 font-sans font-semibold">{d.tierName}</td>
                          <td className="px-3 py-2 text-right">{d.accountCount}</td>
                          <td className="px-3 py-2 text-right">{d.accountSharePct}%</td>
                          <td className="px-3 py-2 text-right">{d.traderSplitPct}% / {d.firmRetentionPct}%</td>
                          <td className="px-3 py-2 text-right">{formatCurrency(d.allocatedGrossProfitUsd, currency)}</td>
                          <td className="px-3 py-2 text-right">{formatCurrency(d.traderPayoutUsd, currency)}</td>
                          <td className="px-3 py-2 text-right text-emerald-600 dark:text-emerald-400 font-semibold">
                            {formatCurrency(d.firmRetainedUsd, currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </PageContent>

      {/* Gate Inspection Dialog */}
      <Dialog open={Boolean(inspectTarget)} onOpenChange={(o) => !o && setInspectTarget(null)}>
        <DialogContent className="max-w-lg">
          {inspectTarget ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-base">
                  <ShieldCheck className="h-5 w-5 text-emerald-600" />
                  First-Payout Gate Inspection: {inspectTarget.progress.accountId}
                </DialogTitle>
                <DialogDescription>
                  {inspectTarget.progress.traderName} · {inspectTarget.tierName} ({inspectTarget.traderSplitPct}% split)
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 text-xs">
                <div className={cn("flex items-start gap-2.5 rounded-md border p-3", inspectTarget.holdBucket !== "on_hold" ? "border-emerald-500/30 bg-emerald-500/10" : "border-amber-500/30 bg-amber-500/10")}>
                  {inspectTarget.holdBucket !== "on_hold" ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  )}
                  <div>
                    <p className="font-semibold">{inspectTarget.holdSummary}</p>
                    {eligibilityReason ? <p className="text-muted-foreground">{eligibilityReason}</p> : null}
                  </div>
                </div>
                <div className="divide-y rounded-lg border">
                  <div className="flex justify-between px-3 py-2">
                    <span>Min Trading Days</span>
                    <span className="font-mono flex items-center gap-1">
                      {inspectTarget.progress.tradingDays} / {inspectTarget.progress.firstPayoutHold.conditions.minTradingDays}
                      {inspectTarget.daysRemaining === 0 ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> : <XCircle className="h-3.5 w-3.5 text-rose-500" />}
                    </span>
                  </div>
                  <div className="flex justify-between px-3 py-2">
                    <span>Cumulative Profit %</span>
                    <span className="font-mono flex items-center gap-1">
                      {inspectTarget.progress.cumulativeProfitPct.toFixed(1)}% / +{inspectTarget.progress.firstPayoutHold.conditions.minProfitPct}%
                      {inspectTarget.profitRemainingPct === 0 ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> : <XCircle className="h-3.5 w-3.5 text-rose-500" />}
                    </span>
                  </div>
                  <div className="flex justify-between px-3 py-2">
                    <span>Profitable Cycles</span>
                    <span className="font-mono flex items-center gap-1">
                      {inspectTarget.progress.profitableCycles} / {inspectTarget.progress.firstPayoutHold.conditions.minProfitableCycles}
                      {inspectTarget.cyclesRemaining === 0 ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> : <XCircle className="h-3.5 w-3.5 text-rose-500" />}
                    </span>
                  </div>
                  <div className="flex justify-between px-3 py-2">
                    <span>Breaches / KYC Status</span>
                    <span className="font-mono capitalize">
                      {inspectTarget.progress.totalBreaches + inspectTarget.openBreachesCount} breach(es) · KYC {inspectTarget.kycStatus}
                    </span>
                  </div>
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" size="sm" onClick={() => setInspectTarget(null)}>Close</Button>
                {inspectTarget.holdBucket !== "released" ? (
                  <Button
                    size="sm"
                    disabled={!canUpdate}
                    onClick={() => {
                      const id = inspectTarget.progress.accountId;
                      setInspectTarget(null);
                      openReleaseDialog([id]);
                    }}
                  >
                    <Unlock className="mr-1.5 h-3.5 w-3.5" /> Authorize Release
                  </Button>
                ) : null}
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Single / Bulk Release Hold Confirmation */}
      <AlertDialog open={releaseOpen} onOpenChange={setReleaseOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <Unlock className="h-5 w-5 text-amber-600" />
              Release First-Payout Hold ({releaseTargets.length})
            </AlertDialogTitle>
            <AlertDialogDescription>
              Authorizing hold release for{" "}
              <span className="font-mono font-semibold text-foreground">
                {releaseTargets.length === 1 ? releaseTargets[0] : `${releaseTargets.length} selected accounts`}
              </span>
              . Mandatory justification is recorded in the audit trail.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-1.5 py-2">
            <Label htmlFor="pst-release-note" className="text-xs font-medium">
              Audit Justification (min 8 characters)
            </Label>
            <Input
              id="pst-release-note"
              value={releaseNote}
              onChange={(e) => setReleaseNote(e.target.value)}
              placeholder="e.g., Identity verified and trading journal cleared"
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmRelease}>
              Confirm &amp; Record Audit
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Full Create / Edit Tier Modal */}
      <Dialog open={tierModalOpen} onOpenChange={setTierModalOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingTier ? "Edit Profit-Split Tier" : "Add Profit-Split Tier"}</DialogTitle>
            <DialogDescription>Configure split percentage, progression threshold, first-payout hold, and all 5 perks.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="space-y-1">
              <Label className="text-xs">Tier Name</Label>
              <Input value={tierForm.name} onChange={(e) => setTierForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g., VIP Diamond" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Description</Label>
              <Input value={tierForm.description} onChange={(e) => setTierForm((f) => ({ ...f, description: e.target.value }))} placeholder="Qualification and reward summary" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Trader Split %</Label>
                <Input type="number" value={tierForm.traderSplitPct} onChange={(e) => setTierForm((f) => ({ ...f, traderSplitPct: Number(e.target.value) || 0 }))} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Min Cumulative Profit %</Label>
                <Input type="number" value={tierForm.minProfitPct} onChange={(e) => setTierForm((f) => ({ ...f, minProfitPct: Number(e.target.value) || 0 }))} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Hold Min Trading Days</Label>
                <Input type="number" value={tierForm.holdMinDays} onChange={(e) => setTierForm((f) => ({ ...f, holdMinDays: Number(e.target.value) || 0 }))} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Hold Min Profit %</Label>
                <Input type="number" value={tierForm.holdMinProfitPct} onChange={(e) => setTierForm((f) => ({ ...f, holdMinProfitPct: Number(e.target.value) || 0 }))} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Hold Min Cycles</Label>
                <Input type="number" value={tierForm.holdMinCycles} onChange={(e) => setTierForm((f) => ({ ...f, holdMinCycles: Number(e.target.value) || 1 }))} />
              </div>
              <div className="flex items-end justify-between rounded-lg border px-3 py-2">
                <span>Require 0 Breaches</span>
                <Switch checked={tierForm.requireZeroBreaches} onCheckedChange={(c) => setTierForm((f) => ({ ...f, requireZeroBreaches: c }))} />
              </div>
            </div>
            <div className="space-y-2 rounded-lg border p-3">
              <p className="font-semibold">Unlocked Perks</p>
              <div className="grid grid-cols-2 gap-2">
                <div className="flex items-center justify-between"><span>Express Payout</span><Switch checked={tierForm.expressPayout} onCheckedChange={(c) => setTierForm((f) => ({ ...f, expressPayout: c }))} /></div>
                <div className="flex items-center justify-between"><span>Weekend Pass</span><Switch checked={tierForm.weekendPass} onCheckedChange={(c) => setTierForm((f) => ({ ...f, weekendPass: c }))} /></div>
                <div className="flex items-center justify-between"><span>Priority Support</span><Switch checked={tierForm.prioritySupport} onCheckedChange={(c) => setTierForm((f) => ({ ...f, prioritySupport: c }))} /></div>
                <div className="flex items-center justify-between"><span>Custom Leverage</span><Switch checked={tierForm.customLeverage} onCheckedChange={(c) => setTierForm((f) => ({ ...f, customLeverage: c }))} /></div>
                <div className="col-span-2 flex items-center justify-between"><span>Dedicated Account Manager</span><Switch checked={tierForm.dedicatedAccountManager} onCheckedChange={(c) => setTierForm((f) => ({ ...f, dedicatedAccountManager: c }))} /></div>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTierModalOpen(false)}>Cancel</Button>
            <Button onClick={handleSaveTier}>{editingTier ? "Save Tier" : "Create Tier"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
