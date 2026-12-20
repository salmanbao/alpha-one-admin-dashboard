"use client";

import { useState, useSyncExternalStore } from "react";
import { Clock, Layers, ShieldAlert, TrendingUp } from "lucide-react";
import { evaluateSessionFlatten } from "@pfaas/lifecycle";
import {
  getArchetypeOpsVersion,
  readArchetypeOpsState,
  subscribeArchetypeOps,
  writeArchetypeOpsState,
} from "@pfaas/platform-core";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/hooks/use-toast";
import { usePlatform } from "@/lib/platform/platform-context";

export function FuturesRiskFlattenPage() {
  const { user } = usePlatform();
  useSyncExternalStore(subscribeArchetypeOps, getArchetypeOpsVersion, () => 0);
  const ops = readArchetypeOpsState();

  const [rthCutoff, setRthCutoff] = useState(ops.futuresSessionConfig.rthFlattenEt);
  const [halfDayCutoff, setHalfDayCutoff] = useState(ops.futuresSessionConfig.halfDayFlattenEt);
  const [autoFlatten, setAutoFlatten] = useState(ops.futuresSessionConfig.autoFlattenEnabled);
  const [simTimeEt, setSimTimeEt] = useState("16:48");

  const simStatus = evaluateSessionFlatten({
    currentEtTime: simTimeEt,
    cutoffEtTime: rthCutoff,
    openContracts: 3,
    autoFlattenEnabled: autoFlatten,
  });

  const saveSessionPolicy = () => {
    writeArchetypeOpsState(
      (prev) => ({
        ...prev,
        futuresSessionConfig: {
          ...prev.futuresSessionConfig,
          rthFlattenEt: rthCutoff,
          halfDayFlattenEt: halfDayCutoff,
          autoFlattenEnabled: autoFlatten,
        },
      }),
      "Futures Flatten Schedule Updated",
      `RTH cutoff ${rthCutoff} ET · Half-day ${halfDayCutoff} ET`,
      user.name,
    );
    toast({
      title: "Futures session flatten saved",
      description: `Synced ${rthCutoff} ET auto-flatten policy to Trader Futures Hub.`,
    });
  };

  const toggleLadderStep = (stepNum: number) => {
    writeArchetypeOpsState(
      (prev) => ({
        ...prev,
        futuresLadder: prev.futuresLadder.map((step) =>
          step.step === stepNum ? { ...step, unlocked: !step.unlocked } : step,
        ),
      }),
      `Futures Scaling Step ${stepNum} Updated`,
      "Contract scaling ladder synced across Rithmic & Tradovate accounts",
      user.name,
    );
    toast({
      title: `Scaling step ${stepNum} updated`,
      description: "Contract cap synchronized with Trader Futures Hub.",
    });
  };

  return (
    <Page>
      <PageHeader
        title="Futures Session Flatten & Contract Scaling Guard"
        description="Enforce 16:59 ET CME daily auto-flatten, early-close half-day cutoffs, EOD vs. intraday trailing lock-in, and dynamic mini/micro contract scaling ladders."
        icon={Clock}
      />
      <PageContent className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-3">
          <MetricCard
            label="RTH Flatten Cutoff"
            value={`${rthCutoff} ET`}
            deltaLabel={autoFlatten ? "Auto-flatten armed" : "Manual warning only"}
            icon={Clock}
            tone={autoFlatten ? "positive" : "warning"}
          />
          <MetricCard
            label="Half-Day Settlement Cutoff"
            value={`${halfDayCutoff} ET`}
            deltaLabel="CME Holiday / shortened session"
            icon={ShieldAlert}
          />
          <MetricCard
            label="Unlocked Ladder Tier"
            value={`Step ${Math.max(...ops.futuresLadder.filter((l) => l.unlocked).map((l) => l.step), 1)}`}
            deltaLabel="Synced to Trader Contract Gauge"
            icon={TrendingUp}
          />
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">CME Session Flatten Schedule</CardTitle>
              <CardDescription>
                Liquidate intraday futures contracts prior to CME maintenance window (17:00 ET).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Daily RTH Flatten (ET)</Label>
                  <Input
                    value={rthCutoff}
                    onChange={(e) => setRthCutoff(e.target.value)}
                    className="h-8 font-mono text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Half-Day Cutoff (ET)</Label>
                  <Input
                    value={halfDayCutoff}
                    onChange={(e) => setHalfDayCutoff(e.target.value)}
                    className="h-8 font-mono text-xs"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between rounded-md border p-3">
                <span>Enable hard server-side flatten at cutoff</span>
                <Switch checked={autoFlatten} onCheckedChange={setAutoFlatten} />
              </div>
              <Button size="sm" onClick={saveSessionPolicy}>
                Save &amp; Sync Flatten Policy
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Flatten Engine Dry-Run Evaluator</CardTitle>
              <CardDescription>
                Verify warning &amp; liquidation thresholds using the shared `@pfaas/lifecycle` engine.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="space-y-1">
                <Label className="text-xs">Simulated Clock (ET HH:MM)</Label>
                <Input
                  value={simTimeEt}
                  onChange={(e) => setSimTimeEt(e.target.value)}
                  className="h-8 w-40 font-mono text-xs"
                />
              </div>
              <div className="rounded-md border bg-muted/30 p-3 space-y-1">
                <div className="font-semibold text-foreground">{simStatus.statusLabel}</div>
                <div className="font-mono text-[11px] text-muted-foreground">
                  Minutes to cutoff: {simStatus.minutesToCutoff}m · Should flatten:{" "}
                  {simStatus.shouldAutoFlatten ? "YES" : "NO"}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Layers className="h-4 w-4 text-primary" />
              Futures Profit-Gated Contract Scaling Ladder
            </CardTitle>
            <CardDescription>
              Toggle step unlocks to immediately update maximum mini and micro contract limits in the Trader Portal.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-y bg-muted/40 text-[11px] uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Step</th>
                    <th className="px-4 py-2.5 text-right">Profit Buffer Threshold</th>
                    <th className="px-4 py-2.5 text-right">Max Minis (ES/NQ/CL)</th>
                    <th className="px-4 py-2.5 text-right">Max Micros (MES/MNQ)</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Toggle Unlock</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {ops.futuresLadder.map((tier) => (
                    <tr key={tier.step} className="hover:bg-muted/20">
                      <td className="px-4 py-2.5 font-mono font-semibold">Step {tier.step}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        ${tier.minProfitUsd.toLocaleString()}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {tier.maxMiniContracts}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {tier.maxMicroContracts}
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge variant={tier.unlocked ? "default" : "secondary"}>
                          {tier.unlocked ? "Unlocked" : "Locked"}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <Switch
                          checked={tier.unlocked}
                          onCheckedChange={() => toggleLadderStep(tier.step)}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </PageContent>
    </Page>
  );
}
