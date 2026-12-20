"use client";

import { useState, useSyncExternalStore } from "react";
import { Activity, Clock, ShieldAlert } from "lucide-react";
import { evaluate0DteOptionsCutoff } from "@pfaas/lifecycle";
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
import { toast } from "@/hooks/use-toast";
import { usePlatform } from "@/lib/platform/platform-context";

export function OptionsRiskGuardPage() {
  const { user } = usePlatform();
  useSyncExternalStore(subscribeArchetypeOps, getArchetypeOpsVersion, () => 0);
  const ops = readArchetypeOpsState();

  const [cutoffMins, setCutoffMins] = useState(
    ops.equityMarginPolicy.enforce0DteCutoffMinutes,
  );
  const [maxDelta, setMaxDelta] = useState(ops.equityMarginPolicy.maxDeltaExposure);
  const [simEtTime, setSimEtTime] = useState("15:20");

  const cutoffEval = evaluate0DteOptionsCutoff({
    currentEtTime: simEtTime,
    cutoffMinutesBeforeClose: cutoffMins,
    open0DteContracts: 14,
  });

  const handleSave = () => {
    writeArchetypeOpsState(
      (prev) => ({
        ...prev,
        equityMarginPolicy: {
          ...prev.equityMarginPolicy,
          enforce0DteCutoffMinutes: Math.max(5, cutoffMins),
          maxDeltaExposure: Math.max(100, maxDelta),
        },
      }),
      "Options Greeks & 0DTE Cutoff Updated",
      `0DTE liquidation ${cutoffMins}m pre-close · Max Net Delta ±${maxDelta}`,
      user.name,
    );
    toast({
      title: "Options risk guard updated",
      description: `Synced 0DTE cutoff (${cutoffEval.cutoffEtTime} ET) & delta limits to Trader Options Desk.`,
    });
  };

  return (
    <Page>
      <PageHeader
        title="Options Greeks Exposure & 0DTE Auto-Close Guard"
        description="Monitor firm-wide net portfolio Delta/Gamma/Vega exposure and enforce automatic 0DTE liquidation prior to 16:00 ET OPRA assignment risk."
        icon={Activity}
      />
      <PageContent className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-3">
          <MetricCard
            label="0DTE Auto-Close Time"
            value={`${cutoffEval.cutoffEtTime} ET`}
            deltaLabel={`${cutoffMins} min prior to 16:00 ET close`}
            icon={Clock}
            tone={cutoffEval.cutoffTriggered ? "negative" : "positive"}
          />
          <MetricCard
            label="Firm Net Delta Cap"
            value={`±${maxDelta.toLocaleString()}`}
            deltaLabel="Portfolio-level directional delta cap"
            icon={Activity}
          />
          <MetricCard
            label="Simulated 0DTE Check"
            value={cutoffEval.cutoffTriggered ? "Liquidating" : `${cutoffEval.minutesRemaining}m left`}
            deltaLabel={cutoffEval.actionRequired}
            icon={ShieldAlert}
            tone={cutoffEval.cutoffTriggered ? "warning" : "default"}
          />
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">0DTE Auto-Close &amp; Portfolio Greeks Parameters</CardTitle>
            <CardDescription>
              Prevent unhedged exercise/assignment risk by liquidating same-day options contracts automatically.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1">
                <Label className="text-xs">0DTE Cutoff (Minutes Before 16:00 ET)</Label>
                <Input
                  type="number"
                  min={5}
                  max={120}
                  value={cutoffMins}
                  onChange={(e) => setCutoffMins(Number(e.target.value) || 30)}
                  className="h-8 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Max Net Portfolio Delta (±)</Label>
                <Input
                  type="number"
                  min={100}
                  value={maxDelta}
                  onChange={(e) => setMaxDelta(Number(e.target.value) || 2500)}
                  className="h-8 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Dry-Run Clock (ET HH:MM)</Label>
                <Input
                  value={simEtTime}
                  onChange={(e) => setSimEtTime(e.target.value)}
                  className="h-8 font-mono text-xs"
                />
              </div>
            </div>
            <Button size="sm" onClick={handleSave}>
              Save &amp; Sync Options Guard
            </Button>
          </CardContent>
        </Card>
      </PageContent>
    </Page>
  );
}
