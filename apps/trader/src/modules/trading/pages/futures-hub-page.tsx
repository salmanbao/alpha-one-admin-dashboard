"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Layers,
  Pause,
  Play,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import { emitLifecycle } from "@pfaas/lifecycle";
import {
  DEFAULT_FUTURES_SCALING_LADDER,
  computeFuturesTrailingDrawdown,
  resolveFuturesContractCap,
  type FuturesDrawdownMode,
} from "@pfaas/platform-core";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { KpiMetricCard, PageHeader, formatUsd } from "@/components/trader/shared";

interface FuturesSub {
  id: string;
  planName: string;
  platform: "Rithmic" | "Tradovate" | "ProjectX";
  monthlyFeeUsd: number;
  status: "active" | "paused" | "dunning_grace" | "passed_awaiting_activation";
  nextRebillDate: string;
  activationFeeUsd: number;
  activationPaid: boolean;
  realizedProfitUsd: number;
  balanceUsd: number;
  equityUsd: number;
  eodHwmUsd: number;
  intradayHwmUsd: number;
  startingBalanceUsd: number;
  maxDdUsd: number;
}

const INITIAL_FUTURES_SUBS: FuturesSub[] = [
  {
    id: "FUT-50K-8821",
    planName: "$50K E-Mini Combine (CME)",
    platform: "Tradovate",
    monthlyFeeUsd: 49,
    status: "passed_awaiting_activation",
    nextRebillDate: "Waived on activation",
    activationFeeUsd: 149,
    activationPaid: false,
    realizedProfitUsd: 3180,
    balanceUsd: 53180,
    equityUsd: 53180,
    eodHwmUsd: 53180,
    intradayHwmUsd: 53420,
    startingBalanceUsd: 50000,
    maxDdUsd: 2500,
  },
  {
    id: "FUT-150K-9012",
    planName: "$150K Pro Combine (CME/COMEX)",
    platform: "Rithmic",
    monthlyFeeUsd: 149,
    status: "active",
    nextRebillDate: "Jan 04, 2027",
    activationFeeUsd: 149,
    activationPaid: false,
    realizedProfitUsd: 4820,
    balanceUsd: 154820,
    equityUsd: 155410,
    eodHwmUsd: 154900,
    intradayHwmUsd: 156150,
    startingBalanceUsd: 150000,
    maxDdUsd: 4500,
  },
  {
    id: "FUT-25K-7704",
    planName: "$25K Micro Starter",
    platform: "ProjectX",
    monthlyFeeUsd: 35,
    status: "dunning_grace",
    nextRebillDate: "Grace expires in 36h",
    activationFeeUsd: 129,
    activationPaid: false,
    realizedProfitUsd: 940,
    balanceUsd: 25940,
    equityUsd: 25940,
    eodHwmUsd: 26100,
    intradayHwmUsd: 26280,
    startingBalanceUsd: 25000,
    maxDdUsd: 1500,
  },
];

