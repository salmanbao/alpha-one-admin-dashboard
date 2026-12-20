"use client";

import { useMemo, useState } from "react";
import { emitLifecycle } from "@pfaas/lifecycle";
import {
  ARCHETYPE_SHORT_LABELS,
  CANONICAL_INSTRUMENTS,
  computeCanonicalMarginAndRisk,
  type CanonicalInstrument,
  type PropFirmArchetype,
} from "@pfaas/platform-core";
import {
  ArrowRight,
  Calculator,
  CheckCircle2,
  GitCompare,
  Layers,
  RefreshCw,
  ShieldAlert,
  Sliders,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/hooks/use-toast";
import { recordAudit } from "@/lib/audit";
import { usePlatform } from "@/lib/platform/platform-context";

const SAMPLE_REFERENCE_PRICES: Record<string, number> = {
  EURUSD: 1.085,
  XAUUSD: 2645.0,
  NAS100: 21450.0,
  NQH27: 21520.0,
  ESH27: 6040.0,
  MNQH27: 21520.0,
  CLG27: 71.5,
  AAPL: 248.0,
  NVDA: 138.0,
  AAPL270115C00250000: 12.4,
  "BTCUSDT-PERP": 96500.0,
  "ETHUSDT-PERP": 3420.0,
  "SOLUSDT-PERP": 195.0,
};

interface SymbolSpecRow {
  id: string;
  symbolGroup: string;
  sampleSymbols: string;
  challengeTier: "2-Step Prime" | "1-Step Express" | "Instant Funded" | "Futures Pro";
  spreadMarkupPips: number;
  commissionPerLotUsd: number;
  maxLotPerTicket: number;
  swapFreeEligible: boolean;
  swapFreeAdminFeeUsd: number;
  newsEmbargoMinutes: number;
  bridgeGroup: string;
}

const INITIAL_SPECS: SymbolSpecRow[] = [
  {
    id: "SPEC-FX-2S",
    symbolGroup: "FX Majors",
    sampleSymbols: "EURUSD, GBPUSD, USDJPY",
    challengeTier: "2-Step Prime",
    spreadMarkupPips: 0.2,
    commissionPerLotUsd: 3.5,
    maxLotPerTicket: 50,
    swapFreeEligible: true,
    swapFreeAdminFeeUsd: 5,
    newsEmbargoMinutes: 2,
    bridgeGroup: "MT5-PRIME-2S-FX",
  },
  {
    id: "SPEC-METALS-2S",
    symbolGroup: "Precious Metals",
    sampleSymbols: "XAUUSD, XAGUSD",
    challengeTier: "2-Step Prime",
    spreadMarkupPips: 0.4,
    commissionPerLotUsd: 5.0,
    maxLotPerTicket: 25,
    swapFreeEligible: true,
    swapFreeAdminFeeUsd: 12,
    newsEmbargoMinutes: 5,
    bridgeGroup: "MT5-PRIME-2S-XAU",
  },
  {
    id: "SPEC-INDICES-1S",
    symbolGroup: "Equity Indices",
    sampleSymbols: "NAS100, US30, GER40, SPX500",
    challengeTier: "1-Step Express",
    spreadMarkupPips: 0.8,
    commissionPerLotUsd: 2.0,
    maxLotPerTicket: 20,
    swapFreeEligible: false,
    swapFreeAdminFeeUsd: 0,
    newsEmbargoMinutes: 5,
    bridgeGroup: "CTRADER-1S-IDX",
  },
  {
    id: "SPEC-CRYPTO-IF",
    symbolGroup: "Crypto CFDs",
    sampleSymbols: "BTCUSD, ETHUSD, SOLUSD",
    challengeTier: "Instant Funded",
    spreadMarkupPips: 8.5,
    commissionPerLotUsd: 0,
    maxLotPerTicket: 10,
    swapFreeEligible: false,
    swapFreeAdminFeeUsd: 0,
    newsEmbargoMinutes: 0,
    bridgeGroup: "TL-INSTANT-CRY",
  },
  {
    id: "SPEC-CME-FUT",
    symbolGroup: "CME E-Mini / Micro Futures",
    sampleSymbols: "ES, NQ, MES, MNQ, GC, CL",
    challengeTier: "Futures Pro",
    spreadMarkupPips: 0.0,
    commissionPerLotUsd: 1.95,
    maxLotPerTicket: 10,
    swapFreeEligible: true,
    swapFreeAdminFeeUsd: 0,
    newsEmbargoMinutes: 2,
    bridgeGroup: "RITHMIC-CME-LIVE",
  },
];

export function InstrumentSpecsPage() {
  const { tenant, user, navigate } = usePlatform();
  const [rows, setRows] = useState<SymbolSpecRow[]>(INITIAL_SPECS);
  const [tierFilter, setTierFilter] = useState<string>("all");
  const [archetypeFilter, setArchetypeFilter] = useState<"all" | PropFirmArchetype>("all");
  const [simSize, setSimSize] = useState<number>(2);
  const [dirtyIds, setDirtyIds] = useState<string[]>([]);
  const [lastSyncedVersion, setLastSyncedVersion] = useState("v4.12");

  const visibleRows =
    tierFilter === "all" ? rows : rows.filter((r) => r.challengeTier === tierFilter);

  const canonicalRows = useMemo(() => {
    const filtered: CanonicalInstrument[] =
      archetypeFilter === "all"
        ? CANONICAL_INSTRUMENTS
        : CANONICAL_INSTRUMENTS.filter((inst) => inst.archetype === archetypeFilter);
    return filtered.map((inst) => {
      const refPrice = SAMPLE_REFERENCE_PRICES[inst.symbol] ?? 100;
      const calc = computeCanonicalMarginAndRisk(inst, simSize, refPrice, 20);
      return { inst, refPrice, calc };
    });
  }, [archetypeFilter, simSize]);

  const patchRow = <K extends keyof SymbolSpecRow>(
    id: string,
    key: K,
    value: SymbolSpecRow[K],
  ) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, [key]: value } : r)));
    setDirtyIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };

  const handleSyncToBridges = () => {
    const nextVer = `v4.${13 + Math.floor(Math.random() * 7)}`;
    setLastSyncedVersion(nextVer);
    const count = dirtyIds.length || rows.length;
    setDirtyIds([]);
    emitLifecycle({
      entity: { kind: "rules", id: `INSTRUMENT-MATRIX-${nextVer}` },
      name: "rules.version-published",
      actor: "prop-admin",
      payload: {
        version: nextVer,
        groupsUpdated: count,
        tenantId: tenant.id,
        actorName: user.name,
      },
      key: `matrix:${nextVer}`,
    });
    recordAudit({
      action: "instrument_specs.bridge_sync",
      target: nextVer,
      detail: `Pushed ${count} symbol group specs to bridge groups.`,
    });
    toast({
      title: `Bridge Groups Synced (${nextVer})`,
      description: `Updated spread markups, commissions, swap-free flags, and lot caps across ${count} symbol group(s).`,
    });
  };

  return (
    <Page>
      <PageHeader
        title="Instrument Specs, Markups & Canonical Margin Matrix"
        description="Control symbol-group execution economics per challenge tier and inspect unified multi-asset tick values, margin models, and borrow locates across Forex, Futures, Equities/Options, and Crypto."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => navigate("bridge-symbol-mapping")}>
              Bridge Symbol Mapping <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
            </Button>
            <Button size="sm" variant="outline" onClick={() => navigate("locate-desk")}>
              HTB Locate Desk <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
            </Button>
            <Button size="sm" onClick={handleSyncToBridges}>
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
              Sync to Bridge Groups {dirtyIds.length > 0 ? `(${dirtyIds.length} modified)` : ""}
            </Button>
          </div>
        }
      />
      <PageContent className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Managed Symbol Groups"
            value={String(rows.length)}
            deltaLabel={`${CANONICAL_INSTRUMENTS.length} canonical instruments`}
            icon={Layers}
          />
          <MetricCard
            label="Published Matrix Version"
            value={lastSyncedVersion}
            deltaLabel={dirtyIds.length > 0 ? `${dirtyIds.length} unsynced edits` : "All bridges in parity"}
            tone={dirtyIds.length > 0 ? "warning" : "positive"}
            icon={GitCompare}
          />
          <MetricCard
            label="Swap-Free Eligible Groups"
            value={`${rows.filter((r) => r.swapFreeEligible).length} / ${rows.length}`}
            deltaLabel="Islamic admin fee enforced after day 5"
            icon={CheckCircle2}
          />
          <MetricCard
            label="News Embargo Protected"
            value={`${rows.filter((r) => r.newsEmbargoMinutes > 0).length} Groups`}
            deltaLabel="High-impact red-folder window"
            icon={ShieldAlert}
          />
        </div>

        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Sliders className="h-4 w-4 text-primary" />
                Symbol Group × Challenge Tier Execution Matrix
              </CardTitle>
              <CardDescription>
                Inline edits stage a versioned diff before pushing to live MT5/cTrader/TradeLocker/Rithmic groups.
              </CardDescription>
            </div>
            <Select value={tierFilter} onValueChange={setTierFilter}>
              <SelectTrigger className="h-8 w-48 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Challenge Tiers</SelectItem>
                <SelectItem value="2-Step Prime">2-Step Prime</SelectItem>
                <SelectItem value="1-Step Express">1-Step Express</SelectItem>
                <SelectItem value="Instant Funded">Instant Funded</SelectItem>
                <SelectItem value="Futures Pro">Futures Pro</SelectItem>
              </SelectContent>
            </Select>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-y border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Symbol Group &amp; Bridge</th>
                    <th className="px-4 py-2.5">Challenge Tier</th>
                    <th className="px-3 py-2.5">Markup (pips)</th>
                    <th className="px-3 py-2.5">Comm ($/lot)</th>
                    <th className="px-3 py-2.5">Max Lots</th>
                    <th className="px-3 py-2.5">Swap-Free</th>
                    <th className="px-3 py-2.5">News Embargo (m)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {visibleRows.map((row) => {
                    const isDirty = dirtyIds.includes(row.id);
                    return (
                      <tr
                        key={row.id}
                        className={isDirty ? "bg-amber-500/[0.06]" : "hover:bg-muted/20"}
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2 font-semibold text-foreground">
                            {row.symbolGroup}
                            {isDirty ? (
                              <Badge variant="secondary" className="text-[9.5px]">
                                Modified
                              </Badge>
                            ) : null}
                          </div>
                          <div className="font-mono text-[10.5px] text-muted-foreground">
                            {row.sampleSymbols} · {row.bridgeGroup}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant="outline" className="text-[10.5px]">
                            {row.challengeTier}
                          </Badge>
                        </td>
                        <td className="px-3 py-3">
                          <Input
                            type="number"
                            step="0.1"
                            min={0}
                            value={row.spreadMarkupPips}
                            onChange={(e) =>
                              patchRow(row.id, "spreadMarkupPips", Number(e.target.value) || 0)
                            }
                            className="h-7 w-20 font-mono text-xs"
                          />
                        </td>
                        <td className="px-3 py-3">
                          <Input
                            type="number"
                            step="0.25"
                            min={0}
                            value={row.commissionPerLotUsd}
                            onChange={(e) =>
                              patchRow(row.id, "commissionPerLotUsd", Number(e.target.value) || 0)
                            }
                            className="h-7 w-20 font-mono text-xs"
                          />
                        </td>
                        <td className="px-3 py-3">
                          <Input
                            type="number"
                            step="1"
                            min={1}
                            value={row.maxLotPerTicket}
                            onChange={(e) =>
                              patchRow(row.id, "maxLotPerTicket", Number(e.target.value) || 1)
                            }
                            className="h-7 w-20 font-mono text-xs"
                          />
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-2">
                            <Switch
                              checked={row.swapFreeEligible}
                              onCheckedChange={(v) => patchRow(row.id, "swapFreeEligible", v)}
                            />
                            <span className="font-mono text-[10.5px] text-muted-foreground">
                              {row.swapFreeEligible
                                ? row.swapFreeAdminFeeUsd > 0
                                  ? `$${row.swapFreeAdminFeeUsd}/lot`
                                  : "Free"
                                : "No"}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <Input
                            type="number"
                            step="1"
                            min={0}
                            max={30}
                            value={row.newsEmbargoMinutes}
                            onChange={(e) =>
                              patchRow(row.id, "newsEmbargoMinutes", Number(e.target.value) || 0)
                            }
                            className="h-7 w-20 font-mono text-xs"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Calculator className="h-4 w-4 text-primary" />
                Unified Canonical Instrument &amp; Margin Engine
              </CardTitle>
              <CardDescription>
                Shared across all prop-firm archetypes: simulate ticket margin, $/tick, and locate fees from the canonical @pfaas/platform-core schema.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 text-xs">
                <span className="text-muted-foreground">Sim Size:</span>
                <Input
                  type="number"
                  min={1}
                  max={1000}
                  value={simSize}
                  onChange={(e) => setSimSize(Math.max(1, Number(e.target.value) || 1))}
                  className="h-8 w-20 font-mono text-xs"
                />
              </div>
              <Select
                value={archetypeFilter}
                onValueChange={(v) => setArchetypeFilter(v as "all" | PropFirmArchetype)}
              >
                <SelectTrigger className="h-8 w-44 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Archetypes</SelectItem>
                  <SelectItem value="forex_cfd">Forex &amp; CFD</SelectItem>
                  <SelectItem value="futures">Futures (CME/NYMEX)</SelectItem>
                  <SelectItem value="equities_options">Equities &amp; Options</SelectItem>
                  <SelectItem value="crypto">Crypto 24/7 Perps</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-y border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Canonical Symbol &amp; Venue</th>
                    <th className="px-3 py-2.5">Archetype &amp; Margin Model</th>
                    <th className="px-3 py-2.5 text-right">Tick Size / Value</th>
                    <th className="px-3 py-2.5 text-right">Multiplier</th>
                    <th className="px-3 py-2.5 text-right">Req. Margin ({simSize} units)</th>
                    <th className="px-3 py-2.5 text-right">20-Tick Risk</th>
                    <th className="px-4 py-2.5">Asset Extension</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {canonicalRows.map(({ inst, refPrice, calc }) => (
                    <tr key={inst.symbol} className="hover:bg-muted/20">
                      <td className="px-4 py-2.5">
                        <div className="font-mono font-semibold text-foreground">{inst.symbol}</div>
                        <div className="text-[10.5px] text-muted-foreground">
                          {inst.exchangeOrVenue} · Ref ${refPrice.toLocaleString()}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge variant="outline" className="text-[10px]">
                          {ARCHETYPE_SHORT_LABELS[inst.archetype]}
                        </Badge>
                        <div className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                          {inst.marginModel} ({calc.effectiveLeverage}x)
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        {inst.tickSize} / ${inst.tickValueUsd}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        {inst.contractMultiplier.toLocaleString()} ({calc.sizeUnit})
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums">
                        ${calc.requiredMarginUsd.toLocaleString()}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-amber-600 dark:text-amber-400">
                        ${calc.stopRiskUsd.toLocaleString()}
                      </td>
                      <td className="px-4 py-2.5 text-[10.5px] text-muted-foreground">
                        {inst.futuresSpec
                          ? `Root ${inst.futuresSpec.rootSymbol} · Exp ${inst.futuresSpec.expirationDate} · RTH ${inst.futuresSpec.rthCloseEt} ET`
                          : inst.equityOptionSpec
                            ? `${inst.equityOptionSpec.borrowStatus}${calc.locateFeeUsd > 0 ? ` · Locate $${calc.locateFeeUsd}` : ""}${inst.equityOptionSpec.optionType ? ` · ${inst.equityOptionSpec.optionType} $${inst.equityOptionSpec.strike}` : ""}`
                            : inst.cryptoSpec
                              ? `${inst.cryptoSpec.settlementAsset} · ${inst.cryptoSpec.fundingIntervalHours}h funding · ${inst.cryptoSpec.priceSource}`
                              : `Default ${inst.defaultLeverage}:1`}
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
