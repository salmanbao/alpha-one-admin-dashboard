"use client";

/**
 * Tenant Risk & Capital Limits — Terra Operations Control Plane.
 *
 * Govern prop firm capital exposure, fleet drawdown ceilings, leverage caps,
 * and automated liquidation parameters with 2FA escalation and RBAC gating.
 */

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { Page, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge, formatCurrency, formatCompact } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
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
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  Sliders,
  Activity,
  TrendingUp,
  ArrowUpRight,
  Snowflake,
  RotateCcw,
  Sparkles,
  Lock,
} from "lucide-react";
import {
  useTenantRiskProfiles,
  updateTenantRiskProfile,
  type TenantRiskProfile,
  type RiskTier,
  type BridgeMode,
  type RiskStatus,
} from "@/lib/platform/tenant-risk-store";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const tierTone = (tier: RiskTier) =>
  tier === "Conservative"
    ? "success"
    : tier === "Balanced"
      ? "info"
      : tier === "Aggressive"
        ? "warning"
        : "danger";

const statusTone = (status: RiskStatus) =>
  status === "Normal"
    ? "success"
    : status === "Watchlist"
      ? "warning"
      : "danger";

const isEscalatedStatus = (status: RiskStatus) =>
  status === "Watchlist" || status === "Breached" || status === "Frozen";

