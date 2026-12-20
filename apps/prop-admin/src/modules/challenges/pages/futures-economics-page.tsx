"use client";

import { useState, useSyncExternalStore } from "react";
import {
  getArchetypeOpsVersion,
  readArchetypeOpsState,
  subscribeArchetypeOps,
  writeArchetypeOpsState,
  type ArchetypeFuturesScalingStep,
} from "@pfaas/platform-core";
import { ArrowRight, DollarSign, Layers, Plus, ShieldCheck } from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { usePlatform } from "@/lib/platform/platform-context";

export function FuturesEconomicsConsole() {
  const { navigate } = usePlatform();
  useSyncExternalStore(subscribeArchetypeOps, getArchetypeOpsVersion, () => 0);
  const ops = readArchetypeOpsState();

  const [minProfitUsd, setMinProfitUsd] = useState("10000");
  const [maxMinis, setMaxMinis] = useState("15");
  const [maxMicros, setMaxMicros] = useState("150");
  const [activationFeeUsd, setActivationFeeUsd] = useState("149");
  const [autoCancelEvalSub, setAutoCancelEvalSub] = useState(true);
  const [safetyBufferUsd, setSafetyBufferUsd] = useState("2100");

  const patchLadderTier = (
    index: number,
    field: keyof ArchetypeFuturesScalingStep,
    value: number | boolean,
  ) => {
    writeArchetypeOpsState(
      (prev) => ({
        ...prev,
        futuresLadder: prev.futuresLadder.map((t, i) =>
          i === index ? { ...t, [field]: value } : t,
        ),
      }),
      "Futures Scaling Step Updated",
      `Updated step ${index + 1} (${String(field)} = ${String(value)})`,
    );
  };

  const handleAddTier = () => {
    const minis = Math.max(1, Number(maxMinis) || 5);
    const micros = Math.max(1, Number(maxMicros) || minis * 10);
    const nextStepNumber =
      ops.futuresLadder.reduce((max, item) => Math.max(max, item.step), 0) + 1;
    const created: ArchetypeFuturesScalingStep = {
      step: nextStepNumber,
      minProfitUsd: Math.max(0, Number(minProfitUsd) || 0),
      maxMiniContracts: minis,
      maxMicroContracts: micros,
      unlocked: false,
    };
    writeArchetypeOpsState(
      (prev) => ({
        ...prev,
        futuresLadder: [...prev.futuresLadder, created],
      }),
      `Futures Scaling Step ${created.step} Added`,
      `Unlocked ${created.maxMiniContracts} Minis / ${created.maxMicroContracts} Micros at $${created.minProfitUsd} profit.`,
    );
    recordAudit({
      action: "futures_ladder.tier_added",
      target: `Tier ${created.step}`,
      detail: `Unlocked ${created.maxMiniContracts} Minis / ${created.maxMicroContracts} Micros at $${created.minProfitUsd} profit.`,
    });
    toast({
      title: "Contract Scaling Tier Added",
      description: `Tier ${created.step} now unlocks ${created.maxMiniContracts} Minis (${created.maxMicroContracts} Micros).`,
    });
  };

  return (
    <Page>
      <PageHeader
        title="Futures Contract Scaling Ladder & Subscription Economics"
        description="Configure dynamic mini/micro contract scaling ladders, funded activation fees ($149 gate), recurring eval subscription auto-cancel rules, and payout safety cushions."
        actions={
          <Button size="sm" variant="outline" onClick={() => navigate("futures-billing")}>
            Open CME Seats &amp; Recurring Billing
            <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
          </Button>
        }
      />
      <PageContent className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Scaling Ladder Tiers"
            value={String(ops.futuresLadder.length)}
            deltaLabel="Micros map 10:1 to E-Minis"
            icon={Layers}
          />
          <MetricCard
            label="Funded Activation Gate"
            value={`$${activationFeeUsd}`}
            deltaLabel="One-time pass-to-funded fee"
            icon={DollarSign}
          />
          <MetricCard
            label="Eval Auto-Cancel"
            value={autoCancelEvalSub ? "Enabled" : "Manual"}
            deltaLabel="Stops recurring sub on pass/breach"
            tone="positive"
            icon={ShieldCheck}
          />
          <MetricCard
            label="Payout Safety Cushion"
            value={`$${Number(safetyBufferUsd).toLocaleString()}`}
            deltaLabel="Retained buffer before withdrawal"
            icon={DollarSign}
          />
        </div>

        <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Contract Scaling Ladder Matrix</CardTitle>
              <CardDescription>
                Profit milestones dynamically unlock higher E-Mini / Micro contract ceilings on funded combines.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <table className="w-full text-left text-xs">
                <thead className="border-y bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Tier</th>
                    <th className="px-3 py-2.5">Min Profit ($)</th>
                    <th className="px-3 py-2.5">Max Minis</th>
                    <th className="px-3 py-2.5">Max Micros</th>
                    <th className="px-3 py-2.5">Ratio</th>
                    <th className="px-4 py-2.5 text-right">Unlocked</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {ops.futuresLadder.map((tier, idx) => {
                    const ratio = Math.max(
                      1,
                      Math.round(tier.maxMicroContracts / Math.max(1, tier.maxMiniContracts)),
                    );
                    return (
                      <tr key={`tier-${tier.step}-${idx}`}>
                        <td className="px-4 py-2.5 font-medium">Tier {tier.step}</td>
                        <td className="px-3 py-2.5">
                          <Input
                            type="number"
                            value={tier.minProfitUsd}
                            onChange={(e) =>
                              patchLadderTier(idx, "minProfitUsd", Number(e.target.value) || 0)
                            }
                            className="h-7 w-24 font-mono text-xs"
                          />
                        </td>
                        <td className="px-3 py-2.5">
                          <Input
                            type="number"
                            value={tier.maxMiniContracts}
                            onChange={(e) =>
                              patchLadderTier(
                                idx,
                                "maxMiniContracts",
                                Math.max(1, Number(e.target.value) || 1),
                              )
                            }
                            className="h-7 w-16 font-mono text-xs"
                          />
                        </td>
                        <td className="px-3 py-2.5">
                          <Input
                            type="number"
                            value={tier.maxMicroContracts}
                            onChange={(e) =>
                              patchLadderTier(
                                idx,
                                "maxMicroContracts",
                                Math.max(1, Number(e.target.value) || 1),
                              )
                            }
                            className="h-7 w-20 font-mono text-xs"
                          />
                        </td>
                        <td className="px-3 py-2.5 font-mono">
                          <Badge variant="outline">{ratio}:1</Badge>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <Switch
                            checked={tier.unlocked}
                            onCheckedChange={(checked) =>
                              patchLadderTier(idx, "unlocked", checked)
                            }
                            aria-label={`Unlock tier ${tier.step}`}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </CardContent>
          </Card>

          <div className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Add Scaling Tier</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label className="text-xs">Min profit ($)</Label>
                  <Input
                    type="number"
                    value={minProfitUsd}
                    onChange={(e) => setMinProfitUsd(e.target.value)}
                    className="h-8 font-mono text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Max Minis / Micros</Label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <Input
                      type="number"
                      value={maxMinis}
                      onChange={(e) => setMaxMinis(e.target.value)}
                      className="h-8 font-mono text-xs"
                    />
                    <Input
                      type="number"
                      value={maxMicros}
                      onChange={(e) => setMaxMicros(e.target.value)}
                      className="h-8 font-mono text-xs"
                    />
                  </div>
                </div>
                <Button size="sm" onClick={handleAddTier} className="sm:col-span-2">
                  <Plus className="mr-1.5 h-3.5 w-3.5" />
                  Append Ladder Tier
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Subscription &amp; Activation Rules</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Activation Fee ($)</Label>
                    <Input
                      type="number"
                      value={activationFeeUsd}
                      onChange={(e) => setActivationFeeUsd(e.target.value)}
                      className="h-8 font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Payout Safety Cushion ($)</Label>
                    <Input
                      type="number"
                      value={safetyBufferUsd}
                      onChange={(e) => setSafetyBufferUsd(e.target.value)}
                      className="h-8 font-mono text-xs"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between rounded-md border px-3 py-2 text-xs">
                  <span className="text-muted-foreground">Auto-cancel eval subscription on pass/breach</span>
                  <Switch checked={autoCancelEvalSub} onCheckedChange={setAutoCancelEvalSub} />
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </PageContent>
    </Page>
  );
}
