"use client";

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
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

export function TenantRiskPage() {
  const { router, navigate } = usePlatform();
  const profiles = useTenantRiskProfiles();
  const tenantFilter = router.params.tenant || "";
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

  const filtered = useMemo(
    () =>
      profiles.filter((p) => {
        if (tenantFilter && p.tenantId !== tenantFilter) return false;
        const matchesTier = tierFilter === "all" || p.riskTier === tierFilter;
        const matchesStatus = statusFilter === "all" || p.status === statusFilter;
        return matchesTier && matchesStatus;
      }),
    [profiles, tenantFilter, tierFilter, statusFilter],
  );

  const totalWatchlist = profiles.filter(
    (p) => p.status === "Watchlist" || p.status === "Breached" || p.status === "Frozen",
  ).length;
  const totalCapitalCap = profiles.reduce((acc, p) => acc + p.fundedCapitalCapUsd, 0);
  const avgDrawdown =
    profiles.length > 0
      ? (profiles.reduce((acc, p) => acc + p.maxFleetDrawdownPct, 0) / profiles.length).toFixed(1)
      : "0";
  const autoLiqCount = profiles.filter((p) => p.autoLiquidationEnabled).length;

  const openEdit = (p: TenantRiskProfile) => {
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
    setIsEditDialogOpen(true);
  };

  const handleSave = () => {
    if (!selectedProfile) return;
    const patch: Partial<TenantRiskProfile> = {
      maxFleetDrawdownPct: Number.parseFloat(editMaxDd),
      dailyLossLimitUsd: Number.parseFloat(editDailyLoss),
      fundedCapitalCapUsd: Number.parseFloat(editFundedCap),
      maxLeverage: Number.parseInt(editLeverage, 10),
      marginCallThresholdPct: Number.parseInt(editMarginCall, 10),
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

    const res = updateTenantRiskProfile(selectedProfile.tenantId, patch);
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
            className="font-medium text-foreground underline-offset-2 hover:underline text-start"
          >
            {p.tenantName}
          </button>
          <div className="text-[11px] text-muted-foreground font-mono">{p.tenantId}</div>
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
        <span className="tabular-nums whitespace-nowrap" title={formatCurrency(p.dailyLossLimitUsd)}>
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
        <span className="tabular-nums whitespace-nowrap" title={formatCurrency(p.fundedCapitalCapUsd)}>
          ${formatCompact(p.fundedCapitalCapUsd)}
        </span>
      ),
    },
    {
      key: "maxLeverage",
      header: "Lev",
      sortValue: (p) => p.maxLeverage,
      cell: (p) => <span className="font-mono text-xs whitespace-nowrap">1:{p.maxLeverage}</span>,
    },
    {
      key: "bridgeMode",
      header: "Bridge",
      sortValue: (p) => p.bridgeMode,
      cell: (p) => (
        <div className="flex items-center gap-1 whitespace-nowrap">
          <Badge variant="outline" className="text-[11px]">{p.bridgeMode}</Badge>
          {!p.autoLiquidationEnabled ? (
            <Badge variant="secondary" className="text-[10px]">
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
      cell: (p) => (
        <div className="flex justify-end gap-1 whitespace-nowrap">
          {p.status !== "Frozen" ? (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 w-7 p-0 text-rose-600 hover:text-rose-700"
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
            <Sliders className="h-3 w-3 me-1" /> Configure
          </Button>
        </div>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Tenant Risk & Capital Limits"
        description="Govern prop firm capital exposure, fleet drawdown ceilings, leverage caps, and automated liquidation parameters."
        icon={ShieldAlert}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {tenantFilter && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate("tenant-risk")}
              >
                Show all tenants
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                navigate(
                  "tenant-contracts",
                  tenantFilter ? { tenant: tenantFilter } : undefined,
                )
              }
            >
              Contracts & Quotas
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("fleet-risk-exposure")}
            >
              <TrendingUp className="h-3.5 w-3.5 me-1.5" />
              Fleet Risk Exposure
              <ArrowUpRight className="h-3.5 w-3.5 ms-1" />
            </Button>
          </div>
        }
      />
      <PageContent>
        <div className="grid gap-4 md:grid-cols-4">
          <MetricCard
            label="Monitored Tenants"
            value={profiles.length}
            icon={Activity}
            deltaLabel="Active risk envelopes"
            onClick={() => {
              setTierFilter("all");
              setStatusFilter("all");
            }}
          />
          <MetricCard
            label="Watchlist / Breached"
            value={totalWatchlist}
            icon={AlertTriangle}
            tone={totalWatchlist > 0 ? "warning" : "positive"}
            deltaLabel={totalWatchlist > 0 ? "Click to filter escalated" : "All firms within bounds"}
            onClick={() =>
              setStatusFilter((prev) => (prev === "Watchlist" ? "all" : "Watchlist"))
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
          onRowClick={(p) => openEdit(p)}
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
                <SelectTrigger className="h-8 w-40 text-xs" aria-label="Filter by risk status">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="Normal">Normal</SelectItem>
                  <SelectItem value="Watchlist">Watchlist</SelectItem>
                  <SelectItem value="Breached">Breached</SelectItem>
                  <SelectItem value="Frozen">Frozen</SelectItem>
                </SelectContent>
              </Select>
            </div>
          }
        />

        {/* Edit Risk Profile Dialog */}
        <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Configure Tenant Risk Limits</DialogTitle>
              <DialogDescription>
                Adjust capital drawdown caps, leverage limits, and bridge routing for{" "}
                {selectedProfile?.tenantName}.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2">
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
              `Funded capital cap: $${formatCompact(freezeTarget.profile.fundedCapitalCapUsd)}`,
              `Bridge mode: ${freezeTarget.patch.bridgeMode ?? freezeTarget.profile.bridgeMode}`,
              "Existing open positions stay monitored by the risk engine",
            ]}
            requireReason={true}
            tenantId={freezeTarget.profile.tenantId}
            onExecute={async (reason) => {
              const res = updateTenantRiskProfile(freezeTarget.profile.tenantId, {
                ...freezeTarget.patch,
                notes: reason
                  ? `${reason}${freezeTarget.patch.notes ? ` · ${freezeTarget.patch.notes}` : ""}`
                  : freezeTarget.patch.notes,
              });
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
