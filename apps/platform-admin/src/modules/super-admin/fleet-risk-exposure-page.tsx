"use client";

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { useTenants } from "@/lib/platform/tenant-store";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import {
  tradingAccounts,
  breaches,
  positions,
} from "@/lib/platform/mock-data";
import {
  computeFleetRiskExposure,
  type TenantRiskExposureRow,
} from "@/lib/platform/fleet-governance";
import { Page, PageContent } from "@/components/platform/page";
import { BarSeries } from "@/components/platform/charts";
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge, formatCurrency, formatCompact } from "@/components/platform/status";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { exportToCsv } from "@/lib/platform/export-utils";
import { updateTenantRiskProfile, useTenantRiskProfiles } from "@/lib/platform/tenant-risk-store";
import { Badge } from "@/components/ui/badge";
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
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  ArrowUpRight,
  Download,
  DollarSign,
  Gauge,
  Lock,
  PauseCircle,
  PlayCircle,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
} from "lucide-react";

type TierFilter = "all" | "critical" | "elevated" | "healthy";

export function FleetRiskExposurePage() {
  const { user, navigate } = usePlatform();
  const tenants = useTenants();
  const riskProfiles = useTenantRiskProfiles();

  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage =
    !isReadOnly &&
    can(
      ["*", "platform.security.manage", "platform.config.manage", "platform.tenants.manage"],
      user,
    );

  const [tierFilter, setTierFilter] = useState<TierFilter>("all");
  const [selectedTenantId, setSelectedTenantId] = useState<string | null>(null);
  const [throttleLeverage, setThrottleLeverage] = useState("100");
  const [actionTarget, setActionTarget] = useState<{
    row: TenantRiskExposureRow;
    mode: "halt" | "resume";
  } | null>(null);

  const summary = useMemo(
    () =>
      computeFleetRiskExposure(
        tenants,
        tradingAccounts,
        breaches,
        positions,
        riskProfiles,
      ),
    [tenants, riskProfiles],
  );

  const tenantMap = useMemo(
    () => new Map(tenants.map((t) => [t.id, t])),
    [tenants],
  );
  const profileMap = useMemo(
    () => new Map(riskProfiles.map((p) => [p.tenantId, p])),
    [riskProfiles],
  );

  const isTenantHalted = (tenantId: string): boolean => {
    const t = tenantMap.get(tenantId);
    const p = profileMap.get(tenantId);
    return Boolean(t?.enabledFeatures.includes("evaluations.halted") || p?.status === "Frozen");
  };

  const openTenantDrawer = (tenantId: string) => {
    const p = profileMap.get(tenantId);
    setSelectedTenantId(tenantId);
    setThrottleLeverage(String(p?.maxLeverage ?? 100));
  };

  const selectedRow = summary.rows.find((r) => r.tenantId === selectedTenantId) ?? null;
  const selectedProfile = selectedTenantId ? profileMap.get(selectedTenantId) ?? null : null;
  const selectedIsHalted = selectedTenantId ? isTenantHalted(selectedTenantId) : false;

  const handleThrottleLeverage = () => {
    if (!selectedRow || !canManage) return;
    const parsed = Number(throttleLeverage);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 1000) {
      toast({
        title: "Invalid leverage value",
        description: "Enter a leverage cap between 1 and 1000.",
        variant: "destructive",
      });
      return;
    }
    const res = updateTenantRiskProfile(
      selectedRow.tenantId,
      {
        maxLeverage: Math.round(parsed),
        riskTier: "Restricted",
        status: selectedIsHalted ? "Frozen" : "Watchlist",
      },
      user.name,
    );
    if (res.ok) {
      toast({
        title: "Max leverage throttled",
        description: `${selectedRow.tenantName} capped at 1:${Math.round(parsed)} leverage.`,
      });
    } else {
      toast({
        title: res.title,
        description: res.description,
        variant: "destructive",
      });
    }
  };

  const filteredRows = useMemo(() => {
    if (tierFilter === "all") return summary.rows;
    return summary.rows.filter((r) => r.riskTier === tierFilter);
  }, [summary.rows, tierFilter]);

  // Build unique Recharts xKey labels so two firms sharing a first word never collide
  const chartData = useMemo(() => {
    const topRows = summary.rows.slice(0, 8);
    const nameCounts = new Map<string, number>();
    for (const r of topRows) {
      nameCounts.set(r.tenantName, (nameCounts.get(r.tenantName) ?? 0) + 1);
    }
    return topRows.map((r) => {
      const hasCollision = (nameCounts.get(r.tenantName) ?? 0) > 1;
      const label = hasCollision
        ? `${r.tenantName} (${r.tenantId.replace(/^tenant-/, "")})`
        : r.tenantName;
      return {
        firm: label,
        capital: r.fundedCapital,
        utilizationPct: r.utilizationPct,
      };
    });
  }, [summary.rows]);

  const columns: Column<TenantRiskExposureRow>[] = [
    {
      key: "tenantName",
      header: "Prop Firm",
      cell: (r) => {
        const halted = isTenantHalted(r.tenantId);
        return (
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="text-sm font-medium text-foreground">{r.tenantName}</p>
              {halted ? <StatusBadge tone="danger">Halted</StatusBadge> : null}
            </div>
            <p className="text-[11px] capitalize text-muted-foreground">
              {r.plan} · {r.status}
            </p>
          </div>
        );
      },
      sortValue: (r) => r.tenantName,
    },
    {
      key: "fundedAccounts",
      header: "Funded / Eval",
      numeric: true,
      cell: (r) => (
        <span className="font-mono text-xs tabular-nums">
          {r.fundedAccounts}{" "}
          <span className="text-muted-foreground">/ {r.challengeAccounts}</span>
        </span>
      ),
      sortValue: (r) => r.fundedAccounts,
    },
    {
      key: "fundedCapital",
      header: "Funded Capital",
      numeric: true,
      cell: (r) => (
        <span className="font-mono text-sm font-medium tabular-nums">
          {formatCurrency(r.fundedCapital)}
        </span>
      ),
      sortValue: (r) => r.fundedCapital,
    },
    {
      key: "floatingPnl",
      header: "Floating P&L",
      numeric: true,
      cell: (r) => (
        <span
          className={cn(
            "font-mono text-xs tabular-nums",
            r.floatingPnl >= 0
              ? "text-emerald-700 dark:text-emerald-400"
              : "text-rose-700 dark:text-rose-400",
          )}
        >
          {r.floatingPnl >= 0 ? "+" : ""}
          {formatCurrency(r.floatingPnl)}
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
        <span
          className={cn(
            "font-mono text-xs tabular-nums",
            r.criticalBreaches > 0 && "font-semibold text-rose-700 dark:text-rose-400",
          )}
        >
          {r.openBreaches} ({r.criticalBreaches} crit)
        </span>
      ),
      sortValue: (r) => r.openBreaches,
    },
    {
      key: "riskTier",
      header: "Risk Posture",
      cell: (r) => (
        <StatusBadge
          tone={
            r.riskTier === "critical"
              ? "danger"
              : r.riskTier === "elevated"
                ? "warning"
                : "success"
          }
        >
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
            openTenantDrawer(r.tenantId);
          }}
        >
          {canManage ? "Intervene" : "Inspect"}
          <ArrowUpRight className="ms-1 h-3 w-3 rtl:-scale-x-100" />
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
        { key: "halted", header: "Evaluations Halted", value: (r) => (isTenantHalted(r.tenantId) ? "yes" : "no") },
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
    <Page className="gap-5">
      <PageContent className="gap-5">
        {/* ══ ZONE 1: Editorial Command Header ══ */}
        <header className="flex flex-col gap-4 border-b border-border/70 pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                  summary.criticalFirms > 0
                    ? "border-rose-600/30 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-300"
                    : summary.totalOpenBreaches > 0
                      ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                      : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    summary.criticalFirms > 0
                      ? "bg-rose-600 dark:bg-rose-400"
                      : summary.totalOpenBreaches > 0
                        ? "bg-amber-600 dark:bg-amber-400"
                        : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {summary.criticalFirms > 0
                  ? `${summary.criticalFirms} critical risk firm${summary.criticalFirms === 1 ? "" : "s"}`
                  : `${summary.rows.length} prop firms monitored`}
              </span>
              {!canManage ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>

            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                Fleet Risk &amp; Funded Capital
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Cross-tenant live funded capital allocation, floating position exposure, and drawdown breach velocity using live tenant risk profile caps.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExport}
              disabled={filteredRows.length === 0}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("risk-engine")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Risk Engine
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("approval-center")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              Approval Center
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              Ask Copilot
            </Button>
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Fleet risk exposure metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Fleet Funded Capital
              </span>
              <DollarSign className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatCurrency(summary.totalFundedCapital)}
            </p>
            <p className="mt-1 font-mono text-[11px] tabular-nums text-muted-foreground">
              {formatCompact(summary.totalFundedAccounts)} funded /{" "}
              {formatCompact(summary.totalChallengeAccounts)} evaluation
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Net Floating P&amp;L
              </span>
              <TrendingUp
                className={cn(
                  "h-4 w-4 shrink-0",
                  summary.totalFloatingPnl < 0
                    ? "text-rose-700 dark:text-rose-400"
                    : "text-emerald-700 dark:text-emerald-400",
                )}
              />
            </div>
            <p
              className={cn(
                "mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums",
                summary.totalFloatingPnl < 0
                  ? "text-rose-700 dark:text-rose-400"
                  : "text-emerald-700 dark:text-emerald-400",
              )}
            >
              {summary.totalFloatingPnl >= 0 ? "+" : ""}
              {formatCurrency(summary.totalFloatingPnl)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Aggregate unrealized trader P&amp;L
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Open Breaches</span>
              <AlertTriangle
                className={cn(
                  "h-4 w-4 shrink-0",
                  summary.totalOpenBreaches > 0
                    ? "text-amber-700 dark:text-amber-400"
                    : "text-emerald-700 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {summary.totalOpenBreaches}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Unresolved drawdown &amp; daily loss alerts
            </p>
          </div>

          <button
            type="button"
            onClick={() => setTierFilter((prev) => (prev === "critical" ? "all" : "critical"))}
            className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 text-start transition-colors hover:border-primary/40 hover:bg-muted/30"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Critical Risk Firms
              </span>
              <ShieldAlert
                className={cn(
                  "h-4 w-4 shrink-0",
                  summary.criticalFirms > 0
                    ? "text-rose-700 dark:text-rose-400"
                    : "text-emerald-700 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {summary.criticalFirms}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              ≥90% cap or ≥2 critical breaches · click to filter
            </p>
          </button>
        </section>

        {/* ══ ZONE 3: Charts ══ */}
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="min-w-0">
            <CardHeader className="pb-2">
              <h2 className="text-sm font-semibold">Funded Capital Allocation by Prop Firm</h2>
              <p className="text-xs text-muted-foreground">
                Live funded exposure across active tenants
              </p>
            </CardHeader>
            <CardContent className="min-w-0">
              <BarSeries
                data={chartData}
                xKey="firm"
                yKey="capital"
                color="#16a34a"
                height={220}
                formatValue={(v) => `$${Math.round(v / 1000)}k`}
              />
            </CardContent>
          </Card>
          <Card className="min-w-0">
            <CardHeader className="pb-2">
              <h2 className="text-sm font-semibold">Capital Utilization % by Prop Firm</h2>
              <p className="text-xs text-muted-foreground">
                Computed against each firm&apos;s live fundedCapitalCapUsd limit
              </p>
            </CardHeader>
            <CardContent className="min-w-0">
              <BarSeries
                data={chartData}
                xKey="firm"
                yKey="utilizationPct"
                color="#d97706"
                height={220}
                formatValue={(v) => `${v}%`}
              />
            </CardContent>
          </Card>
        </div>

        {/* ══ ZONE 4: Exposure Table ══ */}
        <Card>
          <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-semibold">Per-Firm Capital &amp; Risk Exposure</h2>
              <p className="text-xs text-muted-foreground">
                Click any firm to open the risk intervention drawer, adjust leverage caps, or submit a two-operator halt or resume request.
              </p>
            </div>
            <div
              className="inline-flex flex-wrap rounded-md border bg-muted/40 p-0.5"
              role="group"
              aria-label="Filter by risk posture"
            >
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
          <CardContent className="min-w-0">
            <DataTable
              columns={columns}
              data={filteredRows}
              rowKey={(r) => r.tenantId}
              searchableText={(r) => `${r.tenantName} ${r.plan} ${r.riskTier}`}
              searchPlaceholder="Search prop firm, plan, or risk posture…"
              onRowClick={(r) => openTenantDrawer(r.tenantId)}
              pageSize={15}
              emptyTitle="No firms match this posture"
              emptyDescription="Adjust the risk posture filter to view all prop firms."
            />
          </CardContent>
        </Card>
      </PageContent>

      {/* Risk Intervention Sheet */}
      <Sheet open={Boolean(selectedRow)} onOpenChange={(o) => !o && setSelectedTenantId(null)}>
        <SheetContent className="overflow-y-auto sm:max-w-md">
          {selectedRow ? (
            <>
              <SheetHeader>
                <SheetTitle className="flex flex-wrap items-center gap-2">
                  {selectedRow.tenantName}
                  {selectedIsHalted ? <StatusBadge tone="danger">Halted</StatusBadge> : null}
                </SheetTitle>
                <SheetDescription className="capitalize">
                  {selectedRow.plan} plan · {selectedRow.riskTier} risk posture · Cap{" "}
                  {selectedProfile
                    ? formatCurrency(selectedProfile.fundedCapitalCapUsd)
                    : "Plan default"}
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
                    <p
                      className={cn(
                        "mt-1 font-mono text-sm font-semibold tabular-nums",
                        selectedRow.floatingPnl >= 0
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "text-rose-700 dark:text-rose-400",
                      )}
                    >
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

                {canManage ? (
                  <>
                    <div className="space-y-2 rounded-lg border p-3.5">
                      <Label
                        htmlFor="throttle-lev"
                        className="flex items-center gap-1.5 text-xs font-semibold"
                      >
                        <Gauge className="h-3.5 w-3.5 text-primary" /> Throttle Max Leverage
                      </Label>
                      <p className="text-[11px] text-muted-foreground">
                        Lower maximum permitted leverage across new positions for{" "}
                        {selectedRow.tenantName} (1–1000).
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <Input
                          id="throttle-lev"
                          type="number"
                          min={1}
                          max={1000}
                          value={throttleLeverage}
                          onChange={(e) => setThrottleLeverage(e.target.value)}
                          className="h-8 w-28 font-mono text-xs"
                        />
                        <Button size="sm" variant="outline" onClick={handleThrottleLeverage}>
                          Apply 1:{throttleLeverage || "100"} Cap
                        </Button>
                      </div>
                    </div>

                    {selectedIsHalted ? (
                      <div className="space-y-2 rounded-lg border border-emerald-600/30 bg-emerald-500/5 p-3.5">
                        <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                          <PlayCircle className="h-3.5 w-3.5" /> Resume Evaluations &amp; Unfreeze
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          Requires two-operator approval via the Approval Center to restore active
                          challenge enrollment and set risk status back to Normal.
                        </p>
                        <Button
                          size="sm"
                          className="mt-1"
                          onClick={() =>
                            setActionTarget({ row: selectedRow, mode: "resume" })
                          }
                        >
                          Request Resume Evaluations
                        </Button>
                      </div>
                    ) : (
                      <div className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3.5">
                        <p className="flex items-center gap-1.5 text-xs font-semibold text-destructive">
                          <PauseCircle className="h-3.5 w-3.5" /> Halt New Evaluations
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          Requires two-operator approval via the Approval Center to pause new
                          challenge enrollments and mark this tenant&apos;s risk posture Frozen.
                        </p>
                        <Button
                          size="sm"
                          variant="destructive"
                          className="mt-1"
                          onClick={() =>
                            setActionTarget({ row: selectedRow, mode: "halt" })
                          }
                        >
                          Request Halt Evaluations
                        </Button>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
                    <Lock className="h-4 w-4 shrink-0" />
                    Read-only access: leverage throttling and halt/resume approvals require Risk or Tenant Management permissions.
                  </div>
                )}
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
                  Open Tenant Detail
                  <ArrowUpRight className="ms-1 h-3.5 w-3.5 rtl:-scale-x-100" />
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
        open={actionTarget !== null}
        onOpenChange={(o) => !o && setActionTarget(null)}
        actionKey={
          actionTarget?.mode === "resume"
            ? "risk.evaluations_resumed"
            : "risk.evaluations_halted"
        }
        title={
          actionTarget?.mode === "resume"
            ? `Resume Evaluations — ${actionTarget.row.tenantName}`
            : `Halt New Evaluations — ${actionTarget?.row.tenantName ?? ""}`
        }
        consequence={
          actionTarget?.mode === "resume"
            ? "Restores challenge checkout and sets this tenant's risk posture back to Normal once a second operator approves."
            : "Pauses new challenge enrollments and marks this tenant's risk posture Frozen once a second operator approves."
        }
        blastRadius={
          actionTarget?.mode === "resume"
            ? [
                `${actionTarget.row.tenantName} evaluation intake restored`,
                "Risk profile status transitions from Frozen to Normal",
                "Recorded in Platform Audit upon peer approval",
              ]
            : [
                `${actionTarget?.row.tenantName ?? "Tenant"} challenge checkout halted`,
                `Risk posture set to Frozen (${actionTarget?.row.openBreaches ?? 0} open breaches)`,
                "Recorded as a critical audit event upon peer approval",
              ]
        }
        tenantId={actionTarget?.row.tenantId}
        twoOperator
        requireReason
        approvalPayload={
          actionTarget ? { tenantId: actionTarget.row.tenantId } : undefined
        }
        beforeState={
          actionTarget
            ? {
                evaluationsStatus: actionTarget.mode === "resume" ? "halted" : "active",
                riskStatus:
                  profileMap.get(actionTarget.row.tenantId)?.status ?? "Normal",
              }
            : undefined
        }
        afterState={
          actionTarget
            ? {
                evaluationsStatus: actionTarget.mode === "resume" ? "active" : "halted",
                riskStatus: actionTarget.mode === "resume" ? "Normal" : "Frozen",
              }
            : undefined
        }
        onExecute={() => {
          // Two-operator requests execute via applyRiskApproval when approved.
        }}
        onApprovalInitiated={(req) => {
          toast({
            title:
              actionTarget?.mode === "resume"
                ? "Resume request sent to Approval Center"
                : "Halt request sent to Approval Center",
            description: `Request ${req.id} awaits a second operator before executing.`,
          });
          setSelectedTenantId(null);
        }}
      />
    </Page>
  );
}
