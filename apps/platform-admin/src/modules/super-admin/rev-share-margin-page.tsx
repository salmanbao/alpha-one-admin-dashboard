"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { emitLifecycle } from "@pfaas/lifecycle";
import {
  computeTenantMarginMetrics,
  getSaasUpgradeRequestsVersion,
  listSaasUpgradeRequests,
  subscribeSaasUpgradeRequests,
  updateSaasUpgradeRequestStatus,
  type SaasUpgradeRequest,
  type TenantMarginInput,
} from "@pfaas/platform-core";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CreditCard,
  DollarSign,
  Download,
  FileText,
  Lock,
  Percent,
  Receipt,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { Page, PageContent } from "@/components/platform/page";
import { DataTable, type Column } from "@/components/platform/data-table";
import { SensitiveActionDialog } from "@/components/platform/sensitive-action-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/platform/console-store";
import { usePlatform } from "@/lib/platform/platform-context";
import { can } from "@/lib/platform/permission-engine";
import { getRoleWorkspaceProfile } from "@/lib/platform/role-workspace";
import { exportToCsv } from "@/lib/platform/export-utils";
import { updateTenant, useTenants } from "@/lib/platform/tenant-store";
import { usePlans } from "@/lib/platform/plan-catalog-store";
import { createInvoice, type InvoiceLine } from "@/lib/platform/invoice-store";
import {
  getRevShareConfig,
  markRevShareInvoiced,
  updateTenantRevShareBps,
  useRevShareConfigs,
} from "@/lib/platform/rev-share-store";
import { cn } from "@/lib/utils";

