"use client";

import { useState } from "react";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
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
import { ShieldAlert, ShieldCheck, AlertTriangle, Sliders, Activity, RefreshCw } from "lucide-react";
import { useTenantRiskProfiles, updateTenantRiskProfile, type TenantRiskProfile } from "@/lib/platform/tenant-risk-store";
import { toast } from "@/hooks/use-toast";

export function TenantRiskPage() {
  const profiles = useTenantRiskProfiles();
  const [search, setSearch] = useState("");
  const [tierFilter, setTierFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const [selectedProfile, setSelectedProfile] = useState<TenantRiskProfile | null>(null);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);

  // Edit form state
  const [editMaxDd, setEditMaxDd] = useState("12");
  const [editDailyLoss, setEditDailyLoss] = useState("150000");
  const [editLeverage, setEditLeverage] = useState("100");
  const [editTier, setEditTier] = useState<TenantRiskProfile["riskTier"]>("Balanced");
  const [editBridge, setEditBridge] = useState<TenantRiskProfile["bridgeMode"]>("Hybrid");
  const [editAutoLiq, setEditAutoLiq] = useState(true);
  const [editStatus, setEditStatus] = useState<TenantRiskProfile["status"]>("Normal");

  const filtered = profiles.filter((p) => {
    const matchesSearch = p.tenantName.toLowerCase().includes(search.toLowerCase()) || p.tenantId.toLowerCase().includes(search.toLowerCase());
    const matchesTier = tierFilter === "all" || p.riskTier === tierFilter;
    const matchesStatus = statusFilter === "all" || p.status === statusFilter;
    return matchesSearch && matchesTier && matchesStatus;
  });

  const totalWatchlist = profiles.filter((p) => p.status === "Watchlist" || p.status === "Breached" || p.status === "Frozen").length;
  const avgDrawdown = profiles.length > 0 ? (profiles.reduce((acc, p) => acc + p.maxFleetDrawdownPct, 0) / profiles.length).toFixed(1) : "0";

  const openEdit = (p: TenantRiskProfile) => {
    setSelectedProfile(p);
    setEditMaxDd(String(p.maxFleetDrawdownPct));
    setEditDailyLoss(String(p.dailyLossLimitUsd));
    setEditLeverage(String(p.maxLeverage));
    setEditTier(p.riskTier);
    setEditBridge(p.bridgeMode);
    setEditAutoLiq(p.autoLiquidationEnabled);
    setEditStatus(p.status);
    setIsEditDialogOpen(true);
  };

  const handleSave = () => {
    if (!selectedProfile) return;
    const res = updateTenantRiskProfile(selectedProfile.tenantId, {
      maxFleetDrawdownPct: parseFloat(editMaxDd) || 12,
      dailyLossLimitUsd: parseFloat(editDailyLoss) || 100000,
      maxLeverage: parseInt(editLeverage, 10) || 100,
      riskTier: editTier,
      bridgeMode: editBridge,
      autoLiquidationEnabled: editAutoLiq,
      status: editStatus,
    });
    toast({ title: res.title, description: res.description });
    setIsEditDialogOpen(false);
  };

  const columns: Column<TenantRiskProfile>[] = [
    {
      id: "tenantName",
      header: "Prop Firm Tenant",
      accessor: (p) => (
        <div>
          <div className="font-medium text-foreground">{p.tenantName}</div>
          <div className="text-xs text-muted-foreground font-mono">{p.tenantId}</div>
        </div>
      ),
    },
    {
      id: "riskTier",
      header: "Risk Tier",
      accessor: (p) => {
        const tone = p.riskTier === "Conservative" ? "success" : p.riskTier === "Balanced" ? "info" : p.riskTier === "Aggressive" ? "warning" : "error";
        return <StatusBadge tone={tone} label={p.riskTier} />;
      },
    },
    {
      id: "maxFleetDrawdownPct",
      header: "Max Fleet Drawdown",
      accessor: (p) => <span className="font-semibold">{p.maxFleetDrawdownPct}%</span>,
    },
    {
      id: "dailyLossLimitUsd",
      header: "Daily Loss Limit",
      accessor: (p) => formatCurrency(p.dailyLossLimitUsd),
    },
    {
      id: "maxLeverage",
      header: "Max Leverage",
      accessor: (p) => <span className="font-mono">1:{p.maxLeverage}</span>,
    },
    {
      id: "bridgeMode",
      header: "Bridge Routing",
      accessor: (p) => <Badge variant="outline">{p.bridgeMode}</Badge>,
    },
    {
      id: "status",
      header: "Risk Status",
      accessor: (p) => {
        const tone = p.status === "Normal" ? "success" : p.status === "Watchlist" ? "warning" : "error";
        return <StatusBadge tone={tone} label={p.status} />;
      },
    },
    {
      id: "actions",
      header: "",
      accessor: (p) => (
        <Button variant="outline" size="sm" onClick={() => openEdit(p)}>
          <Sliders className="h-3.5 w-3.5 mr-1" /> Configure Limits
        </Button>
      ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title="Tenant Risk & Capital Limits"
        description="Govern prop firm capital exposure, fleet drawdown ceilings, leverage caps, and automated liquidation parameters."
        icon={ShieldAlert}
      />
      <PageContent>
        <div className="grid gap-4 md:grid-cols-4 mb-6">
          <MetricCard
            label="Monitored Tenants"
            value={profiles.length}
            icon={Activity}
            change="+1 this week"
            trend="up"
          />
          <MetricCard
            label="Watchlist / Breached"
            value={totalWatchlist}
            icon={AlertTriangle}
            change={totalWatchlist > 0 ? "Requires attention" : "All clear"}
            trend={totalWatchlist > 0 ? "down" : "neutral"}
          />
          <MetricCard
            label="Avg Fleet Drawdown Cap"
            value={`${avgDrawdown}%`}
            icon={ShieldCheck}
            change="Platform baseline: 12%"
            trend="neutral"
          />
          <MetricCard
            label="Auto-Liquidation Engine"
            value="Active"
            icon={RefreshCw}
            change="Latency < 12ms"
            trend="up"
          />
        </div>

        <div className="flex flex-col md:flex-row gap-3 items-center justify-between mb-4">
          <div className="flex items-center gap-3 w-full md:w-auto">
            <Input
              placeholder="Search tenants..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full md:w-64"
            />
            <Select value={tierFilter} onValueChange={setTierFilter}>
              <SelectTrigger className="w-40">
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
              <SelectTrigger className="w-40">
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
        </div>

        <div className="rounded-xl border bg-card text-card-foreground shadow-sm">
          <DataTable data={filtered} columns={columns} pagination={true} pageSize={10} />
        </div>

        {/* Edit Risk Profile Dialog */}
        <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Configure Tenant Risk Limits</DialogTitle>
              <DialogDescription>
                Adjust capital drawdown caps, leverage limits, and bridge routing for {selectedProfile?.tenantName}.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2">
              <div className="space-y-2">
                <Label>Risk Tier</Label>
                <Select value={editTier} onValueChange={(v) => setEditTier(v as TenantRiskProfile["riskTier"])}>
                  <SelectTrigger>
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

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label>Max Fleet Drawdown (%)</Label>
                  <Input value={editMaxDd} onChange={(e) => setEditMaxDd(e.target.value)} type="number" step="0.5" />
                </div>
                <div className="space-y-2">
                  <Label>Max Leverage (1:X)</Label>
                  <Input value={editLeverage} onChange={(e) => setEditLeverage(e.target.value)} type="number" />
                </div>
              </div>

              <div className="space-y-2">
                <Label>Daily Loss Limit (USD)</Label>
                <Input value={editDailyLoss} onChange={(e) => setEditDailyLoss(e.target.value)} type="number" step="10000" />
              </div>

              <div className="space-y-2">
                <Label>Bridge Routing Mode</Label>
                <Select value={editBridge} onValueChange={(v) => setEditBridge(v as TenantRiskProfile["bridgeMode"])}>
                  <SelectTrigger>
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

              <div className="space-y-2">
                <Label>Risk Status</Label>
                <Select value={editStatus} onValueChange={(v) => setEditStatus(v as TenantRiskProfile["status"])}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Normal">Normal</SelectItem>
                    <SelectItem value="Watchlist">Watchlist</SelectItem>
                    <SelectItem value="Breached">Breached</SelectItem>
                    <SelectItem value="Frozen">Frozen (Emergency)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center justify-between pt-2">
                <div>
                  <Label className="text-sm font-medium">Auto-Liquidation Engine</Label>
                  <p className="text-xs text-muted-foreground">Automatically liquidate breaching accounts instantly.</p>
                </div>
                <Switch checked={editAutoLiq} onCheckedChange={setEditAutoLiq} />
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setIsEditDialogOpen(false)}>Cancel</Button>
              <Button onClick={handleSave}>Save Risk Limits</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </PageContent>
    </Page>
  );
}
