"use client";

import { useState, useSyncExternalStore } from "react";
import { Activity, Clock, ShieldAlert } from "lucide-react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { usePlatform } from "@/lib/platform/platform-context";

export function CryptoRiskBreakerPage() {
  const { user } = usePlatform();
  useSyncExternalStore(subscribeArchetypeOps, getArchetypeOpsVersion, () => 0);
  const ops = readArchetypeOpsState();

  const [drawdownBasis, setDrawdownBasis] = useState<"mark_price" | "last_price">(
    ops.cryptoRiskConfig.drawdownBasis,
  );
  const [spreadBreakerBps, setSpreadBreakerBps] = useState(
    ops.cryptoRiskConfig.spreadCircuitBreakerBps,
  );
  const [weekendCap, setWeekendCap] = useState(ops.cryptoRiskConfig.weekendLeverageCap);

  const handleSave = () => {
    writeArchetypeOpsState(
      (prev) => ({
        ...prev,
        cryptoRiskConfig: {
          ...prev.cryptoRiskConfig,
          drawdownBasis,
          spreadCircuitBreakerBps: Math.max(5, spreadBreakerBps),
          weekendLeverageCap: Math.max(1, weekendCap),
        },
      }),
      "Crypto 24/7 Risk & Circuit Breaker Updated",
      `Basis: ${drawdownBasis} · Breaker: ${spreadBreakerBps} bps · Weekend cap: 1:${weekendCap}`,
      user.name,
    );
    toast({
      title: "Crypto risk controls saved",
      description: `Mark-price basis (${drawdownBasis}) and ${spreadBreakerBps} bps breaker synced to Trader Portal.`,
    });
  };

  return (
    <Page>
      <PageHeader
        title="Crypto 24/7 UTC Reset, Mark-Price DD & Circuit Breakers"
        description="Configure 00:00 UTC rolling daily drawdown snapshots, mark-price vs. last-price breach evaluation, spread dislocation breakers, and weekend leverage caps."
        icon={ShieldAlert}
      />
      <PageContent className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-3">
          <MetricCard
            label="Daily Drawdown Clock"
            value="00:00:00 UTC"
            deltaLabel="Continuous 24/7 zero market-close reset"
            icon={Clock}
          />
          <MetricCard
            label="Drawdown Price Source"
            value={drawdownBasis === "mark_price" ? "Mark Price" : "Last Price"}
            deltaLabel="Wick-protected composite index"
            icon={Activity}
            tone="positive"
          />
          <MetricCard
            label="Spread Dislocation Breaker"
            value={`${spreadBreakerBps} bps`}
            deltaLabel={`Weekend max leverage 1:${weekendCap}`}
            icon={ShieldAlert}
          />
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">24/7 Derivatives Risk Parameters</CardTitle>
            <CardDescription>
              Protect funded accounts against thin-book flash wicks by evaluating drawdown against Composite Mark Price.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1">
                <Label className="text-xs">Drawdown Valuation Basis</Label>
                <Select
                  value={drawdownBasis}
                  onValueChange={(v) => setDrawdownBasis(v as "mark_price" | "last_price")}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="mark_price">Composite Mark Price (Recommended)</SelectItem>
                    <SelectItem value="last_price">Exchange Last Trade Price</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Spread Circuit Breaker (bps)</Label>
                <Input
                  type="number"
                  min={5}
                  value={spreadBreakerBps}
                  onChange={(e) => setSpreadBreakerBps(Number(e.target.value) || 45)}
                  className="h-8 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Weekend Leverage Cap (1:N)</Label>
                <Input
                  type="number"
                  min={1}
                  max={50}
                  value={weekendCap}
                  onChange={(e) => setWeekendCap(Number(e.target.value) || 10)}
                  className="h-8 font-mono text-xs"
                />
              </div>
            </div>
            <Button size="sm" onClick={handleSave}>
              Save &amp; Sync Crypto Risk Engine
            </Button>
          </CardContent>
        </Card>
      </PageContent>
    </Page>
  );
}