function fmtUsd(v: number): string {
  return `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

interface PendingBpsChange {
  tenantId: string;
  tenantName: string;
  prevBps: number;
  nextBps: number;
}

export function RevShareMarginPage() {
  const { user, navigate } = usePlatform();
  const roleProfile = getRoleWorkspaceProfile(user);
  const isReadOnly = roleProfile.accessLevel === "Read-only review";
  const canManage =
    !isReadOnly && can(["*", "platform.billing.manage", "platform.billing.*"], user);

  const tenants = useTenants().filter((t) => t.id !== "platform");
  const plans = usePlans();
  const revShareConfigs = useRevShareConfigs();

  const [draftBps, setDraftBps] = useState<Record<string, string>>({});
  const [pendingBps, setPendingBps] = useState<PendingBpsChange | null>(null);

  const upgradeVer = useSyncExternalStore(
    subscribeSaasUpgradeRequests,
    getSaasUpgradeRequestsVersion,
    () => 0,
  );
  const incomingUpgrades = useMemo(() => {
    void upgradeVer;
    return listSaasUpgradeRequests();
  }, [upgradeVer]);

  const evaluated = useMemo(() => {
    return tenants.map((tenant) => {
      const cfg = revShareConfigs[tenant.id] ?? getRevShareConfig(tenant.id);
      const matchedPlan = plans.find((p) => p.id === tenant.plan);
      const baseSaasFeeUsd = tenant.priceOverride ?? matchedPlan?.priceMonthly ?? 0;
      const input: TenantMarginInput = {
        tenantId: tenant.id,
        tenantName: tenant.name,
        baseSaasFeeUsd,
        monthlyGmvUsd: cfg.monthlyGmvUsd,
        revShareBps: cfg.revShareBps,
        kycVerificationsCount: cfg.kycVerificationsCount,
        kycUnitCostUsd: cfg.kycUnitCostUsd,
        cmeSeatsCount: cfg.cmeSeatsCount,
        cmeSeatCostUsd: cfg.cmeSeatCostUsd,
        bridgeHostCostUsd: cfg.bridgeHostCostUsd,
        aiTokenCostUsd: cfg.aiTokenCostUsd,
      };
      const metrics = computeTenantMarginMetrics(input);
      return {
        tenant,
        cfg,
        input,
        metrics,
      };
    });
  }, [tenants, plans, revShareConfigs]);

  const totalRevenue = evaluated.reduce((s, r) => s + r.metrics.totalRevenueUsd, 0);
  const totalCogs = evaluated.reduce((s, r) => s + r.metrics.totalPassThroughCogsUsd, 0);
  const totalGrossProfit = evaluated.reduce((s, r) => s + r.metrics.grossProfitUsd, 0);
  const blendedMarginPct =
    totalRevenue > 0 ? Number(((totalGrossProfit / totalRevenue) * 100).toFixed(1)) : 0;
  const unprofitableCount = evaluated.filter((r) => r.metrics.unprofitable).length;

  const requestBpsSave = (tenantId: string, tenantName: string, prevBps: number) => {
    if (!canManage) return;
    const raw = draftBps[tenantId];
    const parsed = Number(raw);
    const clamped = Math.max(0, Math.min(500, Math.round(Number.isFinite(parsed) ? parsed : prevBps)));
    if (clamped === prevBps) return;
    setPendingBps({ tenantId, tenantName, prevBps, nextBps: clamped });
  };

  const handleGenerateSettlement = (row: (typeof evaluated)[0]) => {
    if (!canManage || row.cfg.lastInvoiceId) return;
    const { input, metrics } = row;
    const lines: InvoiceLine[] = [
      {
        id: `l-base-${Date.now().toString(36)}`,
        description: `Base SaaS subscription (${row.tenant.plan})`,
        quantity: 1,
        unitPrice: input.baseSaasFeeUsd,
        amount: input.baseSaasFeeUsd,
      },
      {
        id: `l-rev-${Date.now().toString(36)}`,
        description: `GMV Rev-Share (${input.revShareBps} bps on ${fmtUsd(input.monthlyGmvUsd)})`,
        quantity: 1,
        unitPrice: metrics.revShareUsd,
        amount: metrics.revShareUsd,
      },
    ];
    // Bill exact total revenue (Base SaaS + GMV Rev-Share) — never double-count COGS.
    const subtotal = Math.round(metrics.totalRevenueUsd * 100) / 100;
    const tax = Math.round(subtotal * 0.18 * 100) / 100;
    const total = Math.round((subtotal + tax) * 100) / 100;

    const invRes = createInvoice(
      input.tenantId,
      {
        status: "sent",
        lines,
        subtotal,
        tax,
        total,
        notes: `Monthly hybrid settlement — internal pass-through COGS benchmark: ${fmtUsd(metrics.totalPassThroughCogsUsd)} (${metrics.grossMarginPct}% gross margin).`,
      },
      user.name,
    );
    markRevShareInvoiced(input.tenantId, invRes.invoice.id);
    emitLifecycle({
      entity: { kind: "saas-billing", id: invRes.invoice.invoiceNumber },
      name: "saas-billing.invoice-paid",
      actor: "platform-admin",
      payload: {
        tenantId: input.tenantId,
        tenantName: input.tenantName,
        totalUsd: total,
        actorName: user.name,
      },
      key: `settle:${input.tenantId}`,
    });
    recordAudit({
      actor: user.name,
      action: "saas_billing.generate_settlement",
      target: input.tenantId,
      tenantId: input.tenantId,
      severity: "info",
      detail: `Issued ${invRes.invoice.invoiceNumber} (${fmtUsd(total)} incl. tax; ${fmtUsd(subtotal)} revenue subtotal) for ${input.tenantName}.`,
    });
    toast({
      title: `Settlement invoice ${invRes.invoice.invoiceNumber} issued`,
      description: `Billed ${fmtUsd(subtotal)} (+ ${fmtUsd(tax)} tax) to ${input.tenantName} without COGS double-counting.`,
    });
  };

  const handleApproveUpgrade = (req: SaasUpgradeRequest) => {
    if (!canManage) return;
    const validPlan = plans.some((p) => p.id === req.toPlan)
      ? (req.toPlan as "starter" | "growth" | "scale" | "enterprise")
      : undefined;
    if (validPlan) {
      updateTenant(req.tenantId, { plan: validPlan, scheduledPlan: undefined });
    }
    updateSaasUpgradeRequestStatus(req.id, "applied");
    emitLifecycle({
      entity: { kind: "saas-billing", id: req.id },
      name: "saas-billing.upgrade-requested",
      actor: "platform-admin",
      payload: { tenantName: req.tenantName, toPlan: req.toPlan, status: "applied", actorName: user.name },
      key: `approve:${req.id}`,
    });
    recordAudit({
      actor: user.name,
      action: "saas_billing.upgrade_approved",
      target: req.tenantId,
      tenantId: req.tenantId,
      severity: "info",
      detail: `Approved & provisioned upgrade request ${req.id} for ${req.tenantName}: ${req.fromPlan} to ${req.toPlan} (+${fmtUsd(req.monthlyDeltaUsd)}/mo).`,
    });
    toast({
      title: `Upgrade ${req.id} approved & provisioned`,
      description: `${req.tenantName} moved to ${req.toPlan}.`,
    });
  };

  const handleExportCsv = () => {
    exportToCsv(
      evaluated,
      [
        { key: "tenant", header: "Tenant", value: (r) => r.input.tenantName },
        { key: "plan", header: "Plan", value: (r) => r.tenant.plan },
        { key: "baseFee", header: "Base SaaS (USD)", value: (r) => r.input.baseSaasFeeUsd },
        { key: "gmv", header: "Monthly GMV (USD)", value: (r) => r.input.monthlyGmvUsd },
        { key: "bps", header: "Rev-Share (bps)", value: (r) => r.input.revShareBps },
        { key: "revShareUsd", header: "Rev-Share Revenue (USD)", value: (r) => r.metrics.revShareUsd },
        { key: "totalRev", header: "Total Revenue (USD)", value: (r) => r.metrics.totalRevenueUsd },
        { key: "cogs", header: "Pass-Through COGS (USD)", value: (r) => r.metrics.totalPassThroughCogsUsd },
        { key: "grossProfit", header: "Gross Profit (USD)", value: (r) => r.metrics.grossProfitUsd },
        { key: "marginPct", header: "Gross Margin (%)", value: (r) => r.metrics.grossMarginPct },
        { key: "invoiceId", header: "Settlement Invoice", value: (r) => r.cfg.lastInvoiceId ?? "" },
      ],
      `rev-share-margin-${new Date().toISOString().slice(0, 10)}.csv`,
    );
    if (evaluated.length > 0) {
      recordAudit({
        actor: user.name,
        action: "rev_share.csv_exported",
        target: "rev-share-margin",
        severity: "info",
        detail: `Exported ${evaluated.length} tenant unit-economics row(s) to CSV.`,
      });
    }
  };

  const columns: Column<(typeof evaluated)[0]>[] = [
    {
      key: "tenant",
      header: "Tenant",
      cell: ({ tenant, input, metrics }) => (
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-1.5 font-semibold text-foreground">
            <span>{input.tenantName}</span>
            <Badge variant="outline" className="text-[10px] capitalize">
              {tenant.plan}
            </Badge>
            {metrics.unprofitable ? (
              <Badge variant="destructive" className="text-[9.5px]">
                Sub-25% Margin
              </Badge>
            ) : null}
          </div>
          <div className="font-mono text-[10.5px] text-muted-foreground">
            Base {fmtUsd(input.baseSaasFeeUsd)} · {input.kycVerificationsCount} KYC ·{" "}
            {input.cmeSeatsCount} CME seats
          </div>
        </div>
      ),
      sortValue: (r) => r.input.tenantName,
    },
    {
      key: "gmv",
      header: "Monthly GMV",
      numeric: true,
      cell: ({ input }) => (
        <span className="font-mono text-xs tabular-nums">{fmtUsd(input.monthlyGmvUsd)}</span>
      ),
      sortValue: (r) => r.input.monthlyGmvUsd,
    },
    {
      key: "bps",
      header: "Rev-Share (bps)",
      cell: ({ input }) => {
        const value = draftBps[input.tenantId] ?? String(input.revShareBps);
        const dirty = Number(value) !== input.revShareBps && value.trim() !== "";
        return (
          <div className="flex items-center gap-1.5">
            <Input
              aria-label={`Rev-share basis points for ${input.tenantName}`}
              type="number"
              min={0}
              max={500}
              step={5}
              disabled={!canManage}
              value={value}
              onChange={(e) => {
                const raw = e.target.value;
                setDraftBps((prev) => ({ ...prev, [input.tenantId]: raw }));
              }}
              onBlur={() => {
                if (draftBps[input.tenantId] === undefined) return;
                const parsed = Number(draftBps[input.tenantId]);
                if (!Number.isFinite(parsed)) {
                  setDraftBps((prev) => {
                    const next = { ...prev };
                    delete next[input.tenantId];
                    return next;
                  });
                  return;
                }
                const clamped = Math.max(0, Math.min(500, Math.round(parsed)));
                setDraftBps((prev) => ({ ...prev, [input.tenantId]: String(clamped) }));
              }}
              className="h-7 w-20 font-mono text-xs tabular-nums"
            />
            {canManage && dirty ? (
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-[11px]"
                onClick={() => requestBpsSave(input.tenantId, input.tenantName, input.revShareBps)}
              >
                Save
              </Button>
            ) : null}
          </div>
        );
      },
      sortValue: (r) => r.input.revShareBps,
    },
    {
      key: "revenue",
      header: "Total Revenue",
      numeric: true,
      cell: ({ metrics }) => (
        <div className="font-mono tabular-nums">
          <div className="text-xs font-semibold">{fmtUsd(metrics.totalRevenueUsd)}</div>
          <div className="text-[10px] text-muted-foreground">
            Rev-share {fmtUsd(metrics.revShareUsd)}
          </div>
        </div>
      ),
      sortValue: (r) => r.metrics.totalRevenueUsd,
    },
    {
      key: "cogs",
      header: "Pass-Through COGS",
      numeric: true,
      cell: ({ metrics }) => (
        <span className="font-mono text-xs tabular-nums">
          {fmtUsd(metrics.totalPassThroughCogsUsd)}
        </span>
      ),
      sortValue: (r) => r.metrics.totalPassThroughCogsUsd,
    },
    {
      key: "margin",
      header: "Gross Margin",
      numeric: true,
      cell: ({ metrics }) => (
        <div className="font-mono tabular-nums">
          <div
            className={cn(
              "text-xs font-bold",
              metrics.unprofitable
                ? "text-rose-600 dark:text-rose-400"
                : metrics.grossMarginPct < 40
                  ? "text-amber-700 dark:text-amber-400"
                  : "text-emerald-600 dark:text-emerald-400",
            )}
          >
            {metrics.grossMarginPct}%
          </div>
          <div className="text-[10px] text-muted-foreground">
            {fmtUsd(metrics.grossProfitUsd)}
          </div>
        </div>
      ),
      sortValue: (r) => r.metrics.grossMarginPct,
    },
    {
      key: "actions",
      header: "Settlement",
      cell: (row) =>
        row.cfg.lastInvoiceId ? (
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1 text-[11px]"
            onClick={() => navigate("invoice-detail", { id: row.cfg.lastInvoiceId! })}
          >
            <FileText className="h-3 w-3" /> View Invoice
          </Button>
        ) : (
          <Button
            size="sm"
            disabled={!canManage}
            className="h-7 text-[11px]"
            onClick={() => handleGenerateSettlement(row)}
          >
            Issue Invoice
          </Button>
        ),
    },
  ];

  const marginToneClass =
    blendedMarginPct < 25
      ? "text-rose-600 dark:text-rose-400"
      : blendedMarginPct < 40
        ? "text-amber-600 dark:text-amber-400"
        : "text-emerald-600 dark:text-emerald-400";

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
                  unprofitableCount > 0
                    ? "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300"
                    : "border-emerald-600/25 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    unprofitableCount > 0
                      ? "bg-amber-600 dark:bg-amber-400"
                      : "bg-emerald-600 dark:bg-emerald-400",
                  )}
                />
                {blendedMarginPct}% blended margin
                {unprofitableCount > 0 ? ` · ${unprofitableCount} sub-25%` : ""}
              </span>
              {isReadOnly ? (
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Lock className="h-3 w-3" /> Read-only
                </Badge>
              ) : null}
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                GMV Rev-Share &amp; Tenant Margin
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Track hybrid PFaaS unit economics per tenant — Base SaaS plus GMV revenue share versus Sumsub KYC, CME seats, bridge hosting, and AI inference COGS.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("platform-billing")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <CreditCard className="h-3.5 w-3.5" /> Billing &amp; Invoices
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("ai-copilot")}
              className="h-8 gap-1.5 px-3 text-xs whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" /> Ask Copilot
            </Button>
          </div>
        </header>

        {/* ══ ZONE 2: 4-Column Executive KPI Strip ══ */}
        <section
          aria-label="Rev-share and margin metrics"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4"
        >
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Monthly Platform Revenue</span>
              <DollarSign className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {fmtUsd(totalRevenue)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Base SaaS + metered GMV rev-share
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Pass-Through COGS</span>
              <Receipt className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {fmtUsd(totalCogs)}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              KYC + CME seats + bridges + AI
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Blended Gross Margin</span>
              <Percent className={cn("h-4 w-4 shrink-0", marginToneClass)} />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {blendedMarginPct}%
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {fmtUsd(totalGrossProfit)} net gross profit
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Sub-25% Margin Tenants</span>
              <AlertTriangle
                className={cn(
                  "h-4 w-4 shrink-0",
                  unprofitableCount > 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-emerald-600 dark:text-emerald-400",
                )}
              />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-foreground">
              {unprofitableCount}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Below 25% gross margin floor
            </p>
          </div>
        </section>

        {/* Incoming Self-Serve Upgrade Queue */}
        {incomingUpgrades.length > 0 ? (
          <Card className="border-primary/35">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <TrendingUp className="h-4 w-4 text-primary" />
                Incoming Prop Admin SaaS Upgrade Requests ({incomingUpgrades.length})
              </CardTitle>
              <CardDescription>
                Submitted directly from Prop Firm Admin Platform SaaS Billing. Approving updates the tenant tier immediately.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {incomingUpgrades.map((req) => {
                const provisioned = req.status === "approved" || req.status === "applied";
                return (
                  <div
                    key={req.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/20 p-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-semibold text-foreground">
                        {req.tenantName} · <span className="font-mono">{req.id}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground">
                        <span>{req.fromPlan}</span>
                        <ArrowRight className="h-3 w-3 rtl:rotate-180" aria-hidden="true" />
                        <strong className="text-foreground">{req.toPlan}</strong>
                        <span>
                          · Add-ons:{" "}
                          {req.requestedAddons.length > 0 ? req.requestedAddons.join(", ") : "None"}{" "}
                          (+{fmtUsd(req.monthlyDeltaUsd)}/mo)
                        </span>
                      </div>
                    </div>
                    {provisioned ? (
                      <Badge variant="default" className="gap-1 text-[10px]">
                        <CheckCircle2 className="h-3 w-3" /> Provisioned
                      </Badge>
                    ) : canManage ? (
                      <Button size="sm" onClick={() => handleApproveUpgrade(req)}>
                        Approve &amp; Provision Tier
                      </Button>
                    ) : null}
                  </div>
                );
              })}
            </CardContent>
          </Card>
        ) : null}

        {/* Per-Tenant Hybrid Economics Table */}
        <Card className="border-border/80">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Tenant Unit Economics &amp; Settlement Ledger</CardTitle>
            <CardDescription>
              Edit rev-share basis points (0–500 bps) and save via confirmation. Invoices bill exact Base SaaS + GMV rev-share without double-counting internal COGS.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <DataTable
              columns={columns}
              data={evaluated}
              rowKey={(r) => r.input.tenantId}
              searchableText={(r) => `${r.input.tenantName} ${r.tenant.plan}`}
              searchPlaceholder="Search tenants…"
              pageSize={10}
              emptyTitle="No active tenants"
              emptyDescription="Tenants appear once onboarded to the platform."
            />
          </CardContent>
        </Card>
      </PageContent>

      <SensitiveActionDialog
        open={pendingBps !== null}
        onOpenChange={(o) => !o && setPendingBps(null)}
        actionKey="rev_share.bps_override"
        twoOperator={
          pendingBps !== null &&
          (Math.abs(pendingBps.nextBps - pendingBps.prevBps) >= 25 || pendingBps.nextBps < 50)
        }
        requireReason
        tenantId={pendingBps?.tenantId}
        title={
          pendingBps
            ? `Update rev-share BPS — ${pendingBps.tenantName} (${pendingBps.prevBps} to ${pendingBps.nextBps} bps)`
            : "Update rev-share BPS"
        }
        consequence={
          pendingBps
            ? `Persists GMV rev-share rate change for ${pendingBps.tenantName}. Overrides of 25+ bps or below 50 bps require peer Finance approval.`
            : ""
        }
        beforeState={pendingBps ? { revShareBps: pendingBps.prevBps } : undefined}
        afterState={pendingBps ? { revShareBps: pendingBps.nextBps } : undefined}
        approvalPayload={
          pendingBps
            ? { tenantId: pendingBps.tenantId, revShareBps: pendingBps.nextBps }
            : undefined
        }
        onExecute={() => {
          if (!pendingBps) return;
          const applied = updateTenantRevShareBps(
            pendingBps.tenantId,
            pendingBps.nextBps,
            user.name,
          );
          setDraftBps((prev) => {
            const next = { ...prev };
            delete next[pendingBps.tenantId];
            return next;
          });
          toast({
            title: "Rev-share BPS updated",
            description: `${pendingBps.tenantName} set to ${applied} bps.`,
          });
          setPendingBps(null);
        }}
      />
    </Page>
  );
}
