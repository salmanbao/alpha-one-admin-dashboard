"use client";

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import {
  tradingAccounts,
  breaches,
  positions,
} from "@/lib/platform/mock-data";
import {
  computeFleetRiskExposure,
  type TenantRiskExposureRow,
} from "@/lib/platform/fleet-governance";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { BarSeries } from "@/components/platform/charts";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge, formatCurrency, formatCompact } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { exportToCsv } from "@/lib/platform/export-utils";
import { updateTenantRiskProfile, useTenantRiskProfiles } from "@/lib/platform/tenant-risk-store";
import { updateTenant } from "@/lib/platform/tenant-store";
import { recordAudit } from "@/lib/platform/console-store";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { toast } from "@/hooks/use-toast";
import {
  ShieldAlert,
  DollarSign,
  TrendingUp,
  Users,
  AlertTriangle,
  Download,
  SlidersHorizontal,
  ArrowUpRight,
  PauseCircle,
  Gauge,
} from "lucide-react";

type TierFilter = "all" | "critical" | "elevated" | "healthy";

export function FleetRiskExposurePage() {
  const { user, navigate } = usePlatform();
  const tenants = useTenants();
  const riskProfiles = useTenantRiskProfiles();
  const [tierFilter, setTierFilter] = useState<TierFilter>("all");
  const [selectedTenantId, setSelectedTenantId] = useState<string | null>(null);
  const [throttleLeverage, setThrottleLeverage] = useState("30");
  const [haltTargetRow, setHaltTargetRow] = useState<TenantRiskExposureRow | null>(null);

  const summary = useMemo(
    () => computeFleetRiskExposure(tenants, tradingAccounts, breaches, positions),
    [tenants],
  );

  const selectedRow = summary.rows.find((r) => r.tenantId === selectedTenantId) ?? null;
  const selectedProfile = riskProfiles.find((p) => p.tenantId === selectedTenantId) ?? null;

  const handleThrottleLeverage = () => {
    if (!selectedRow) return;
    const lev = Math.max(1, Math.min(500, Number(throttleLeverage) || 30));
    const res = updateTenantRiskProfile(selectedRow.tenantId, {
      maxLeverage: lev,
      riskTier: "Restricted",
      status: "Watchlist",
    });
    if (res.ok) {
      recordAudit({
        actor: user.name,
        action: "risk.leverage_throttled",
        target: selectedRow.tenantId,
        tenantId: selectedRow.tenantId,
        severity: "warning",
        detail: `Throttled max leverage for ${selectedRow.tenantName} to 1:${lev} from Fleet Risk Exposure console.`,
      });
      toast({
        title: "Max leverage throttled",
        description: `${selectedRow.tenantName} capped at 1:${lev} leverage (Watchlist).`,
      });
    }
  };

  const handleHaltNewEvaluations = (row: TenantRiskExposureRow, reason?: string) => {
    const tenantObj = tenants.find((t) => t.id === row.tenantId);
    if (!tenantObj) return;
    const nextFeatures = tenantObj.enabledFeatures.includes("evaluations.halted")
      ? tenantObj.enabledFeatures
      : [...tenantObj.enabledFeatures, "evaluations.halted"];
    updateTenant(row.tenantId, { enabledFeatures: nextFeatures });
    updateTenantRiskProfile(row.tenantId, { status: "Frozen", riskTier: "Restricted" });
    recordAudit({
      actor: user.name,
      action: "risk.evaluations_halted",
      target: row.tenantId,
      tenantId: row.tenantId,
      severity: "critical",
      detail: `Halted new evaluations for ${row.tenantName} via Fleet Risk Intervention drawer${reason ? ` — reason: ${reason}` : ""}.`,
    });
    toast({
      title: "New evaluations halted",
      description: `${row.tenantName} evaluation sales paused and risk status set to Frozen.`,
    });
  };

  const filteredRows = useMemo(() => {
    if (tierFilter === "all") return summary.rows;
    return summary.rows.filter((r) => r.riskTier === tierFilter);
  }, [summary.rows, tierFilter]);

  const columns: Column<TenantRiskExposureRow>[] = [
    {
      key: "tenantName",
      header: "Prop Firm",
      cell: (r) => (
        <div>
          <p className="font-medium text-sm text-foreground">{r.tenantName}</p>
          <p className="text-[11px] text-muted-foreground capitalize">{r.plan} · {r.status}</p>
        </div>
      ),
      sortValue: (r) => r.tenantName,
    },
    {
      key: "fundedAccounts",
      header: "Funded / Eval",
      numeric: true,
      cell: (r) => (
        <span className="font-mono text-xs tabular-nums">
          {r.fundedAccounts} <span className="text-muted-foreground">/ {r.challengeAccounts}</span>
        </span>
      ),
      sortValue: (r) => r.fundedAccounts,
    },
    {
      key: "fundedCapital",
      header: "Funded Capital",
      numeric: true,
      cell: (r) => <span className="font-mono text-sm font-medium tabular-nums">{formatCurrency(r.fundedCapital)}</span>,
      sortValue: (r) => r.fundedCapital,
    },
    {
      key: "floatingPnl",
      header: "Floating P&L",
      numeric: true,
      cell: (r) => (
        <span className={`font-mono text-xs tabular-nums ${r.floatingPnl >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
          {r.floatingPnl >= 0 ? "+" : ""}{formatCurrency(r.floatingPnl)}
        </span>
      ),
      sortValue: (r) => r.floatingPnl,
    },
    {
      key: "utilizationPct",
      header: "Cap Utilization",
      cell: (r) => (
        <div className="w-28 space-y-1">
          <div className="flex justify-between text-[11px] tabular-nums">
            <span className="font-mono">{r.utilizationPct}%</span>
            <span className="text-muted-foreground">{r.breachedAccounts} brch</span>
          </div>
          <Progress value={r.utilizationPct} className="h-1.5" />
        </div>
      ),
      sortValue: (r) => r.utilizationPct,
    },
    {
      key: "openBreaches",
      header: "Open Breaches",
      numeric: true,
      cell: (r) => (
        <span className={`font-mono text-xs tabular-nums ${r.criticalBreaches > 0 ? "text-rose-600 dark:text-rose-400 font-semibold" : ""}`}>
          {r.openBreaches} ({r.criticalBreaches} crit)
        </span>
      ),
      sortValue: (r) => r.openBreaches,
    },
    {
      key: "riskTier",
      header: "Risk Posture",
      cell: (r) => (
        <StatusBadge tone={r.riskTier === "critical" ? "danger" : r.riskTier === "elevated" ? "warning" : "success"}>
          {r.riskTier}
        </StatusBadge>
      ),
      sortValue: (r) => r.riskTier,
    },
    {
      key: "actions",
      header: "",
      cell: (r) => (
        <Button
          size="sm"
          variant="ghost"
          className="h-7 px-2 text-xs"
          onClick={(e) => {
            e.stopPropagation();
            setSelectedTenantId(r.tenantId);
          }}
        >
          Intervene <ArrowUpRight className="ms-1 h-3 w-3" />
        </Button>
      ),
    },
  ];

  const handleExport = () => {
    exportToCsv(
      filteredRows,
      [
        { key: "tenantName", header: "Prop Firm", value: (r) => r.tenantName },
        { key: "plan", header: "Plan", value: (r) => r.plan },
        { key: "fundedAccounts", header: "Funded Accounts", value: (r) => r.fundedAccounts },
        { key: "challengeAccounts", header: "Evaluation Accounts", value: (r) => r.challengeAccounts },
        { key: "fundedCapital", header: "Funded Capital USD", value: (r) => r.fundedCapital },
        { key: "floatingPnl", header: "Floating PnL USD", value: (r) => r.floatingPnl },
        { key: "utilizationPct", header: "Utilization %", value: (r) => r.utilizationPct },
        { key: "openBreaches", header: "Open Breaches", value: (r) => r.openBreaches },
        { key: "riskTier", header: "Risk Posture", value: (r) => r.riskTier },
      ],
      `fleet-risk-exposure-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  return (
    <Page>
      <PageHeader
        title="Fleet Risk & Funded Capital"
        description="Cross-tenant live funded capital allocation, floating position exposure, and drawdown breach velocity across every prop firm."
        icon={ShieldAlert}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => navigate("risk-engine")}>
              <SlidersHorizontal className="me-1.5 h-3.5 w-3.5" /> Risk Engine
            </Button>
            <Button variant="outline" size="sm" onClick={handleExport} disabled={filteredRows.length === 0}>
              <Download className="me-1.5 h-3.5 w-3.5" /> Export CSV
            </Button>
          </>
        }
      />
      <PageContent>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <MetricCard
            label="Fleet Funded Capital"
            value={formatCurrency(summary.totalFundedCapital)}
            icon={DollarSign}
            tone="positive"
          />
          <MetricCard
            label="Funded / Challenge Accounts"
            value={`${formatCompact(summary.totalFundedAccounts)} / ${formatCompact(summary.totalChallengeAccounts)}`}
            icon={Users}
          />
          <MetricCard
            label="Net Floating P&L"
            value={`${summary.totalFloatingPnl >= 0 ? "+" : ""}${formatCurrency(summary.totalFloatingPnl)}`}
            icon={TrendingUp}
            tone={summary.totalFloatingPnl < 0 ? "negative" : "positive"}
          />
          <MetricCard
            label="Open Breaches"
            value={summary.totalOpenBreaches}
            icon={AlertTriangle}
            tone={summary.totalOpenBreaches > 0 ? "warning" : "positive"}
          />
          <MetricCard
            label="Critical Risk Firms"
            value={summary.criticalFirms}
            icon={ShieldAlert}
            tone={summary.criticalFirms > 0 ? "negative" : "positive"}
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader className="pb-2">
              <h2 className="text-sm font-semibold">Funded Capital Allocation by Prop Firm</h2>
              <p className="text-xs text-muted-foreground">Live funded exposure across active tenants</p>
            </CardHeader>
            <CardContent>
              <BarSeries
                data={summary.rows.slice(0, 8).map((r) => ({
                  firm: r.tenantName.split(" ")[0],
                  capital: r.fundedCapital,
                }))}
                xKey="firm"
                yKey="capital"
                color="#16a34a"
                height={200}
                formatValue={(v) => `$${Math.round(v / 1000)}k`}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <h2 className="text-sm font-semibold">Capital Utilization % by Prop Firm</h2>
              <p className="text-xs text-muted-foreground">Approaching 85%+ triggers automated risk tier watch</p>
            </CardHeader>
            <CardContent>
              <BarSeries
                data={summary.rows.slice(0, 8).map((r) => ({
                  firm: r.tenantName.split(" ")[0],
                  utilizationPct: r.utilizationPct,
                }))}
                xKey="firm"
                yKey="utilizationPct"
                color="#d97706"
                height={200}
                formatValue={(v) => `${v}%`}
              />
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader className="pb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-semibold">Per-Firm Capital & Risk Exposure</h2>
              <p className="text-xs text-muted-foreground">
                Click any firm to open its tenant risk & breach ledger directly.
              </p>
            </div>
            <div className="inline-flex rounded-md border bg-muted/40 p-0.5" role="group" aria-label="Filter by risk posture">
              {(["all", "critical", "elevated", "healthy"] as const).map((tier) => (
                <Button
                  key={tier}
                  type="button"
                  size="sm"
                  variant={tierFilter === tier ? "default" : "ghost"}
                  className="h-7 px-2.5 text-xs capitalize"
                  onClick={() => setTierFilter(tier)}
                >
                  {tier}
                </Button>
              ))}
            </div>
          </CardHeader>
          <CardContent>
            <DataTable
              columns={columns}
              data={filteredRows}
              rowKey={(r) => r.tenantId}
              searchableText={(r) => `${r.tenantName} ${r.plan} ${r.riskTier}`}
              searchPlaceholder="Search prop firm, plan, or risk posture…"
              onRowClick={(r) => setSelectedTenantId(r.tenantId)}
              pageSize={15}
              emptyTitle="No firms match this posture"
              emptyDescription="Adjust the risk posture filter to view all prop firms."
            />
          </CardContent>
        </Card>
      </PageContent>

      {/* Risk Intervention Sheet */}
      <Sheet open={Boolean(selectedRow)} onOpenChange={(o) => !o && setSelectedTenantId(null)}>
        <SheetContent className="sm:max-w-md overflow-y-auto">
          {selectedRow ? (
            <>
              <SheetHeader>
                <SheetTitle>{selectedRow.tenantName} — Risk Intervention</SheetTitle>
                <SheetDescription className="capitalize">
                  {selectedRow.plan} plan · {selectedRow.riskTier} risk posture
                </SheetDescription>
              </SheetHeader>
              <div className="mt-5 space-y-5">
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground">Funded Capital</p>
                    <p className="mt-1 font-mono text-sm font-semibold tabular-nums">
                      {formatCurrency(selectedRow.fundedCapital)}
                    </p>
                  </div>
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground">Floating P&amp;L</p>
                    <p className={`mt-1 font-mono text-sm font-semibold tabular-nums ${selectedRow.floatingPnl >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                      {selectedRow.floatingPnl >= 0 ? "+" : ""}
                      {formatCurrency(selectedRow.floatingPnl)}
                    </p>
                  </div>
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground">Open / Critical Breaches</p>
                    <p className="mt-1 font-mono text-sm font-semibold tabular-nums">
                      {selectedRow.openBreaches} ({selectedRow.criticalBreaches} crit)
                    </p>
                  </div>
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground">Current Leverage Cap</p>
                    <p className="mt-1 font-mono text-sm font-semibold tabular-nums">
                      1:{selectedProfile?.maxLeverage ?? 100} ({selectedProfile?.status ?? "Normal"})
                    </p>
                  </div>
                </div>

                <div className="space-y-2 rounded-lg border p-3.5">
                  <Label htmlFor="throttle-lev" className="text-xs font-semibold flex items-center gap-1.5">
                    <Gauge className="h-3.5 w-3.5 text-primary" /> Throttle Max Leverage
                  </Label>
                  <p className="text-[11px] text-muted-foreground">
                    Immediately lower maximum permitted leverage across new positions for {selectedRow.tenantName}.
                  </p>
                  <div className="flex items-center gap-2 pt-1">
                    <Input
                      id="throttle-lev"
                      type="number"
                      min={1}
                      max={500}
                      value={throttleLeverage}
                      onChange={(e) => setThrottleLeverage(e.target.value)}
                      className="h-8 w-28 font-mono text-xs"
                    />
                    <Button size="sm" variant="outline" onClick={handleThrottleLeverage}>
                      Apply 1:{throttleLeverage || "30"} Cap
                    </Button>
                  </div>
                </div>

                <div className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3.5">
                  <p className="text-xs font-semibold text-destructive flex items-center gap-1.5">
                    <PauseCircle className="h-3.5 w-3.5" /> Halt New Evaluations
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Pause new challenge enrollments and mark this tenant&apos;s risk posture Frozen until breach velocity stabilizes.
                  </p>
                  <Button
                    size="sm"
                    variant="destructive"
                    className="mt-1"
                    onClick={() => setHaltTargetRow(selectedRow)}
                  >
                    Halt New Evaluations
                  </Button>
                </div>
              </div>
              <SheetFooter className="mt-6 flex-col gap-2 sm:flex-row">
                <Button
                  variant="outline"
                  className="w-full sm:w-auto"
                  onClick={() => {
                    const id = selectedRow.tenantId;
                    setSelectedTenantId(null);
                    navigate("tenant-detail", { id, tab: "risk" });
                  }}
                >
                  Open Tenant Detail <ArrowUpRight className="ms-1 h-3.5 w-3.5" />
                </Button>
                <Button className="w-full sm:w-auto" onClick={() => setSelectedTenantId(null)}>
                  Done
                </Button>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      <SensitiveActionDialog
        open={haltTargetRow !== null}
        onOpenChange={(o) => !o && setHaltTargetRow(null)}
        actionKey="risk.evaluations_halted"
        title={`Halt New Evaluations — ${haltTargetRow?.tenantName ?? ""}`}
        consequence="Pauses new challenge enrollments and marks this tenant's risk posture Frozen until manually released."
        blastRadius={[
          `${haltTargetRow?.tenantName ?? "Tenant"} challenge checkout halted immediately`,
          `Risk posture set to Frozen (${haltTargetRow?.openBreaches ?? 0} open breaches)`,
          "Recorded as a critical audit event",
        ]}
        tenantId={haltTargetRow?.tenantId}
        requireReason
        onExecute={(reason) => {
          if (haltTargetRow) handleHaltNewEvaluations(haltTargetRow, reason);
          setHaltTargetRow(null);
        }}
      />
    </Page>
  );
}
