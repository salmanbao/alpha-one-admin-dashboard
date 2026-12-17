"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { emitLifecycle } from "@pfaas/lifecycle";
import {
  computeTenantMarginMetrics,
  getSaasUpgradeRequestsVersion,
  listSaasUpgradeRequests,
  subscribeSaasUpgradeRequests,
  type TenantMarginInput,
} from "@pfaas/platform-core";
import {
  AlertTriangle,
  CheckCircle2,
  DollarSign,
  Percent,
  Receipt,
  TrendingUp,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/platform/console-store";
import { usePlatform } from "@/lib/platform/platform-context";

const INITIAL_TENANT_ECONOMICS: TenantMarginInput[] = [
  {
    tenantId: "tenant-alpha",
    tenantName: "Alpha Capital Markets",
    baseSaasFeeUsd: 4500,
    monthlyGmvUsd: 490_000,
    revShareBps: 125,
    kycVerificationsCount: 620,
    kycUnitCostUsd: 1.85,
    cmeSeatsCount: 48,
    cmeSeatCostUsd: 18,
    bridgeHostCostUsd: 920,
    aiTokenCostUsd: 310,
  },
  {
    tenantId: "tenant-beta",
    tenantName: "Beta Funded LLC",
    baseSaasFeeUsd: 8500,
    monthlyGmvUsd: 1_240_000,
    revShareBps: 85,
    kycVerificationsCount: 1380,
    kycUnitCostUsd: 1.85,
    cmeSeatsCount: 112,
    cmeSeatCostUsd: 18,
    bridgeHostCostUsd: 1650,
    aiTokenCostUsd: 640,
  },
  {
    tenantId: "tenant-gamma",
    tenantName: "Gamma Starter Prop",
    baseSaasFeeUsd: 1500,
    monthlyGmvUsd: 38_000,
    revShareBps: 150,
    kycVerificationsCount: 410,
    kycUnitCostUsd: 1.85,
    cmeSeatsCount: 22,
    cmeSeatCostUsd: 18,
    bridgeHostCostUsd: 820,
    aiTokenCostUsd: 290,
  },
  {
    tenantId: "tenant-delta",
    tenantName: "Delta Institutional Futures",
    baseSaasFeeUsd: 14000,
    monthlyGmvUsd: 2_180_000,
    revShareBps: 60,
    kycVerificationsCount: 940,
    kycUnitCostUsd: 1.85,
    cmeSeatsCount: 260,
    cmeSeatCostUsd: 18,
    bridgeHostCostUsd: 2400,
    aiTokenCostUsd: 520,
  },
];

function fmtUsd(v: number): string {
  return `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function RevShareMarginPage() {
  const { user } = usePlatform();
  const [rows, setRows] = useState<TenantMarginInput[]>(INITIAL_TENANT_ECONOMICS);
  const [approvedUpgradeIds, setApprovedUpgradeIds] = useState<string[]>([]);
  const [invoicedTenantIds, setInvoicedTenantIds] = useState<string[]>([]);

  const upgradeVer = useSyncExternalStore(
    subscribeSaasUpgradeRequests,
    getSaasUpgradeRequestsVersion,
    () => 0,
  );
  const incomingUpgrades = useMemo(() => {
    void upgradeVer;
    return listSaasUpgradeRequests();
  }, [upgradeVer]);

  const evaluated = useMemo(
    () =>
      rows.map((r) => ({
        input: r,
        metrics: computeTenantMarginMetrics(r),
      })),
    [rows],
  );

  const totalRevenue = evaluated.reduce((s, r) => s + r.metrics.totalRevenueUsd, 0);
  const totalCogs = evaluated.reduce((s, r) => s + r.metrics.totalPassThroughCogsUsd, 0);
  const totalGrossProfit = evaluated.reduce((s, r) => s + r.metrics.grossProfitUsd, 0);
  const blendedMarginPct =
    totalRevenue > 0 ? Number(((totalGrossProfit / totalRevenue) * 100).toFixed(1)) : 0;
  const unprofitableCount = evaluated.filter((r) => r.metrics.unprofitable).length;

  const updateBps = (tenantId: string, bps: number) => {
    setRows((prev) =>
      prev.map((r) => (r.tenantId === tenantId ? { ...r, revShareBps: Math.max(0, bps) } : r)),
    );
  };

  const handleGenerateSettlement = (tenantId: string, tenantName: string, totalUsd: number) => {
    setInvoicedTenantIds((prev) => (prev.includes(tenantId) ? prev : [...prev, tenantId]));
    emitLifecycle({
      entity: { kind: "saas-billing", id: `SETTLE-${tenantId.toUpperCase()}` },
      name: "saas-billing.invoice-paid",
      actor: "platform-admin",
      payload: { tenantId, tenantName, totalUsd, actorName: user.name },
      key: `settle:${tenantId}`,
    });
    recordAudit({
      actor: user.name,
      action: "saas_billing.generate_settlement",
      target: tenantId,
      severity: "info",
      detail: `Issued ${fmtUsd(totalUsd)} monthly hybrid billing settlement for ${tenantName}.`,
    });
    toast({
      title: `Monthly Settlement Invoice Issued (${tenantName})`,
      description: `Billed ${fmtUsd(totalUsd)} (Base SaaS + GMV Rev-Share + Sumsub/CME/Bridge pass-through).`,
    });
  };

  const handleApproveUpgrade = (reqId: string, tenantName: string, toPlan: string) => {
    setApprovedUpgradeIds((prev) => [...prev, reqId]);
    emitLifecycle({
      entity: { kind: "saas-billing", id: reqId },
      name: "saas-billing.upgrade-requested",
      actor: "platform-admin",
      payload: { tenantName, toPlan, status: "approved", actorName: user.name },
      key: `approve:${reqId}`,
    });
    toast({
      title: `Upgrade ${reqId} Approved & Provisioned`,
      description: `${tenantName} moved onto ${toPlan}.`,
    });
  };

  return (
    <Page>
      <PageHeader
        title="GMV Rev-Share, Pass-Through COGS & Tenant Margin"
        description="Track hybrid PFaaS unit economics per tenant — Base SaaS + GMV revenue share minus pass-through Sumsub KYC, CME exchange seats, bridge hosting, and AI inference costs."
      />
      <PageContent className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Total Platform Monthly Revenue"
            value={fmtUsd(totalRevenue)}
            deltaLabel="Base SaaS + metered GMV rev-share"
            tone="positive"
            icon={DollarSign}
          />
          <MetricCard
            label="Pass-Through Infrastructure COGS"
            value={fmtUsd(totalCogs)}
            deltaLabel="Sumsub KYC + CME Seats + Bridges + AI"
            icon={Receipt}
          />
          <MetricCard
            label="Blended Fleet Gross Margin"
            value={`${blendedMarginPct}%`}
            deltaLabel={`${fmtUsd(totalGrossProfit)} net gross profit`}
            tone="positive"
            icon={Percent}
          />
          <MetricCard
            label="Low-Margin / Unprofitable Tenants"
            value={String(unprofitableCount)}
            deltaLabel="Flagged below 25% gross margin floor"
            tone={unprofitableCount > 0 ? "warning" : "positive"}
            icon={AlertTriangle}
          />
        </div>

        {/* Incoming Self-Serve Upgrade Queue from Prop Firm Admins */}
        {incomingUpgrades.length > 0 ? (
          <Card className="border-primary/35">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <TrendingUp className="h-4 w-4 text-primary" />
                Incoming Prop Admin SaaS Upgrade Requests ({incomingUpgrades.length})
              </CardTitle>
              <CardDescription>
                Submitted directly from Prop Firm Admin Platform SaaS Billing.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {incomingUpgrades.map((req) => {
                const approved = approvedUpgradeIds.includes(req.id);
                return (
                  <div
                    key={req.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/20 p-3"
                  >
                    <div>
                      <div className="font-semibold text-foreground">
                        {req.tenantName} · <span className="font-mono">{req.id}</span>
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {req.fromPlan} → <strong>{req.toPlan}</strong> · Add-ons:{" "}
                        {req.requestedAddons.length > 0 ? req.requestedAddons.join(", ") : "None"} (+
                        {fmtUsd(req.monthlyDeltaUsd)}/mo)
                      </div>
                    </div>
                    {approved ? (
                      <Badge variant="default" className="gap-1 text-[10px]">
                        <CheckCircle2 className="h-3 w-3" /> Provisioned
                      </Badge>
                    ) : (
                      <Button
                        size="sm"
                        onClick={() => handleApproveUpgrade(req.id, req.tenantName, req.toPlan)}
                      >
                        Approve &amp; Provision Tier
                      </Button>
                    )}
                  </div>
                );
              })}
            </CardContent>
          </Card>
        ) : null}

        {/* Per-Tenant Hybrid Economics Table */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Tenant Unit Economics &amp; Settlement Ledger</CardTitle>
            <CardDescription>
              Adjust rev-share basis points inline to model contract renegotiations and issue monthly settlement invoices.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-y border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Tenant</th>
                    <th className="px-3 py-2.5 text-right">Monthly GMV</th>
                    <th className="px-3 py-2.5">Rev-Share (bps)</th>
                    <th className="px-3 py-2.5 text-right">Total Revenue</th>
                    <th className="px-3 py-2.5 text-right">Pass-Through COGS</th>
                    <th className="px-3 py-2.5 text-right">Gross Margin</th>
                    <th className="px-4 py-2.5 text-right">Settlement</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {evaluated.map(({ input, metrics }) => {
                    const invoiced = invoicedTenantIds.includes(input.tenantId);
                    return (
                      <tr
                        key={input.tenantId}
                        className={metrics.unprofitable ? "bg-destructive/[0.06]" : "hover:bg-muted/20"}
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2 font-semibold text-foreground">
                            {input.tenantName}
                            {metrics.unprofitable ? (
                              <Badge variant="destructive" className="text-[9.5px]">
                                Sub-25% Margin
                              </Badge>
                            ) : null}
                          </div>
                          <div className="font-mono text-[10.5px] text-muted-foreground">
                            Base {fmtUsd(input.baseSaasFeeUsd)} · {input.kycVerificationsCount} KYC · {input.cmeSeatsCount} CME seats
                          </div>
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums">
                          {fmtUsd(input.monthlyGmvUsd)}
                        </td>
                        <td className="px-3 py-3">
                          <Input
                            type="number"
                            min={0}
                            max={500}
                            step={5}
                            value={input.revShareBps}
                            onChange={(e) => updateBps(input.tenantId, Number(e.target.value) || 0)}
                            className="h-7 w-20 font-mono text-xs"
                          />
                        </td>
                        <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums">
                          {fmtUsd(metrics.totalRevenueUsd)}
                          <div className="text-[10px] font-normal text-muted-foreground">
                            Rev-share {fmtUsd(metrics.revShareUsd)}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums">
                          {fmtUsd(metrics.totalPassThroughCogsUsd)}
                        </td>
                        <td className="px-3 py-3 text-right font-mono font-bold tabular-nums">
                          <span
                            className={
                              metrics.unprofitable
                                ? "text-destructive"
                                : "text-emerald-600 dark:text-emerald-400"
                            }
                          >
                            {metrics.grossMarginPct}%
                          </span>
                          <div className="text-[10px] font-normal text-muted-foreground">
                            {fmtUsd(metrics.grossProfitUsd)}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button
                            size="sm"
                            variant={invoiced ? "outline" : "default"}
                            className="h-7 text-[11px]"
                            onClick={() =>
                              handleGenerateSettlement(
                                input.tenantId,
                                input.tenantName,
                                metrics.totalRevenueUsd + metrics.totalPassThroughCogsUsd,
                              )
                            }
                          >
                            {invoiced ? "Issued" : "Issue Invoice"}
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </PageContent>
    </Page>
  );
}
