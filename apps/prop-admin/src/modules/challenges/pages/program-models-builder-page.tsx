"use client";

import { useState } from "react";
import { ARCHETYPE_SHORT_LABELS, type PropFirmArchetype } from "@pfaas/platform-core";
import {
  CheckCircle2,
  Coins,
  Plus,
  Rocket,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { calculateProgramModelEconomics } from "@/lib/platform/trader-desk-logic";
import {
  upsertProgramModel,
  useTraderDeskStore,
  type ProgramModelBlueprint,
} from "@/lib/platform/trader-desk-store";

const MODEL_LABELS: Record<ProgramModelBlueprint["modelType"], string> = {
  instant_funding: "Instant Funding (Day-1 Live)",
  pay_after_pass: "Pay-After-You-Pass (Deferred Fee)",
  three_step_bootcamp: "3-Step Low-Cost Bootcamp",
  free_14d_trial: "Free 14-Day Demo Trial Funnel",
};

interface MultiRailFeeSpec {
  archetype: PropFirmArchetype;
  marketDataVendorFeeMonthlyUsd: number;
  htbLocateFeePerShareUsd: number;
  stablecoinRailsEnabled: boolean;
}

export function ProgramModelsBuilderPage() {
  const { tenant } = usePlatform();
  const store = useTraderDeskStore();
  const [dialogOpen, setDialogOpen] = useState(false);

  const [name, setName] = useState("");
  const [modelType, setModelType] = useState<ProgramModelBlueprint["modelType"]>("instant_funding");
  const [accountSizeUsd, setAccountSizeUsd] = useState("100000");
  const [upfrontFeeUsd, setUpfrontFeeUsd] = useState("1999");
  const [deferredActivationFeeUsd, setDeferredActivationFeeUsd] = useState("0");
  const [drawdownMode, setDrawdownMode] = useState<ProgramModelBlueprint["drawdownMode"]>("Trailing EOD 8%");
  const [profitSplitPct, setProfitSplitPct] = useState("80");

  const [archetype, setArchetype] = useState<PropFirmArchetype>("futures");
  const [marketDataVendorFeeUsd, setMarketDataVendorFeeUsd] = useState("39");
  const [htbLocateFeeUsd, setHtbLocateFeeUsd] = useState("0");
  const [stablecoinRailsEnabled, setStablecoinRailsEnabled] = useState(true);
  const [railSpecs, setRailSpecs] = useState<Record<string, MultiRailFeeSpec>>({});

  const getRailSpec = (model: ProgramModelBlueprint): MultiRailFeeSpec => {
    if (railSpecs[model.id]) return railSpecs[model.id];
    const inferredArchetype: PropFirmArchetype = model.name.toLowerCase().includes("futures")
      ? "futures"
      : model.name.toLowerCase().includes("crypto")
        ? "crypto"
        : model.name.toLowerCase().includes("equit") || model.name.toLowerCase().includes("option")
          ? "equities_options"
          : "forex_cfd";
    return {
      archetype: inferredArchetype,
      marketDataVendorFeeMonthlyUsd: inferredArchetype === "futures" ? 39 : inferredArchetype === "equities_options" ? 29 : 0,
      htbLocateFeePerShareUsd: inferredArchetype === "equities_options" ? 0.018 : 0,
      stablecoinRailsEnabled: true,
    };
  };

  const totals = store.programModels.reduce(
    (acc, m) => {
      const econ = calculateProgramModelEconomics(m);
      return {
        revenue: acc.revenue + econ.grossMonthlyRevenueUsd,
        margin: acc.margin + econ.netMonthlyMarginUsd,
        starts: acc.starts + econ.projectedStarts,
      };
    },
    { revenue: 0, margin: 0, starts: 0 },
  );

  const handleCreate = () => {
    if (!name.trim()) {
      toast({
        title: "Program name required",
        description: "Enter a storefront label for the new program model.",
        variant: "destructive",
      });
      return;
    }
    const newId = `PM-${Date.now().toString(36).toUpperCase().slice(-4)}`;
    const created: ProgramModelBlueprint = {
      id: newId,
      name: name.trim(),
      modelType,
      accountSizeUsd: Math.max(10_000, Number(accountSizeUsd) || 100_000),
      upfrontFeeUsd: Math.max(0, Number(upfrontFeeUsd) || 0),
      deferredActivationFeeUsd: Math.max(0, Number(deferredActivationFeeUsd) || 0),
      drawdownMode,
      profitSplitPct: Math.min(95, Math.max(50, Number(profitSplitPct) || 80)),
      monthlyLeadsOrStarts: 350,
      passOrConversionRatePct: modelType === "free_14d_trial" ? 11 : 18,
      expectedPayoutCostPerPassUsd: 650,
      conversionNudgeEnabled: modelType === "free_14d_trial" || modelType === "pay_after_pass",
      published: true,
    };
    setRailSpecs((prev) => ({
      ...prev,
      [newId]: {
        archetype,
        marketDataVendorFeeMonthlyUsd: Math.max(0, Number(marketDataVendorFeeUsd) || 0),
        htbLocateFeePerShareUsd: Math.max(0, Number(htbLocateFeeUsd) || 0),
        stablecoinRailsEnabled,
      },
    }));
    upsertProgramModel(created);
    toast({
      title: "Program Funnel Blueprint Published",
      description: `${created.name} (${ARCHETYPE_SHORT_LABELS[archetype]} · ${MODEL_LABELS[created.modelType]}) is now live in challenge catalog.`,
    });
    setName("");
    setDialogOpen(false);
  };

  return (
    <Page>
      <PageHeader
        title="Multi-Archetype Program & Fee Ledger Builder"
        description="Configure prop-firm business models and multi-rail fee ledgers across Forex, Futures (CME subscriptions & data vendor pass-throughs), Equities/Options (HTB locate fees & OPRA data), and Crypto (multi-chain stablecoin rails)."
        icon={Rocket}
        actions={
          <Button size="sm" onClick={() => setDialogOpen(true)} className="h-8 gap-1.5 text-xs">
            <Plus className="h-3.5 w-3.5" />
            New Program Model
          </Button>
        }
      />
      <PageContent className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-3">
          <MetricCard
            label="Published Alternative Models"
            value={store.programModels.filter((m) => m.published).length}
            deltaLabel={`${store.programModels.length} configured blueprints`}
            tone="positive"
            icon={Rocket}
          />
          <MetricCard
            label="Projected Monthly Gross Revenue"
            value={formatCurrency(totals.revenue, tenant.currency)}
            deltaLabel={`${totals.starts.toLocaleString()} monthly starts/trials`}
            tone="positive"
            icon={TrendingUp}
          />
          <MetricCard
            label="Projected Monthly Net Margin"
            value={formatCurrency(totals.margin, tenant.currency)}
            deltaLabel="After funded payouts & vendor pass-throughs"
            tone="positive"
            icon={Sparkles}
          />
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {store.programModels.map((model) => {
            const econ = calculateProgramModelEconomics(model);
            const rails = getRailSpec(model);
            return (
              <Card key={model.id}>
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <CardTitle className="text-base">{model.name}</CardTitle>
                        <Badge variant="outline" className="text-[10px]">
                          {ARCHETYPE_SHORT_LABELS[rails.archetype]}
                        </Badge>
                      </div>
                      <CardDescription className="text-xs">
                        {MODEL_LABELS[model.modelType]} · {formatCurrency(model.accountSizeUsd, tenant.currency)} · {model.drawdownMode}
                      </CardDescription>
                    </div>
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={model.published}
                        onCheckedChange={(checked) => {
                          upsertProgramModel({ ...model, published: checked });
                          toast({
                            title: checked ? "Model Published to Storefront" : "Model Unpublished",
                            description: model.name,
                          });
                        }}
                      />
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div className="grid grid-cols-3 gap-2 rounded-md border bg-muted/20 p-2.5 font-mono tabular-nums">
                    <div>
                      <div className="text-[10px] uppercase text-muted-foreground">Upfront Fee</div>
                      <div className="font-semibold">{formatCurrency(model.upfrontFeeUsd, tenant.currency)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase text-muted-foreground">Deferred / Act.</div>
                      <div className="font-semibold">
                        {formatCurrency(model.deferredActivationFeeUsd, tenant.currency)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase text-muted-foreground">Profit Split</div>
                      <div className="font-semibold">{model.profitSplitPct}%</div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 rounded-md border border-dashed px-2.5 py-2 text-[11px] text-muted-foreground">
                    <Coins className="h-3.5 w-3.5 text-primary" />
                    <span>
                      CME/OPRA Data: <strong className="text-foreground">${rails.marketDataVendorFeeMonthlyUsd}/mo</strong>
                    </span>
                    <span>·</span>
                    <span>
                      HTB Locate: <strong className="text-foreground">${rails.htbLocateFeePerShareUsd}/sh</strong>
                    </span>
                    <span>·</span>
                    <span>
                      Stablecoin Rails: <strong className="text-foreground">{rails.stablecoinRailsEnabled ? "USDT/USDC Active" : "Fiat Only"}</strong>
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-[11px] font-mono tabular-nums">
                    <div className="rounded border p-2">
                      <div className="text-[10px] text-muted-foreground">Starts / Mo</div>
                      <div className="font-semibold">{econ.projectedStarts.toLocaleString()}</div>
                    </div>
                    <div className="rounded border p-2">
                      <div className="text-[10px] text-muted-foreground">Gross Rev / Mo</div>
                      <div className="font-semibold text-emerald-600 dark:text-emerald-400">
                        {formatCurrency(econ.grossMonthlyRevenueUsd, tenant.currency)}
                      </div>
                    </div>
                    <div className="rounded border p-2">
                      <div className="text-[10px] text-muted-foreground">Net Margin / Mo</div>
                      <div className="font-semibold text-primary">
                        {formatCurrency(econ.netMonthlyMarginUsd, tenant.currency)}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-2">
                      <Badge variant={model.published ? "default" : "secondary"} className="text-[10px]">
                        {model.published ? "Live in Checkout" : "Draft"}
                      </Badge>
                      {model.conversionNudgeEnabled ? (
                        <Badge variant="outline" className="border-emerald-500/40 text-[10px] text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="me-1 h-3 w-3" /> Auto Paid-Conversion Nudges
                        </Badge>
                      ) : null}
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-[11px]"
                      onClick={() => {
                        upsertProgramModel({
                          ...model,
                          conversionNudgeEnabled: !model.conversionNudgeEnabled,
                        });
                        toast({
                          title: "Conversion Funnel Nudge Updated",
                          description: `${model.name}: automated Day-7/Day-12 paid conversion nudges ${!model.conversionNudgeEnabled ? "enabled" : "paused"}.`,
                        });
                      }}
                    >
                      {model.conversionNudgeEnabled ? "Pause Nudges" : "Enable Trial Nudges"}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>

        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Create Multi-Asset Program Model</DialogTitle>
              <DialogDescription>
                Configure prop-firm archetype, pricing structure, vendor pass-throughs, and drawdown rules.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="pm-name" className="text-xs">Program Storefront Name</Label>
                  <Input
                    id="pm-name"
                    placeholder="e.g., $100K CME Futures Combine"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Firm Archetype</Label>
                  <Select
                    value={archetype}
                    onValueChange={(v) => setArchetype(v as PropFirmArchetype)}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="forex_cfd">Forex &amp; Multi-Asset CFD</SelectItem>
                      <SelectItem value="futures">Futures (CME / Rithmic)</SelectItem>
                      <SelectItem value="equities_options">Equities &amp; Options</SelectItem>
                      <SelectItem value="crypto">Crypto 24/7 Perps</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Business Model Type</Label>
                  <Select
                    value={modelType}
                    onValueChange={(v) => setModelType(v as ProgramModelBlueprint["modelType"])}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="instant_funding">Instant Funding</SelectItem>
                      <SelectItem value="pay_after_pass">Pay-After-You-Pass</SelectItem>
                      <SelectItem value="three_step_bootcamp">3-Step Bootcamp</SelectItem>
                      <SelectItem value="free_14d_trial">Free 14-Day Demo Trial</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Drawdown Engine</Label>
                  <Select
                    value={drawdownMode}
                    onValueChange={(v) => setDrawdownMode(v as ProgramModelBlueprint["drawdownMode"])}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Trailing EOD 8%">Trailing EOD 8%</SelectItem>
                      <SelectItem value="Static 10%">Static 10%</SelectItem>
                      <SelectItem value="Static 6%">Static 6%</SelectItem>
                      <SelectItem value="Intraday Trailing 5%">Intraday Trailing 5%</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-4 gap-2">
                <div className="space-y-1">
                  <Label htmlFor="pm-size" className="text-xs">Size ($)</Label>
                  <Input
                    id="pm-size"
                    type="number"
                    value={accountSizeUsd}
                    onChange={(e) => setAccountSizeUsd(e.target.value)}
                    className="h-9 font-mono text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="pm-upfront" className="text-xs">Upfront ($)</Label>
                  <Input
                    id="pm-upfront"
                    type="number"
                    value={upfrontFeeUsd}
                    onChange={(e) => setUpfrontFeeUsd(e.target.value)}
                    className="h-9 font-mono text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="pm-def" className="text-xs">Deferred ($)</Label>
                  <Input
                    id="pm-def"
                    type="number"
                    value={deferredActivationFeeUsd}
                    onChange={(e) => setDeferredActivationFeeUsd(e.target.value)}
                    className="h-9 font-mono text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="pm-split" className="text-xs">Split (%)</Label>
                  <Input
                    id="pm-split"
                    type="number"
                    value={profitSplitPct}
                    onChange={(e) => setProfitSplitPct(e.target.value)}
                    className="h-9 font-mono text-xs"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 rounded-md border bg-muted/20 p-2.5">
                <div className="space-y-1">
                  <Label htmlFor="pm-data" className="text-xs">CME/OPRA Data ($/mo)</Label>
                  <Input
                    id="pm-data"
                    type="number"
                    value={marketDataVendorFeeUsd}
                    onChange={(e) => setMarketDataVendorFeeUsd(e.target.value)}
                    className="h-8 font-mono text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="pm-locate" className="text-xs">HTB Locate ($/sh)</Label>
                  <Input
                    id="pm-locate"
                    type="number"
                    step="0.001"
                    value={htbLocateFeeUsd}
                    onChange={(e) => setHtbLocateFeeUsd(e.target.value)}
                    className="h-8 font-mono text-xs"
                  />
                </div>
                <div className="flex items-end justify-between gap-2 pb-1">
                  <Label className="text-xs">Stablecoin Rails</Label>
                  <Switch
                    checked={stablecoinRailsEnabled}
                    onCheckedChange={setStablecoinRailsEnabled}
                  />
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleCreate}>Publish Model Blueprint</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </PageContent>
    </Page>
  );
}
