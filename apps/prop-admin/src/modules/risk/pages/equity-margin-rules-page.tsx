"use client";

import { useState, useSyncExternalStore } from "react";
import { Gauge, ShieldAlert, TrendingUp } from "lucide-react";
import {
  getArchetypeOpsVersion,
  readArchetypeOpsState,
  subscribeArchetypeOps,
  writeArchetypeOpsState,
} from "@pfaas/platform-core";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/hooks/use-toast";
import { usePlatform } from "@/lib/platform/platform-context";

export function EquityMarginRulesPage() {
  const { user } = usePlatform();
  useSyncExternalStore(subscribeArchetypeOps, getArchetypeOpsVersion, () => 0);
  const ops = readArchetypeOpsState();

  const [intradayMult, setIntradayMult] = useState(
    ops.equityMarginPolicy.intradayBuyingPowerMultiplier,
  );
  const [overnightMult, setOvernightMult] = useState(
    ops.equityMarginPolicy.overnightBuyingPowerMultiplier,
  );
  const [autoCutPreMarket, setAutoCutPreMarket] = useState(
    ops.equityMarginPolicy.autoCutPreMarket,
  );

  const sampleCashEquity = 50000;

  const handleSave = () => {
    writeArchetypeOpsState(
      (prev) => ({
        ...prev,
        equityMarginPolicy: {
          ...prev.equityMarginPolicy,
          intradayBuyingPowerMultiplier: Math.max(1, intradayMult),
          overnightBuyingPowerMultiplier: Math.max(1, overnightMult),
          autoCutPreMarket,
        },
      }),
      "Equities Buying-Power Policy Updated",
      `Intraday ${intradayMult}:1 · Overnight ${overnightMult}:1`,
      user.name,
    );
    toast({
      title: "Equities margin policy saved",
      description: `Intraday ${intradayMult}:1 and Overnight ${overnightMult}:1 synced to Trader Buying-Power Desk.`,
    });
  };

  return (
    <Page>
      <PageHeader
        title="Equities Buying-Power & Overnight Margin Rules"
        description="Configure 4:1–6:1 Intraday Buying Power, 2:1 Overnight Reg-T limits, pre-market margin liquidation, and locate fee pass-through rules."
        icon={Gauge}
      />
      <PageContent className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-3">
          <MetricCard
            label="Intraday Buying Power"
            value={`${intradayMult}:1`}
            deltaLabel={`$${(sampleCashEquity * intradayMult).toLocaleString()} on $50k equity`}
            icon={TrendingUp}
            tone="positive"
          />
          <MetricCard
            label="Overnight Carry Multiplier"
            value={`${overnightMult}:1`}
            deltaLabel={`$${(sampleCashEquity * overnightMult).toLocaleString()} overnight cap`}
            icon={Gauge}
          />
          <MetricCard
            label="Pre-Market Auto-Cut"
            value={autoCutPreMarket ? "Enforced" : "Warning Only"}
            deltaLabel="Reduces excess overnight risk at 15:50 ET"
            icon={ShieldAlert}
          />
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Reg-T &amp; Intraday Margin Controls</CardTitle>
            <CardDescription>
              Updates apply immediately across DAS Trader, Sterling, IBKR, and Alpaca trader desks.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1">
                <Label className="text-xs">Intraday Buying-Power Multiplier</Label>
                <Input
                  type="number"
                  min={1}
                  max={10}
                  value={intradayMult}
                  onChange={(e) => setIntradayMult(Number(e.target.value) || 4)}
                  className="h-8 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Overnight Buying-Power Multiplier</Label>
                <Input
                  type="number"
                  min={1}
                  max={4}
                  value={overnightMult}
                  onChange={(e) => setOvernightMult(Number(e.target.value) || 2)}
                  className="h-8 font-mono text-xs"
                />
              </div>
              <div className="flex items-end">
                <div className="flex w-full items-center justify-between rounded-md border px-3 py-1.5">
                  <span>Auto-cut excess overnight at 15:50 ET</span>
                  <Switch checked={autoCutPreMarket} onCheckedChange={setAutoCutPreMarket} />
                </div>
              </div>
            </div>
            <Button size="sm" onClick={handleSave}>
              Save &amp; Sync Margin Multipliers
            </Button>
          </CardContent>
        </Card>
      </PageContent>
    </Page>
  );
}