export function FuturesHubPage() {
  const { toast } = useToast();
  const [subs, setSubs] = useState<FuturesSub[]>(INITIAL_FUTURES_SUBS);
  const [ddMode, setDdMode] = useState<FuturesDrawdownMode>("eod");
  const [selectedSubId, setSelectedSubId] = useState<string>(INITIAL_FUTURES_SUBS[1].id);

  // CME / Exchange Market Data Attestation
  const [subscriberType, setSubscriberType] = useState<"non_professional" | "professional">(
    "non_professional",
  );
  const [exchanges, setExchanges] = useState<string[]>(["CME", "CBOT", "NYMEX", "COMEX"]);
  const [attestationSigned, setAttestationSigned] = useState(false);

  const selectedSub = subs.find((s) => s.id === selectedSubId) ?? subs[0];

  const ddResult = useMemo(
    () =>
      computeFuturesTrailingDrawdown({
        mode: ddMode,
        startingBalance: selectedSub.startingBalanceUsd,
        maxTrailingDrawdownUsd: selectedSub.maxDdUsd,
        currentBalance: selectedSub.balanceUsd,
        currentEquity: selectedSub.equityUsd,
        eodHighWaterMark: selectedSub.eodHwmUsd,
        intradayHighWaterMark: selectedSub.intradayHwmUsd,
        lockAtStartingBalance: true,
      }),
    [ddMode, selectedSub],
  );

  const contractCap = useMemo(
    () => resolveFuturesContractCap(selectedSub.realizedProfitUsd),
    [selectedSub.realizedProfitUsd],
  );

  const toggleExchange = (ex: string) => {
    setExchanges((prev) => (prev.includes(ex) ? prev.filter((x) => x !== ex) : [...prev, ex]));
  };

  const handleSignAttestation = () => {
    if (exchanges.length === 0) {
      toast({
        title: "Select at least one exchange",
        description: "Choose CME, CBOT, NYMEX, or COMEX for market data entitlement.",
        variant: "destructive",
      });
      return;
    }
    setAttestationSigned(true);
    emitLifecycle({
      entity: { kind: "futures", id: "cme-attestation" },
      name: "futures.attestation-signed",
      actor: "trader",
      payload: { subscriberType, exchanges },
      key: `${subscriberType}:${exchanges.join(",")}`,
    });
    toast({
      title: "CME Group Market Data Attestation Filed",
      description: `Certified as ${subscriberType === "non_professional" ? "Non-Professional ($0/mo bundled)" : "Professional ($135/mo per exchange)"} for ${exchanges.join(", ")}.`,
    });
  };

  const handlePayActivation = (subId: string) => {
    setSubs((prev) =>
      prev.map((s) =>
        s.id === subId ? { ...s, activationPaid: true, status: "active" } : s,
      ),
    );
    emitLifecycle({
      entity: { kind: "futures", id: subId },
      name: "futures.activation-paid",
      actor: "trader",
      payload: { subId, amountUsd: 149 },
      key: `act:${subId}`,
    });
    toast({
      title: "Funded Activation Fee Paid ($149)",
      description: `${subId} upgraded to Funded Futures status — monthly evaluation rebill automatically cancelled.`,
    });
  };

  const handleSubscriptionAction = (subId: string, action: "pause" | "resume" | "retry_dunning") => {
    setSubs((prev) =>
      prev.map((s) => {
        if (s.id !== subId) return s;
        if (action === "pause") return { ...s, status: "paused", nextRebillDate: "Paused by trader" };
        if (action === "resume") return { ...s, status: "active", nextRebillDate: "Jan 18, 2027" };
        return { ...s, status: "active", nextRebillDate: "Jan 17, 2027 (Paid)" };
      }),
    );
    emitLifecycle({
      entity: { kind: "futures", id: subId },
      name: "futures.subscription-updated",
      actor: "trader",
      payload: { subId, action },
    });
    toast({
      title:
        action === "retry_dunning"
          ? "Dunning Payment Retried & Cleared"
          : action === "pause"
            ? "Subscription Paused"
            : "Subscription Resumed",
      description: `Billing state updated for ${subId}.`,
    });
  };

  const monthlyExchangeFee =
    subscriberType === "non_professional" ? 0 : exchanges.length * 135;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Futures Prop Engine (CME · Rithmic · Tradovate)"
        description="Manage exchange market-data attestations, recurring monthly evaluation rebills, funded activation fees, and EOD vs. Intraday trailing drawdown scaling."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiMetricCard
          label="Active Futures Combines"
          value={String(subs.length)}
          hint={`${subs.filter((s) => s.status === "dunning_grace").length} in dunning grace`}
          icon={<Layers className="h-4 w-4 text-primary" />}
        />
        <KpiMetricCard
          label="CME Data Status"
          value={attestationSigned ? "Certified" : "Action Needed"}
          hint={subscriberType === "non_professional" ? "Non-Pro ($0/mo)" : `Pro ($${monthlyExchangeFee}/mo)`}
          icon={<ShieldCheck className="h-4 w-4 text-emerald-500" />}
        />
        <KpiMetricCard
          label="Active Contract Cap"
          value={`${contractCap.maxMiniContracts} Mini / ${contractCap.maxMicroContracts} Micro`}
          hint={contractCap.tierName}
          icon={<TrendingUp className="h-4 w-4 text-primary" />}
        />
        <KpiMetricCard
          label={`${ddMode.toUpperCase()} DD Buffer`}
          value={formatUsd(ddResult.remainingBufferUsd)}
          hint={ddResult.lockedAtOrigin ? "Locked at Starting Balance" : `Floor ${formatUsd(ddResult.liquidationThresholdUsd)}`}
          icon={<Activity className="h-4 w-4 text-amber-500" />}
        />
      </div>

      <Tabs defaultValue="drawdown" className="space-y-4">
        <TabsList className="grid w-full grid-cols-3 sm:inline-grid sm:w-auto">
          <TabsTrigger value="drawdown">EOD vs Intraday DD &amp; Scaling</TabsTrigger>
          <TabsTrigger value="billing">Subscriptions &amp; Activation Fee</TabsTrigger>
          <TabsTrigger value="cme">CME Market Data Attestation</TabsTrigger>
        </TabsList>

        {/* TAB 1: EOD vs Intraday DD + Contract Scaling Ladder */}
        <TabsContent value="drawdown" className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-12">
            <Card className="lg:col-span-7">
              <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle className="text-base">Trailing Drawdown Model Comparison</CardTitle>
                  <CardDescription>
                    Inspect how End-of-Day (EOD) balance vs. Intraday unrealized high-water mark moves your liquidation floor.
                  </CardDescription>
                </div>
                <div className="inline-flex rounded-lg border bg-muted/40 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setDdMode("eod")}
                    className={`rounded-md px-3 py-1 font-medium transition ${
                      ddMode === "eod"
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    EOD Trailing
                  </button>
                  <button
                    type="button"
                    onClick={() => setDdMode("intraday")}
                    className={`rounded-md px-3 py-1 font-medium transition ${
                      ddMode === "intraday"
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Intraday Unrealized
                  </button>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  {subs.map((s) => (
                    <Button
                      key={s.id}
                      type="button"
                      size="sm"
                      variant={selectedSub.id === s.id ? "default" : "outline"}
                      onClick={() => setSelectedSubId(s.id)}
                      className="font-mono text-xs"
                    >
                      {s.id} · {s.platform}
                    </Button>
                  ))}
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-lg border bg-muted/25 p-3">
                    <div className="text-[11px] text-muted-foreground">
                      {ddMode === "eod" ? "EOD High-Water Mark" : "Intraday Peak Equity"}
                    </div>
                    <div className="mt-1 font-mono text-lg font-bold tabular-nums">
                      {formatUsd(ddResult.activeHighWaterMark)}
                    </div>
                  </div>
                  <div className="rounded-lg border bg-muted/25 p-3">
                    <div className="text-[11px] text-muted-foreground">Liquidation Threshold</div>
                    <div className="mt-1 font-mono text-lg font-bold text-destructive tabular-nums">
                      {formatUsd(ddResult.liquidationThresholdUsd)}
                    </div>
                    {ddResult.lockedAtOrigin ? (
                      <div className="mt-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                        Locked at starting capital
                      </div>
                    ) : null}
                  </div>
                  <div className="rounded-lg border bg-muted/25 p-3">
                    <div className="text-[11px] text-muted-foreground">Remaining Headroom</div>
                    <div className="mt-1 font-mono text-lg font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                      {formatUsd(ddResult.remainingBufferUsd)}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">Drawdown Allowance Consumed</span>
                    <span className="font-mono font-semibold tabular-nums">{ddResult.usedPct}%</span>
                  </div>
                  <Progress value={ddResult.usedPct} className="h-2" />
                </div>
              </CardContent>
            </Card>

            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle className="text-base">Dynamic Contract Scaling Ladder</CardTitle>
                <CardDescription>
                  Max permitted contracts scale automatically as your funded profit buffer grows.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-xs">Profit Buffer</TableHead>
                      <TableHead className="text-right text-xs">E-Mini</TableHead>
                      <TableHead className="text-right text-xs">Micro</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {DEFAULT_FUTURES_SCALING_LADDER.map((step) => {
                      const active = step.tierName === contractCap.tierName;
                      return (
                        <TableRow key={step.tierName} className={active ? "bg-primary/[0.06]" : ""}>
                          <TableCell className="text-xs font-medium">
                            <div className="flex items-center gap-1.5">
                              <span>{formatUsd(step.minProfitUsd)}+</span>
                              {active ? (
                                <Badge variant="secondary" className="text-[10px]">
                                  Current
                                </Badge>
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs font-semibold tabular-nums">
                            {step.maxMiniContracts} cts
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs tabular-nums text-muted-foreground">
                            {step.maxMicroContracts} cts
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* TAB 2: Recurring Monthly Subs, Dunning & Activation Fee Gate */}
        <TabsContent value="billing" className="space-y-4">
          <div className="grid gap-4">
            {subs.map((sub) => (
              <Card key={sub.id}>
                <CardContent className="flex flex-col gap-4 p-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold">{sub.id}</span>
                      <span className="text-sm font-semibold">{sub.planName}</span>
                      <Badge variant="outline" className="text-[10px]">
                        {sub.platform}
                      </Badge>
                      {sub.status === "passed_awaiting_activation" ? (
                        <Badge className="bg-amber-600 text-white text-[10px]">
                          Passed · Activation Fee Due
                        </Badge>
                      ) : sub.status === "dunning_grace" ? (
                        <Badge variant="destructive" className="text-[10px]">
                          Dunning Grace (48h)
                        </Badge>
                      ) : sub.status === "paused" ? (
                        <Badge variant="secondary" className="text-[10px]">
                          Paused
                        </Badge>
                      ) : (
                        <Badge className="bg-emerald-600 text-white text-[10px]">
                          {sub.activationPaid ? "Funded Live" : "Active Rebill"}
                        </Badge>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <CreditCard className="h-3.5 w-3.5" />
                        ${sub.monthlyFeeUsd}/mo recurring
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <CalendarClock className="h-3.5 w-3.5" />
                        Next billing: {sub.nextRebillDate}
                      </span>
                      <span className="font-mono text-emerald-700 dark:text-emerald-400">
                        Net P&amp;L: +{formatUsd(sub.realizedProfitUsd)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {sub.status === "passed_awaiting_activation" && !sub.activationPaid ? (
                      <Button
                        size="sm"
                        onClick={() => handlePayActivation(sub.id)}
                        className="gap-1.5"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Pay ${sub.activationFeeUsd} Activation Fee &amp; Unlock Funded
                      </Button>
                    ) : null}
                    {sub.status === "dunning_grace" ? (
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => handleSubscriptionAction(sub.id, "retry_dunning")}
                        className="gap-1.5"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Retry Card Now (Keep Account Active)
                      </Button>
                    ) : null}
                    {sub.status === "active" && !sub.activationPaid ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleSubscriptionAction(sub.id, "pause")}
                        className="gap-1.5"
                      >
                        <Pause className="h-3.5 w-3.5" />
                        Pause Rebill
                      </Button>
                    ) : null}
                    {sub.status === "paused" ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleSubscriptionAction(sub.id, "resume")}
                        className="gap-1.5"
                      >
                        <Play className="h-3.5 w-3.5" />
                        Resume Rebill
                      </Button>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        {/* TAB 3: CME / CBOT / NYMEX / COMEX Non-Pro vs Pro Attestation */}
        <TabsContent value="cme">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                CME Group Real-Time Market Data Subscriber Attestation
              </CardTitle>
              <CardDescription>
                Exchange compliance requires self-certification of Non-Professional vs. Professional
                status before live Level 1 / Level 2 feeds are routed to Rithmic or Tradovate.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setSubscriberType("non_professional")}
                  className={`rounded-xl border p-4 text-left transition ${
                    subscriberType === "non_professional"
                      ? "border-primary bg-primary/10"
                      : "border-border hover:bg-muted/30"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold">Non-Professional Subscriber</span>
                    <Badge variant="secondary">$0/mo Included</Badge>
                  </div>
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    Natural person trading exclusively for personal/prop-evaluation purposes; not
                    registered with FINRA, NFA, SEC, or CFTC.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setSubscriberType("professional")}
                  className={`rounded-xl border p-4 text-left transition ${
                    subscriberType === "professional"
                      ? "border-primary bg-primary/10"
                      : "border-border hover:bg-muted/30"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold">Professional Subscriber</span>
                    <Badge variant="outline">$135/mo / Exchange</Badge>
                  </div>
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    Registered financial adviser, broker-dealer, corporate entity, or managing
                    third-party client capital.
                  </p>
                </button>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-medium text-foreground">
                  Subscribed Exchange Feeds (Level 1 Top-of-Book + L2 Depth)
                </div>
                <div className="flex flex-wrap gap-2">
                  {(["CME", "CBOT", "NYMEX", "COMEX"] as const).map((ex) => {
                    const active = exchanges.includes(ex);
                    return (
                      <button
                        key={ex}
                        type="button"
                        onClick={() => toggleExchange(ex)}
                        className={`rounded-lg border px-3 py-1.5 font-mono text-xs font-semibold transition ${
                          active
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border text-muted-foreground hover:bg-muted"
                        }`}
                      >
                        {ex}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/30 p-3.5 text-xs">
                <div>
                  <div className="font-semibold text-foreground">
                    Estimated Monthly Exchange Pass-Through Fee: ${monthlyExchangeFee}/mo
                  </div>
                  <div className="text-muted-foreground">
                    Exchanges selected: {exchanges.join(", ") || "None"}
                  </div>
                </div>
                <Button onClick={handleSignAttestation} className="gap-1.5">
                  <ShieldCheck className="h-4 w-4" />
                  {attestationSigned ? "Update CME Attestation" : "Certify & Activate Data Feeds"}
                </Button>
              </div>

              {attestationSigned ? (
                <div className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  CME Group attestation is active and synchronized with your Rithmic &amp; Tradovate logins.
                </div>
              ) : (
                <div className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-300">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  Submit your attestation above to prevent delayed quotes on CME Globex instruments.
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