export function TenantRiskPage() {
  const { router, navigate, user } = usePlatform();
  const { data: hydrated, loading, error, retry } = useAsyncMock(
    () => mockAsync(() => true, { delayMs: 220 }),
    [],
  );
  const profiles = useTenantRiskProfiles();
  const tenantFilter = router.params.tenant || "";

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnlyRole = roleProfile.accessLevel === "Read-only review";
  const canManageRisk = !isReadOnlyRole && can("platform.tenants.manage", user);

  const [tierFilter, setTierFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const [selectedProfile, setSelectedProfile] = useState<TenantRiskProfile | null>(null);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);

  // Pending sensitive freeze confirmation (never nested with edit dialog)
  const [freezeTarget, setFreezeTarget] = useState<{
    profile: TenantRiskProfile;
    patch: Partial<TenantRiskProfile>;
  } | null>(null);

  // Edit form state
  const [editMaxDd, setEditMaxDd] = useState("10");
  const [editDailyLoss, setEditDailyLoss] = useState("150000");
  const [editFundedCap, setEditFundedCap] = useState("10000000");
  const [editLeverage, setEditLeverage] = useState("100");
  const [editMarginCall, setEditMarginCall] = useState("80");
  const [editTier, setEditTier] = useState<RiskTier>("Balanced");
  const [editBridge, setEditBridge] = useState<BridgeMode>("Hybrid");
  const [editAutoLiq, setEditAutoLiq] = useState(true);
  const [editStatus, setEditStatus] = useState<RiskStatus>("Normal");
  const [editNotes, setEditNotes] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const filtered = useMemo(
    () =>
      profiles.filter((p) => {
        if (tenantFilter && p.tenantId !== tenantFilter) return false;
        const matchesTier = tierFilter === "all" || p.riskTier === tierFilter;
        const matchesStatus =
          statusFilter === "all"
            ? true
            : statusFilter === "attention"
              ? isEscalatedStatus(p.status)
              : p.status === statusFilter;
        return matchesTier && matchesStatus;
      }),
    [profiles, tenantFilter, tierFilter, statusFilter],
  );

  const totalAttention = profiles.filter((p) => isEscalatedStatus(p.status)).length;
  const totalCapitalCap = profiles.reduce((acc, p) => acc + p.fundedCapitalCapUsd, 0);
  const avgDrawdown =
    profiles.length > 0
      ? (profiles.reduce((acc, p) => acc + p.maxFleetDrawdownPct, 0) / profiles.length).toFixed(1)
      : "0";
  const autoLiqCount = profiles.filter((p) => p.autoLiquidationEnabled).length;
  const hasFilters = tierFilter !== "all" || statusFilter !== "all" || Boolean(tenantFilter);

  const resetFilters = () => {
    setTierFilter("all");
    setStatusFilter("all");
    if (tenantFilter) navigate("tenant-risk", {}, { replace: true });
  };

  const postureTone: "success" | "warning" | "danger" =
    profiles.some((p) => p.status === "Breached" || p.status === "Frozen")
      ? "danger"
      : totalAttention > 0
        ? "warning"
        : "success";
  const postureLabel =
    totalAttention > 0
      ? `${totalAttention} escalated envelope${totalAttention === 1 ? "" : "s"}`
      : "All firms within bounds";

  const openEdit = (p: TenantRiskProfile) => {
    if (!canManageRisk) return;
    setSelectedProfile(p);
    setEditMaxDd(String(p.maxFleetDrawdownPct));
    setEditDailyLoss(String(p.dailyLossLimitUsd));
    setEditFundedCap(String(p.fundedCapitalCapUsd));
    setEditLeverage(String(p.maxLeverage));
    setEditMarginCall(String(p.marginCallThresholdPct));
    setEditTier(p.riskTier);
    setEditBridge(p.bridgeMode);
    setEditAutoLiq(p.autoLiquidationEnabled);
    setEditStatus(p.status);
    setEditNotes(p.notes ?? "");
    setFormError(null);
    setIsEditDialogOpen(true);
  };

  const handleSave = () => {
    if (!selectedProfile || !canManageRisk) return;

    const maxFleetDrawdownPct = Number.parseFloat(editMaxDd);
    const dailyLossLimitUsd = Number.parseFloat(editDailyLoss);
    const fundedCapitalCapUsd = Number.parseFloat(editFundedCap);
    const maxLeverage = Number.parseInt(editLeverage, 10);
    const marginCallThresholdPct = Number.parseInt(editMarginCall, 10);

    // Validate numeric bounds BEFORE opening SensitiveActionDialog or writing store
    let validationErr: string | null = null;
    if (!Number.isFinite(maxFleetDrawdownPct) || maxFleetDrawdownPct <= 0 || maxFleetDrawdownPct > 50) {
      validationErr = "Max fleet drawdown must be between 0.5% and 50%.";
    } else if (!Number.isFinite(maxLeverage) || maxLeverage < 1 || maxLeverage > 1000) {
      validationErr = "Max leverage must be between 1:1 and 1:1000.";
    } else if (!Number.isFinite(marginCallThresholdPct) || marginCallThresholdPct < 10 || marginCallThresholdPct > 99) {
      validationErr = "Margin call threshold must be between 10% and 99%.";
    } else if (!Number.isFinite(dailyLossLimitUsd) || dailyLossLimitUsd <= 0) {
      validationErr = "Daily loss limit must be a positive USD amount.";
    } else if (!Number.isFinite(fundedCapitalCapUsd) || fundedCapitalCapUsd <= 0) {
      validationErr = "Funded capital cap must be a positive USD amount.";
    } else if (dailyLossLimitUsd > fundedCapitalCapUsd) {
      validationErr = "Daily loss limit cannot exceed the funded capital cap.";
    }

    if (validationErr) {
      setFormError(validationErr);
      toast({
        title: "Invalid risk limits",
        description: validationErr,
        variant: "destructive",
      });
      return;
    }

    setFormError(null);
    const patch: Partial<TenantRiskProfile> = {
      maxFleetDrawdownPct,
      dailyLossLimitUsd,
      fundedCapitalCapUsd,
      maxLeverage,
      marginCallThresholdPct,
      riskTier: editTier,
      bridgeMode: editBridge,
      autoLiquidationEnabled: editAutoLiq,
      status: editStatus,
      notes: editNotes.trim() || undefined,
    };

    // Route new Frozen / Breached escalations through SensitiveActionDialog (2FA + reason)
    if (
      (patch.status === "Frozen" || patch.status === "Breached") &&
      selectedProfile.status !== patch.status
    ) {
      setIsEditDialogOpen(false);
      setFreezeTarget({ profile: selectedProfile, patch });
      return;
    }

    const res = updateTenantRiskProfile(selectedProfile.tenantId, patch, user.name);
    toast({
      title: res.title,
      description: res.description,
      variant: res.ok ? "default" : "destructive",
    });
    if (res.ok) {
      setIsEditDialogOpen(false);
    }
  };

  const columns: Column<TenantRiskProfile>[] = [
    {
      key: "tenantName",
      header: "Tenant",
      sortValue: (p) => p.tenantName,
      cell: (p) => (
        <div className="min-w-[130px]">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              navigate("tenant-detail", { id: p.tenantId });
            }}
            className="text-start font-medium text-foreground underline-offset-2 hover:underline"
          >
            {p.tenantName}
          </button>
          <div className="font-mono text-[11px] text-muted-foreground">{p.tenantId}</div>
        </div>
      ),
    },
    {
      key: "riskTier",
      header: "Tier",
      sortValue: (p) => p.riskTier,
      cell: (p) => <StatusBadge tone={tierTone(p.riskTier)}>{p.riskTier}</StatusBadge>,
    },
    {
      key: "maxFleetDrawdownPct",
      header: "Max DD",
      numeric: true,
      sortValue: (p) => p.maxFleetDrawdownPct,
      cell: (p) => <span className="font-semibold tabular-nums">{p.maxFleetDrawdownPct}%</span>,
    },
    {
      key: "dailyLossLimitUsd",
      header: "Daily Loss",
      numeric: true,
      sortValue: (p) => p.dailyLossLimitUsd,
      cell: (p) => (
        <span className="whitespace-nowrap tabular-nums" title={formatCurrency(p.dailyLossLimitUsd)}>
          ${formatCompact(p.dailyLossLimitUsd)}
        </span>
      ),
    },
    {
      key: "fundedCapitalCapUsd",
      header: "Cap",
      numeric: true,
      sortValue: (p) => p.fundedCapitalCapUsd,
      cell: (p) => (
        <span className="whitespace-nowrap tabular-nums" title={formatCurrency(p.fundedCapitalCapUsd)}>
          ${formatCompact(p.fundedCapitalCapUsd)}
        </span>
      ),
    },
    {
      key: "maxLeverage",
      header: "Lev",
      sortValue: (p) => p.maxLeverage,
      cell: (p) => <span className="whitespace-nowrap font-mono text-xs">1:{p.maxLeverage}</span>,
    },
    {
      key: "bridgeMode",
      header: "Bridge",
      sortValue: (p) => p.bridgeMode,
      cell: (p) => (
        <div className="flex items-center gap-1 whitespace-nowrap">
          <Badge variant="outline" className="text-[11px]">
            {p.bridgeMode}
          </Badge>
          {!p.autoLiquidationEnabled ? (
            <Badge variant="secondary" className="text-[11px]">
              Manual
            </Badge>
          ) : null}
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortValue: (p) => p.status,
      cell: (p) => <StatusBadge tone={statusTone(p.status)}>{p.status}</StatusBadge>,
    },
    {
      key: "actions",
      header: "",
      cell: (p) =>
        canManageRisk ? (
          <div className="flex justify-end gap-1 whitespace-nowrap">
            {p.status !== "Frozen" ? (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 w-7 p-0 text-rose-600 hover:text-rose-700 dark:text-rose-400"
                aria-label={`Freeze ${p.tenantName} risk ceiling`}
                title={`Freeze ${p.tenantName}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setFreezeTarget({ profile: p, patch: { status: "Frozen" } });
                }}
              >
                <Snowflake className="h-3.5 w-3.5" />
              </Button>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              className="h-7 px-2.5 text-xs whitespace-nowrap"
              onClick={(e) => {
                e.stopPropagation();
                openEdit(p);
              }}
            >
              <Sliders className="me-1 h-3 w-3" /> Configure
            </Button>
          </div>
        ) : (
          <span className="text-[11px] text-muted-foreground">View only</span>
        ),
    },
  ];

  return (
    <Page className="gap-5">
      <PageContent className="gap-5">
        {/* ══ Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  postureTone === "success"
                    ? "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300"
                    : postureTone === "warning"
                      ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      : "border-rose-600/30 bg-rose-500/10 text-rose-900 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    postureTone === "success"
                      ? "bg-emerald-600 dark:bg-emerald-400"
                      : postureTone === "warning"
                        ? "bg-amber-600 dark:bg-amber-400"
                        : "bg-rose-600 dark:bg-rose-400",
                  )}
                />
                {postureLabel}
              </span>
              <span className="font-mono text-[11px] text-muted-foreground">
                Fleet cap ${formatCompact(totalCapitalCap)}
              </span>
              {!canManageRisk ? (
                <Badge variant="outline" className="gap-1 text-[11px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Tenant Risk &amp; Capital Limits
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Govern prop firm capital exposure, fleet drawdown ceilings, leverage caps, and automated liquidation parameters.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
              onClick={() => navigate("ai-copilot")}
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs whitespace-nowrap"
              onClick={() =>
                navigate(
                  "tenant-contracts",
                  tenantFilter ? { tenant: tenantFilter } : undefined,
                )
              }
            >
              Contracts &amp; Quotas
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1 text-xs whitespace-nowrap"
              onClick={() => navigate("fleet-risk-exposure")}
            >
              <TrendingUp className="h-3.5 w-3.5" />
              Fleet Risk Exposure
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </header>

        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={hydrated !== undefined}
          loadingLabel="Loading tenant risk profiles…"
        >
          {/* 4-col Roomy KPI Strip */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard
              label="Monitored Tenants"
              value={profiles.length}
              icon={Activity}
              deltaLabel="Active risk envelopes"
              onClick={resetFilters}
            />
            <MetricCard
              label="Watchlist / Breached"
              value={totalAttention}
              icon={AlertTriangle}
              tone={totalAttention > 0 ? "warning" : "positive"}
              deltaLabel={
                totalAttention > 0
                  ? "Click to filter escalated"
                  : "All firms within bounds"
              }
              onClick={() =>
                setStatusFilter((prev) => (prev === "attention" ? "all" : "attention"))
              }
            />
            <MetricCard
              label="Avg Drawdown Ceiling"
              value={`${avgDrawdown}%`}
              icon={ShieldCheck}
              deltaLabel={`Fleet cap: $${formatCompact(totalCapitalCap)}`}
            />
            <MetricCard
              label="Auto-Liquidation Coverage"
              value={`${autoLiqCount}/${profiles.length}`}
              icon={ShieldAlert}
              tone={autoLiqCount === profiles.length ? "positive" : "warning"}
              deltaLabel={
                autoLiqCount === profiles.length
                  ? "100% automated margin enforcement"
                  : `${profiles.length - autoLiqCount} tenant(s) on manual review`
              }
            />
          </div>

          <DataTable
            data={filtered}
            columns={columns}
            rowKey={(p) => p.tenantId}
            searchPlaceholder="Search firm name or tenant ID…"
            searchableText={(p) =>
              `${p.tenantName} ${p.tenantId} ${p.riskTier} ${p.bridgeMode} ${p.status}`
            }
            pageSize={10}
            onRowClick={canManageRisk ? (p) => openEdit(p) : undefined}
            emptyTitle="No risk profiles match filters"
            emptyDescription="Adjust the risk tier, status, or tenant filter to view other envelopes."
            emptyAction={
              hasFilters ? (
                <Button size="sm" variant="outline" onClick={resetFilters}>
                  Reset filters
                </Button>
              ) : undefined
            }
            exportCsv={{
              filename: "tenant-risk-limits.csv",
              headers: [
                "Tenant ID",
                "Tenant Name",
                "Risk Tier",
                "Max Drawdown %",
                "Daily Loss Limit USD",
                "Funded Capital Cap USD",
                "Max Leverage",
                "Margin Call %",
                "Bridge Mode",
                "Auto Liquidation",
                "Status",
              ],
              toRow: (p) => [
                p.tenantId,
                p.tenantName,
                p.riskTier,
                String(p.maxFleetDrawdownPct),
                String(p.dailyLossLimitUsd),
                String(p.fundedCapitalCapUsd),
                `1:${p.maxLeverage}`,
                String(p.marginCallThresholdPct),
                p.bridgeMode,
                p.autoLiquidationEnabled ? "Enabled" : "Disabled",
                p.status,
              ],
            }}
            toolbar={
              <div className="flex flex-wrap items-center gap-2">
                <Select value={tierFilter} onValueChange={setTierFilter}>
                  <SelectTrigger className="h-8 w-40 text-xs" aria-label="Filter by risk tier">
                    <SelectValue placeholder="Risk Tier" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Tiers</SelectItem>
                    <SelectItem value="Conservative">Conservative</SelectItem>
                    <SelectItem value="Balanced">Balanced</SelectItem>
                    <SelectItem value="Aggressive">Aggressive</SelectItem>
                    <SelectItem value="Restricted">Restricted</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="h-8 w-48 text-xs" aria-label="Filter by risk status">
                    <SelectValue placeholder="Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Statuses</SelectItem>
                    <SelectItem value="attention">Escalated (Watch/Breach/Frozen)</SelectItem>
                    <SelectItem value="Normal">Normal</SelectItem>
                    <SelectItem value="Watchlist">Watchlist</SelectItem>
                    <SelectItem value="Breached">Breached</SelectItem>
                    <SelectItem value="Frozen">Frozen</SelectItem>
                  </SelectContent>
                </Select>
                {hasFilters ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 gap-1 text-xs"
                    onClick={resetFilters}
                  >
                    <RotateCcw className="h-3 w-3" /> Reset filters
                  </Button>
                ) : null}
              </div>
            }
          />
        </PageAsyncBoundary>

        {/* Edit Risk Profile Dialog */}
        <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle className="font-serif">Configure Tenant Risk Limits</DialogTitle>
              <DialogDescription>
                Adjust capital drawdown caps, leverage limits, and bridge routing for{" "}
                {selectedProfile?.tenantName}.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2">
              {formError ? (
                <div
                  role="alert"
                  className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
                >
                  {formError}
                </div>
              ) : null}

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="risk-tier">Risk Tier</Label>
                  <Select value={editTier} onValueChange={(v) => setEditTier(v as RiskTier)}>
                    <SelectTrigger id="risk-tier">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Conservative">Conservative</SelectItem>
                      <SelectItem value="Balanced">Balanced</SelectItem>
                      <SelectItem value="Aggressive">Aggressive</SelectItem>
                      <SelectItem value="Restricted">Restricted</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="risk-status">Risk Status</Label>
                  <Select value={editStatus} onValueChange={(v) => setEditStatus(v as RiskStatus)}>
                    <SelectTrigger id="risk-status">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Normal">Normal</SelectItem>
                      <SelectItem value="Watchlist">Watchlist</SelectItem>
                      <SelectItem value="Breached">Breached (Requires 2FA)</SelectItem>
                      <SelectItem value="Frozen">Frozen (Requires 2FA)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="max-dd">Max Drawdown (%)</Label>
                  <Input
                    id="max-dd"
                    value={editMaxDd}
                    onChange={(e) => setEditMaxDd(e.target.value)}
                    type="number"
                    step="0.5"
                    min="0.5"
                    max="50"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="max-lev">Max Leverage (1:X)</Label>
                  <Input
                    id="max-lev"
                    value={editLeverage}
                    onChange={(e) => setEditLeverage(e.target.value)}
                    type="number"
                    min="1"
                    max="1000"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="margin-call">Margin Call (%)</Label>
                  <Input
                    id="margin-call"
                    value={editMarginCall}
                    onChange={(e) => setEditMarginCall(e.target.value)}
                    type="number"
                    min="10"
                    max="99"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="daily-loss">Daily Loss Limit (USD)</Label>
                  <Input
                    id="daily-loss"
                    value={editDailyLoss}
                    onChange={(e) => setEditDailyLoss(e.target.value)}
                    type="number"
                    min="1"
                    step="10000"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="funded-cap">Funded Capital Cap (USD)</Label>
                  <Input
                    id="funded-cap"
                    value={editFundedCap}
                    onChange={(e) => setEditFundedCap(e.target.value)}
                    type="number"
                    min="1"
                    step="500000"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="bridge-mode">Bridge Routing Mode</Label>
                <Select value={editBridge} onValueChange={(v) => setEditBridge(v as BridgeMode)}>
                  <SelectTrigger id="bridge-mode">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="STP">STP (Straight-Through)</SelectItem>
                    <SelectItem value="A-Book">A-Book (Direct LP)</SelectItem>
                    <SelectItem value="Hybrid">Hybrid A/B Book</SelectItem>
                    <SelectItem value="Direct-LP">Direct Institutional LP</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center justify-between rounded-lg border p-3">
                <div>
                  <Label htmlFor="auto-liq" className="text-sm font-medium">
                    Auto-Liquidation Engine
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    Automatically close positions when accounts breach drawdown thresholds.
                  </p>
                </div>
                <Switch
                  id="auto-liq"
                  checked={editAutoLiq}
                  onCheckedChange={setEditAutoLiq}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="risk-notes">Risk Desk Notes</Label>
                <Textarea
                  id="risk-notes"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Optional underwriting or exposure review notes…"
                  rows={2}
                />
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setIsEditDialogOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleSave}>Save Risk Limits</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Sensitive Action Confirmation for Freezing / Marking Breached */}
        {freezeTarget ? (
          <SensitiveActionDialog
            open={true}
            onOpenChange={(open) => {
              if (!open) setFreezeTarget(null);
            }}
            actionKey="tenant.risk_freeze"
            title={`Escalate ${freezeTarget.profile.tenantName} to ${freezeTarget.patch.status}`}
            consequence={`New funded capital allocations and order routing for ${freezeTarget.profile.tenantName} will be restricted immediately.`}
            blastRadius={[
              `Funded capital cap: $${formatCompact(freezeTarget.patch.fundedCapitalCapUsd ?? freezeTarget.profile.fundedCapitalCapUsd)}`,
              `Bridge mode: ${freezeTarget.patch.bridgeMode ?? freezeTarget.profile.bridgeMode}`,
              "Existing open positions stay monitored by the risk engine",
            ]}
            requireReason={true}
            tenantId={freezeTarget.profile.tenantId}
            onExecute={async (reason) => {
              const res = updateTenantRiskProfile(
                freezeTarget.profile.tenantId,
                {
                  ...freezeTarget.patch,
                  notes: reason
                    ? `${reason}${freezeTarget.patch.notes ? ` · ${freezeTarget.patch.notes}` : ""}`
                    : freezeTarget.patch.notes,
                },
                user.name,
              );
              toast({
                title: res.title,
                description: res.description,
                variant: res.ok ? "default" : "destructive",
              });
            }}
          />
        ) : null}
      </PageContent>
    </Page>
  );
}
