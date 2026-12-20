"use client";

import { useState } from "react";
import { DollarSign, Repeat, TrendingUp } from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { formatCurrency } from "@/components/platform/status";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { usePlatform } from "@/lib/platform/platform-context";

export function FuturesEconomicsPage() {
  const { tenant } = usePlatform();
  const [activeSubs, setActiveSubs] = useState(4200);
  const [monthlyPriceUsd, setMonthlyPriceUsd] = useState(149);
  const [activationFeeUsd, setActivationFeeUsd] = useState(139);
  const [monthlyPasses, setMonthlyPasses] = useState(410);
  const [resetVolume, setResetVolume] = useState(980);
  const [resetFeeUsd, setResetFeeUsd] = useState(89);

  const recurringMrr = activeSubs * monthlyPriceUsd;
  const activationRev = monthlyPasses * activationFeeUsd;
  const resetRev = resetVolume * resetFeeUsd;
  const exchangePassThroughCogs = activeSubs * 11.5;
  const netContribution = recurringMrr + activationRev + resetRev - exchangePassThroughCogs;

  return (
    <Page>
      <PageHeader
        title="Futures Unit Economics & Recurring Subscription P&L"
        description="Model Futures recurring evaluation MRR, one-time funded activation fees, reset velocity, and CME/Rithmic/Tradovate data bundle pass-through COGS."
        icon={TrendingUp}
      />
      <PageContent className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Evaluation Recurring MRR"
            value={formatCurrency(recurringMrr, tenant.currency)}
            deltaLabel={`${activeSubs.toLocaleString()} active combines`}
            icon={Repeat}
            tone="positive"
          />
          <MetricCard
            label="Funded Activation Revenue"
            value={formatCurrency(activationRev, tenant.currency)}
            deltaLabel={`${monthlyPasses} funded upgrades / mo`}
            icon={DollarSign}
          />
          <MetricCard
            label="Account Reset Revenue"
            value={formatCurrency(resetRev, tenant.currency)}
            deltaLabel={`${resetVolume} resets @ $${resetFeeUsd}`}
            icon={TrendingUp}
          />
          <MetricCard
            label="Net Futures Margin (Pre-Payout)"
            value={formatCurrency(netContribution, tenant.currency)}
            deltaLabel={`After ${formatCurrency(exchangePassThroughCogs, tenant.currency)} CME COGS`}
            icon={DollarSign}
            tone="positive"
          />
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Interactive Futures Revenue & Exchange COGS Simulator</CardTitle>
            <CardDescription>
              Adjust monthly subscription volume, activation fees, and reset cadence to project desk margin.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6 text-xs">
            <div className="space-y-1">
              <Label className="text-xs">Active Subscriptions</Label>
              <Input type="number" value={activeSubs} onChange={(e) => setActiveSubs(Number(e.target.value) || 0)} className="h-8 font-mono text-xs" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Monthly Plan ($)</Label>
              <Input type="number" value={monthlyPriceUsd} onChange={(e) => setMonthlyPriceUsd(Number(e.target.value) || 0)} className="h-8 font-mono text-xs" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Monthly Passes</Label>
              <Input type="number" value={monthlyPasses} onChange={(e) => setMonthlyPasses(Number(e.target.value) || 0)} className="h-8 font-mono text-xs" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Activation Fee ($)</Label>
              <Input type="number" value={activationFeeUsd} onChange={(e) => setActivationFeeUsd(Number(e.target.value) || 0)} className="h-8 font-mono text-xs" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Monthly Resets</Label>
              <Input type="number" value={resetVolume} onChange={(e) => setResetVolume(Number(e.target.value) || 0)} className="h-8 font-mono text-xs" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Reset Price ($)</Label>
              <Input type="number" value={resetFeeUsd} onChange={(e) => setResetFeeUsd(Number(e.target.value) || 0)} className="h-8 font-mono text-xs" />
            </div>
          </CardContent>
        </Card>
      </PageContent>
    </Page>
  );
}
