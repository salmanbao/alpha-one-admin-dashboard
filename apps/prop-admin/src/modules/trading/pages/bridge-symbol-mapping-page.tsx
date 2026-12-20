"use client";

import { useState, useSyncExternalStore } from "react";
import { ArrowRightLeft, Plus, SearchCheck } from "lucide-react";
import {
  getArchetypeOpsVersion,
  normalizeBrokerFillSymbol,
  readArchetypeOpsState,
  subscribeArchetypeOps,
  writeArchetypeOpsState,
  type BridgeSymbolMapping,
} from "@pfaas/platform-core";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { Badge } from "@/components/ui/badge";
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
import { Switch } from "@/components/ui/switch";
import { toast } from "@/hooks/use-toast";
import { usePlatform } from "@/lib/platform/platform-context";

export function BridgeSymbolMappingPage() {
  const { user } = usePlatform();
  useSyncExternalStore(subscribeArchetypeOps, getArchetypeOpsVersion, () => 0);
  const ops = readArchetypeOpsState();

  const [canonicalSymbol, setCanonicalSymbol] = useState("EURUSD");
  const [brokerPlatform, setBrokerPlatform] =
    useState<BridgeSymbolMapping["brokerPlatform"]>("cTrader");
  const [brokerSymbol, setBrokerSymbol] = useState("EURUSD.pro");
  const [commission, setCommission] = useState("6.0");
  const [maxLot, setMaxLot] = useState("30");

  const [probeSymbol, setProbeSymbol] = useState("XAUUSD.raw");
  const [probePlatform, setProbePlatform] =
    useState<BridgeSymbolMapping["brokerPlatform"]>("MT5");

  const probeResult = normalizeBrokerFillSymbol(
    probeSymbol,
    probePlatform,
    ops.bridgeMappings,
  );

  const handleAddMapping = () => {
    const cleanCanon = canonicalSymbol.trim().toUpperCase();
    const cleanBroker = brokerSymbol.trim();
    if (!cleanCanon || !cleanBroker) return;

    const entry: BridgeSymbolMapping = {
      id: `map-${Date.now().toString(36)}`,
      canonicalSymbol: cleanCanon,
      brokerPlatform,
      brokerSymbol: cleanBroker,
      swapFreeEligible: true,
      commissionPerLotUsd: Number(commission) || 5,
      maxLotPerOrder: Math.max(1, Number(maxLot) || 20),
    };

    writeArchetypeOpsState(
      (prev) => ({
        ...prev,
        bridgeMappings: [entry, ...prev.bridgeMappings],
      }),
      `Bridge mapping added: ${cleanBroker} -> ${cleanCanon}`,
      `${brokerPlatform} fills normalized to ${cleanCanon}`,
      user.name,
    );

    toast({
      title: "Bridge symbol mapping saved",
      description: `${brokerPlatform} "${cleanBroker}" now normalizes to ${cleanCanon}.`,
    });
  };

  return (
    <Page>
      <PageHeader
        title="Multi-Bridge Symbol & Suffix Normalization"
        description="Map broker-specific symbols (XAUUSD.raw, GOLD, XAUUSDm, USTEC.cash) to canonical instruments across MT4, MT5, cTrader, TradeLocker, Match-Trader, and DXTrade."
        icon={ArrowRightLeft}
      />
      <PageContent className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-3">
          <MetricCard
            label="Normalized Symbol Rules"
            value={ops.bridgeMappings.length}
            deltaLabel="Active ingestion adapter rules"
            icon={ArrowRightLeft}
          />
          <MetricCard
            label="Swap-Free Eligible Routes"
            value={ops.bridgeMappings.filter((m) => m.swapFreeEligible).length}
            deltaLabel="Islamic zero-swap routing enabled"
            icon={SearchCheck}
          />
          <MetricCard
            label="Covered Platforms"
            value={new Set(ops.bridgeMappings.map((m) => m.brokerPlatform)).size}
            deltaLabel="MT5 · cTrader · TradeLocker · DXTrade"
            icon={ArrowRightLeft}
          />
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Add Broker Symbol Mapping</CardTitle>
              <CardDescription>
                Normalize incoming bridge fills before writing to position and risk ledgers.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-1">
                  <Label className="text-xs">Canonical Symbol</Label>
                  <Input
                    value={canonicalSymbol}
                    onChange={(e) => setCanonicalSymbol(e.target.value)}
                    className="h-8 font-mono text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Platform</Label>
                  <Select
                    value={brokerPlatform}
                    onValueChange={(v) =>
                      setBrokerPlatform(v as BridgeSymbolMapping["brokerPlatform"])
                    }
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="MT5">MT5</SelectItem>
                      <SelectItem value="MT4">MT4</SelectItem>
                      <SelectItem value="cTrader">cTrader</SelectItem>
                      <SelectItem value="TradeLocker">TradeLocker</SelectItem>
                      <SelectItem value="DXtrade">DXtrade</SelectItem>
                      <SelectItem value="Match-Trader">Match-Trader</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Broker Feed Symbol</Label>
                  <Input
                    value={brokerSymbol}
                    onChange={(e) => setBrokerSymbol(e.target.value)}
                    className="h-8 font-mono text-xs"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-1">
                  <Label className="text-xs">Comm ($/lot)</Label>
                  <Input
                    type="number"
                    value={commission}
                    onChange={(e) => setCommission(e.target.value)}
                    className="h-8 font-mono text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Max Lots / Order</Label>
                  <Input
                    type="number"
                    value={maxLot}
                    onChange={(e) => setMaxLot(e.target.value)}
                    className="h-8 font-mono text-xs"
                  />
                </div>
                <div className="flex items-end">
                  <Button size="sm" className="h-8 w-full" onClick={handleAddMapping}>
                    <Plus className="mr-1.5 h-3.5 w-3.5" />
                    Add Rule
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Live Ingestion Normalization Tester</CardTitle>
              <CardDescription>
                Test how incoming broker execution strings resolve to canonical risk instruments.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Incoming Broker Symbol</Label>
                  <Input
                    value={probeSymbol}
                    onChange={(e) => setProbeSymbol(e.target.value)}
                    className="h-8 font-mono text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Source Platform</Label>
                  <Select
                    value={probePlatform}
                    onValueChange={(v) =>
                      setProbePlatform(v as BridgeSymbolMapping["brokerPlatform"])
                    }
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="MT5">MT5</SelectItem>
                      <SelectItem value="MT4">MT4</SelectItem>
                      <SelectItem value="cTrader">cTrader</SelectItem>
                      <SelectItem value="TradeLocker">TradeLocker</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="rounded-md border bg-muted/30 p-3 font-mono">
                <div>
                  Canonical Target:{" "}
                  <span className="font-semibold text-primary">{probeResult.canonicalSymbol}</span>
                </div>
                <div className="mt-1 text-[11px] text-muted-foreground">
                  {probeResult.matchedRule
                    ? `Matched explicit rule (${probeResult.matchedRule.brokerPlatform} · Max ${probeResult.matchedRule.maxLotPerOrder} lots · $${probeResult.matchedRule.commissionPerLotUsd}/lot)`
                    : "Normalized via automatic suffix stripper (.raw/.i/.cash/m fallback)"}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Configured Bridge Symbol Mappings</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-y bg-muted/40 text-[11px] uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Canonical</th>
                    <th className="px-4 py-2.5">Platform</th>
                    <th className="px-4 py-2.5">Broker Symbol</th>
                    <th className="px-4 py-2.5 text-right">Commission</th>
                    <th className="px-4 py-2.5 text-right">Max Lot</th>
                    <th className="px-4 py-2.5">Swap-Free</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {ops.bridgeMappings.map((m) => (
                    <tr key={m.id} className="hover:bg-muted/20">
                      <td className="px-4 py-2.5 font-mono font-semibold">{m.canonicalSymbol}</td>
                      <td className="px-4 py-2.5">
                        <Badge variant="outline">{m.brokerPlatform}</Badge>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-muted-foreground">{m.brokerSymbol}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        ${m.commissionPerLotUsd.toFixed(2)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{m.maxLotPerOrder}</td>
                      <td className="px-4 py-2.5">
                        <Switch
                          checked={m.swapFreeEligible}
                          onCheckedChange={(checked) => {
                            writeArchetypeOpsState(
                              (prev) => ({
                                ...prev,
                                bridgeMappings: prev.bridgeMappings.map((row) =>
                                  row.id === m.id ? { ...row, swapFreeEligible: checked } : row,
                                ),
                              }),
                              "Swap-free flag updated",
                              `${m.brokerSymbol} swap-free set to ${checked}`,
                              user.name,
                            );
                          }}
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
