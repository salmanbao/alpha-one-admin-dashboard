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
import { DataTable, type Column } from "@/components/platform/data-table";
import { StatusBadge, formatCurrency, formatCompact } from "@/components/platform/status";
import { exportToCsv } from "@/lib/platform/export-utils";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  ShieldAlert,
  DollarSign,
  TrendingUp,
  Users,
  AlertTriangle,
  Download,
  SlidersHorizontal,
  ArrowUpRight,
} from "lucide-react";

type TierFilter = "all" | "critical" | "elevated" | "healthy";

export function FleetRiskExposurePage() {
  const { navigate } = usePlatform();
  const tenants = useTenants();
  const [tierFilter, setTierFilter] = useState<TierFilter>("all");

  const summary = useMemo(
    () => computeFleetRiskExposure(tenants, tradingAccounts, breaches, positions),
    [tenants],
  );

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
            navigate("tenant-detail", { id: r.tenantId, tab: "risk" });
          }}
        >
          Inspect <ArrowUpRight className="ml-1 h-3 w-3" />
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
              <SlidersHorizontal className="mr-1.5 h-3.5 w-3.5" /> Risk Engine
            </Button>
            <Button variant="outline" size="sm" onClick={handleExport} disabled={filteredRows.length === 0}>
              <Download className="mr-1.5 h-3.5 w-3.5" /> Export CSV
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
              onRowClick={(r) => navigate("tenant-detail", { id: r.tenantId, tab: "risk" })}
              pageSize={15}
              emptyTitle="No firms match this posture"
              emptyDescription="Adjust the risk posture filter to view all prop firms."
            />
          </CardContent>
        </Card>
      </PageContent>
    </Page>
  );
}
