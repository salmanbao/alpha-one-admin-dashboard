"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { emitLifecycle } from "@pfaas/lifecycle";
import {
  getSaasUpgradeRequestsVersion,
  listSaasUpgradeRequests,
  publishCrossAppEvent,
  submitSaasUpgradeRequest,
  subscribeSaasUpgradeRequests,
} from "@pfaas/platform-core";
import {
  ArrowUpRight,
  CheckCircle2,
  CreditCard,
  Download,
  Gauge,
  Receipt,
  Sparkles,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { usePlatform } from "@/lib/platform/platform-context";

const PLAN_OPTIONS = [
  { id: "Scale Pro ($4,500/mo + 1.25% GMV)", monthlyBase: 4500, activeCap: 5000, apiCap: 2_500_000 },
  { id: "Enterprise White-Label ($8,500/mo + 0.85% GMV)", monthlyBase: 8500, activeCap: 25000, apiCap: 10_000_000 },
  { id: "Institutional Dedicated Cluster ($14,000/mo + 0.60% GMV)", monthlyBase: 14000, activeCap: 100000, apiCap: 50_000_000 },
];

const ADDON_CATALOG = [
  { id: "futures-engine", label: "CME/Rithmic Futures Engine + Exchange Seat Metering", priceUsd: 1200 },
  { id: "fraud-consortium", label: "PFaaS Cross-Tenant Fraud Consortium Shield", priceUsd: 650 },
  { id: "sandbox-mirror", label: "Dedicated Staging Sandbox Mirror (sandbox.apexmarkets.io)", priceUsd: 500 },
  { id: "native-mobile", label: "White-Label iOS & Android Native App Releases", priceUsd: 950 },
];

const PLATFORM_INVOICES = [
  { id: "PF-INV-2026-12", period: "Dec 2026 (Current Projection)", baseUsd: 4500, revShareUsd: 6120, passThroughUsd: 1840, status: "projected" },
  { id: "PF-INV-2026-11", period: "Nov 2026", baseUsd: 4500, revShareUsd: 5890, passThroughUsd: 1715, status: "paid" },
  { id: "PF-INV-2026-10", period: "Oct 2026", baseUsd: 4500, revShareUsd: 5340, passThroughUsd: 1590, status: "paid" },
];

export function SaasBillingPage() {
  const { tenant, user } = usePlatform();

  const reqVersion = useSyncExternalStore(
    subscribeSaasUpgradeRequests,
    getSaasUpgradeRequestsVersion,
    () => 0,
  );
  const upgradeRequests = useMemo(() => {
    void reqVersion;
    return listSaasUpgradeRequests().filter((r) => r.tenantId === tenant.id);
  }, [tenant.id, reqVersion]);

  const currentPlan = PLAN_OPTIONS[0];
  const [targetPlanId, setTargetPlanId] = useState(PLAN_OPTIONS[1].id);
  const [selectedAddons, setSelectedAddons] = useState<string[]>(["futures-engine", "fraud-consortium"]);
  const [paymentMethod, setPaymentMethod] = useState("Corporate Visa •••• 8842 (Auto-Pay)");

  const activeAccountsUsed = 4280;
  const apiCallsUsed = 1_940_000;
  const aiTokensPct = 72;
  const activeAccountsPct = Math.round((activeAccountsUsed / currentPlan.activeCap) * 100);
  const apiPct = Math.round((apiCallsUsed / currentPlan.apiCap) * 100);

  const selectedPlanObj = PLAN_OPTIONS.find((p) => p.id === targetPlanId) ?? PLAN_OPTIONS[1];
  const addonDelta = selectedAddons.reduce(
    (sum, id) => sum + (ADDON_CATALOG.find((a) => a.id === id)?.priceUsd ?? 0),
    0,
  );
  const monthlyDeltaUsd = Math.max(0, selectedPlanObj.monthlyBase - currentPlan.monthlyBase + addonDelta);

  const handleSubmitUpgrade = () => {
    const req = submitSaasUpgradeRequest({
      tenantId: tenant.id,
      tenantName: tenant.name,
      fromPlan: currentPlan.id,
      toPlan: selectedPlanObj.id,
      requestedAddons: selectedAddons,
      monthlyDeltaUsd,
      requestedBy: user.name,
    });
    emitLifecycle({
      entity: { kind: "saas-billing", id: req.id },
      name: "saas-billing.upgrade-requested",
      actor: "prop-admin",
      payload: {
        tenantId: tenant.id,
        tenantName: tenant.name,
        toPlan: selectedPlanObj.id,
        monthlyDeltaUsd,
        actorName: user.name,
      },
      key: req.id,
    });
    publishCrossAppEvent({
      type: "saas.upgrade-requested",
      source: "prop-admin",
      tenantId: tenant.id,
      actor: user.name,
      severity: "info",
      title: `SaaS Upgrade Request · ${tenant.name}`,
      detail: `Requested ${selectedPlanObj.id} + ${selectedAddons.length} add-on(s) (+${formatCurrency(monthlyDeltaUsd)}/mo).`,
      targetView: "rev-share-margin",
    });
    toast({
      title: `Upgrade Request ${req.id} Sent to PFaaS Platform`,
      description: `Platform Admin Rev-Share & Billing Console notified immediately (+${formatCurrency(monthlyDeltaUsd)}/mo).`,
    });
  };

  const handleDownloadInvoice = (invId: string) => {
    const blob = new Blob(
      [`PFaaS Tenant Invoice ${invId}\nTenant: ${tenant.name}\nPlan: ${currentPlan.id}\nStatus: Verified`],
      { type: "text/plain;charset=utf-8" },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${invId}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: `Downloaded ${invId}` });
  };

  return (
    <Page>
      <PageHeader
        title="Platform SaaS Billing & Usage"
        description="Manage your firm's PFaaS subscription tier, metered bridge/account quotas, pass-through KYC/CME COGS, and self-serve plan upgrades."
      />
      <PageContent className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Active PFaaS Plan"
            value="Scale Pro"
            deltaLabel="$4,500/mo + 1.25% GMV rev-share"
            icon={Sparkles}
          />
          <MetricCard
            label="Active Accounts Quota"
            value={`${activeAccountsUsed.toLocaleString()} / ${currentPlan.activeCap.toLocaleString()}`}
            deltaLabel={`${activeAccountsPct}% utilized (85% soft alert)`}
            tone={activeAccountsPct >= 85 ? "warning" : "positive"}
            icon={Gauge}
          />
          <MetricCard
            label="Projected Dec Platform Bill"
            value={formatCurrency(12_460)}
            deltaLabel="Base $4.5K + Rev-Share $6.12K + COGS $1.84K"
            icon={Receipt}
          />
          <MetricCard
            label="Settlement Payment Method"
            value="Visa •••• 8842"
            deltaLabel="Auto-pay on 1st of month"
            icon={CreditCard}
          />
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Metered Quota Bars + Invoices */}
          <div className="space-y-6 lg:col-span-7">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Real-Time Metered Entitlements</CardTitle>
                <CardDescription>
                  Live usage across trading bridges, Sumsub KYC calls, and AI Copilot inference tokens.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <div className="space-y-1.5">
                  <div className="flex justify-between">
                    <span className="font-medium">Active Funded + Eval Accounts</span>
                    <span className="font-mono tabular-nums">
                      {activeAccountsUsed.toLocaleString()} / {currentPlan.activeCap.toLocaleString()} ({activeAccountsPct}%)
                    </span>
                  </div>
                  <Progress value={activeAccountsPct} />
                </div>
                <div className="space-y-1.5">
                  <div className="flex justify-between">
                    <span className="font-medium">Bridge &amp; Webhook API Calls (30d)</span>
                    <span className="font-mono tabular-nums">
                      {(apiCallsUsed / 1_000_000).toFixed(2)}M / {(currentPlan.apiCap / 1_000_000).toFixed(1)}M ({apiPct}%)
                    </span>
                  </div>
                  <Progress value={apiPct} />
                </div>
                <div className="space-y-1.5">
                  <div className="flex justify-between">
                    <span className="font-medium">AI Copilot &amp; Risk Forensics Tokens</span>
                    <span className="font-mono tabular-nums">7.2M / 10.0M ({aiTokensPct}%)</span>
                  </div>
                  <Progress value={aiTokensPct} />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Platform Invoices &amp; Pass-Through Statements</CardTitle>
                <CardDescription>
                  Itemized monthly breakdown of SaaS license, GMV rev-share, and metered Sumsub/CME seats.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-y border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="px-4 py-2.5">Invoice</th>
                        <th className="px-4 py-2.5 text-right">Base + Rev-Share</th>
                        <th className="px-4 py-2.5 text-right">Pass-Through COGS</th>
                        <th className="px-4 py-2.5 text-right">Total</th>
                        <th className="px-4 py-2.5 text-right">Receipt</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {PLATFORM_INVOICES.map((inv) => {
                        const total = inv.baseUsd + inv.revShareUsd + inv.passThroughUsd;
                        return (
                          <tr key={inv.id} className="hover:bg-muted/20">
                            <td className="px-4 py-3">
                              <div className="font-mono font-semibold text-foreground">{inv.id}</div>
                              <div className="text-[11px] text-muted-foreground">{inv.period}</div>
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums">
                              {formatCurrency(inv.baseUsd + inv.revShareUsd)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums">
                              {formatCurrency(inv.passThroughUsd)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                              {formatCurrency(total)}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 text-[11px]"
                                onClick={() => handleDownloadInvoice(inv.id)}
                              >
                                <Download className="mr-1 h-3 w-3" />
                                PDF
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
          </div>

          {/* Self-Serve Plan & Add-On Upgrade Configurator */}
          <Card className="lg:col-span-5">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ArrowUpRight className="h-4 w-4 text-primary" />
                Upgrade PFaaS Tier &amp; Enterprise Add-Ons
              </CardTitle>
              <CardDescription>
                Requests sync directly to Platform Admin Rev-Share &amp; Margin Console for instant provisioning.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <div className="space-y-1.5">
                <Label className="text-xs">Target Subscription Tier</Label>
                <Select value={targetPlanId} onValueChange={setTargetPlanId}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PLAN_OPTIONS.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.id}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label className="text-xs">Optional Infrastructure Add-Ons</Label>
                {ADDON_CATALOG.map((addon) => {
                  const checked = selectedAddons.includes(addon.id);
                  return (
                    <label
                      key={addon.id}
                      className="flex cursor-pointer items-center justify-between rounded-lg border border-border/80 bg-muted/20 p-2.5"
                    >
                      <span className="flex items-center gap-2">
                        <Checkbox
                          checked={checked}
                          onCheckedChange={() =>
                            setSelectedAddons((prev) =>
                              prev.includes(addon.id)
                                ? prev.filter((x) => x !== addon.id)
                                : [...prev, addon.id],
                            )
                          }
                        />
                        <span className="font-medium text-foreground">{addon.label}</span>
                      </span>
                      <span className="font-mono font-semibold text-primary tabular-nums">
                        +{formatCurrency(addon.priceUsd)}/mo
                      </span>
                    </label>
                  );
                })}
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">Billing Payment Rail</Label>
                <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Corporate Visa •••• 8842 (Auto-Pay)">
                      Corporate Visa •••• 8842 (Auto-Pay)
                    </SelectItem>
                    <SelectItem value="Monthly Wire Settlement (Net-15)">
                      Monthly Wire Settlement (Net-15)
                    </SelectItem>
                    <SelectItem value="USDC Treasury Auto-Debit">
                      USDC Treasury Auto-Debit
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="rounded-lg border border-primary/30 bg-primary/5 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Incremental Monthly Commitment</span>
                  <span className="font-mono text-sm font-bold text-primary tabular-nums">
                    +{formatCurrency(monthlyDeltaUsd)}/mo
                  </span>
                </div>
              </div>

              <Button type="button" className="w-full" onClick={handleSubmitUpgrade}>
                Submit Upgrade Request to Platform Admin
              </Button>

              {upgradeRequests.length > 0 ? (
                <div className="space-y-2 border-t border-border pt-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Recent Requests ({upgradeRequests.length})
                  </div>
                  {upgradeRequests.slice(0, 3).map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between rounded-md border border-emerald-500/35 bg-emerald-500/5 px-2.5 py-2"
                    >
                      <div>
                        <div className="flex items-center gap-1.5 font-mono font-semibold">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                          {r.id}
                        </div>
                        <div className="text-[10.5px] text-muted-foreground">{r.toPlan}</div>
                      </div>
                      <Badge variant="outline" className="font-mono text-[10px]">
                        {r.status.toUpperCase()}
                      </Badge>
                    </div>
                  ))}
                </div>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </PageContent>
    </Page>
  );
}
