"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Download,
  RotateCcw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Target,
  Terminal,
  Wallet,
} from "lucide-react";
import {
  calculateCheckoutBreakdown,
  computeDrawdownHeadroom,
  getActiveTraderCheckoutMethods,
  getCheckoutMethodsVersion,
  subscribeCheckoutMethods,
} from "@pfaas/platform-core";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import {
  CHALLENGE_CATALOG,
  completeChallengePurchase,
  setActiveAccountId,
  useTraderStore,
  type TradingPlatformType,
} from "@/lib/trader-store";
import {
  AccountPhaseBadge,
  KpiMetricCard,
  PageHeader,
  formatUsd,
} from "@/components/trader/shared";

export function MarketplacePage() {
  const [modelFilter, setModelFilter] = useState<string>("ALL");
  const filtered = CHALLENGE_CATALOG.filter((c) =>
    modelFilter === "ALL" ? true : c.model === modelFilter,
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Challenge Marketplace"
        description="Select a funded evaluation tier or instant funding model with transparent drawdown guardrails."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/challenge-comparison">Compare Plans Side-by-Side</Link>
          </Button>
        }
      />

      <div className="flex flex-wrap gap-2">
        {["ALL", "2-Step Evaluation", "1-Step Express", "Instant Funded"].map((m) => (
          <Button
            key={m}
            variant={modelFilter === m ? "default" : "outline"}
            size="sm"
            onClick={() => setModelFilter(m)}
          >
            {m === "ALL" ? "All Programs" : m}
          </Button>
        ))}
      </div>

      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        {filtered.map((plan) => (
          <Card key={plan.id} className={plan.popular ? "border-primary ring-1 ring-primary/30" : ""}>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">{plan.model}</span>
                {plan.popular ? (
                  <Badge className="bg-primary text-primary-foreground">
                    <Sparkles className="mr-1 h-3 w-3" />
                    Popular
                  </Badge>
                ) : null}
              </div>
              <CardTitle className="mt-1.5 text-lg">{plan.name}</CardTitle>
              <CardDescription>
                Up to {plan.profitSplitPct}% profit split · {plan.payoutCadence}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-baseline justify-between border-y border-border/70 py-3">
                <div>
                  <div className="text-xs text-muted-foreground">Account Capital</div>
                  <div className="font-serif text-xl font-semibold tabular-nums">
                    {formatUsd(plan.accountSizeUsd)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-muted-foreground">One-time Fee</div>
                  <div className="font-serif text-2xl font-bold tabular-nums text-primary">
                    ${plan.priceUsd}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg bg-muted/40 p-2">
                  <span className="text-muted-foreground">Daily Loss:</span>{" "}
                  <strong>{plan.maxDailyLossPct}%</strong>
                </div>
                <div className="rounded-lg bg-muted/40 p-2">
                  <span className="text-muted-foreground">Max DD:</span>{" "}
                  <strong>
                    {plan.maxDrawdownPct}% {plan.trailingDrawdown ? "Trailing" : "Static"}
                  </strong>
                </div>
                <div className="rounded-lg bg-muted/40 p-2">
                  <span className="text-muted-foreground">Target:</span>{" "}
                  <strong>
                    {plan.profitTargetStep1Pct > 0
                      ? `${plan.profitTargetStep1Pct}%${plan.profitTargetStep2Pct ? ` / ${plan.profitTargetStep2Pct}%` : ""}`
                      : "None"}
                  </strong>
                </div>
                <div className="rounded-lg bg-muted/40 p-2">
                  <span className="text-muted-foreground">Min Days:</span>{" "}
                  <strong>{plan.minTradingDays}d</strong>
                </div>
              </div>

              <ul className="space-y-1.5 text-xs text-muted-foreground">
                {plan.highlights.map((h) => (
                  <li key={h} className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
            <CardFooter className="flex gap-2">
              <Button variant="outline" size="sm" className="flex-1" asChild>
                <Link href={`/challenge-detail?id=${plan.id}`}>Rules</Link>
              </Button>
              <Button size="sm" className="flex-1" asChild>
                <Link href={`/checkout?plan=${plan.id}`}>Start Now</Link>
              </Button>
            </CardFooter>
          </Card>
        ))}
      </div>
    </div>
  );
}

export function ChallengeDetailPage() {
  const params = useSearchParams();
  const plan =
    CHALLENGE_CATALOG.find((c) => c.id === params.get("id")) ?? CHALLENGE_CATALOG[2];

  return (
    <div className="space-y-6">
      <PageHeader
        title={plan.name}
        description={`${plan.model} · ${formatUsd(plan.accountSizeUsd)} capital allocation`}
        actions={
          <div className="flex gap-2">
            <Button variant="outline" asChild>
              <Link href="/challenge-comparison">Compare All Plans</Link>
            </Button>
            <Button asChild>
              <Link href={`/checkout?plan=${plan.id}`}>Proceed to Checkout (${plan.priceUsd})</Link>
            </Button>
          </div>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Phase Progression Matrix</CardTitle>
          <CardDescription>Transparent targets, loss allowances, and payout terms across every stage</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Rule Parameter</TableHead>
                <TableHead>Phase 1</TableHead>
                <TableHead>{plan.profitTargetStep2Pct ? "Phase 2" : "Funded Live"}</TableHead>
                {plan.profitTargetStep2Pct ? <TableHead>Funded Live</TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell className="font-medium">Profit Target</TableCell>
                <TableCell className="font-mono">
                  {plan.profitTargetStep1Pct > 0 ? `+${plan.profitTargetStep1Pct}%` : "Instant"}
                </TableCell>
                <TableCell className="font-mono">
                  {plan.profitTargetStep2Pct ? `+${plan.profitTargetStep2Pct}%` : "Uncapped"}
                </TableCell>
                {plan.profitTargetStep2Pct ? <TableCell className="font-mono">Uncapped</TableCell> : null}
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">Daily Loss Cap (22:00 UTC)</TableCell>
                <TableCell className="font-mono">{plan.maxDailyLossPct}%</TableCell>
                <TableCell className="font-mono">{plan.maxDailyLossPct}%</TableCell>
                {plan.profitTargetStep2Pct ? (
                  <TableCell className="font-mono">{plan.maxDailyLossPct}%</TableCell>
                ) : null}
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">Max Overall Drawdown</TableCell>
                <TableCell className="font-mono">
                  {plan.maxDrawdownPct}% ({plan.trailingDrawdown ? "Trailing" : "Static"})
                </TableCell>
                <TableCell className="font-mono">{plan.maxDrawdownPct}%</TableCell>
                {plan.profitTargetStep2Pct ? (
                  <TableCell className="font-mono">{plan.maxDrawdownPct}%</TableCell>
                ) : null}
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">Minimum Trading Days</TableCell>
                <TableCell className="font-mono">{plan.minTradingDays} days</TableCell>
                <TableCell className="font-mono">
                  {plan.profitTargetStep2Pct ? `${plan.minTradingDays} days` : "3 days"}
                </TableCell>
                {plan.profitTargetStep2Pct ? <TableCell className="font-mono">4 days / cycle</TableCell> : null}
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">Trader Profit Split &amp; Cadence</TableCell>
                <TableCell className="text-xs text-muted-foreground">Evaluation</TableCell>
                <TableCell className="font-mono">
                  {plan.profitTargetStep2Pct ? "Evaluation" : `${plan.profitSplitPct}% · ${plan.payoutCadence}`}
                </TableCell>
                {plan.profitTargetStep2Pct ? (
                  <TableCell className="font-mono">
                    {plan.profitSplitPct}% · {plan.payoutCadence}
                  </TableCell>
                ) : null}
              </TableRow>
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Drawdown Mechanics</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            {plan.trailingDrawdown
              ? "Trailing drawdown follows your highest closed or intraday high-water-mark equity until locked at initial starting capital."
              : "Static drawdown remains fixed at initial starting capital regardless of unrealized or closed account gains."}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Execution Policies</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            1:{plan.leverage} maximum leverage across FX, Metals &amp; Indices. Expert Advisors and weekend holding permitted on Standard/Pro plans; ±5 min tier-1 news restriction applies on Funded Live stage.
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export function ChallengeComparisonPage() {
  const [modelFilter, setModelFilter] = useState<string>("ALL");
  const rows = CHALLENGE_CATALOG.filter((p) =>
    modelFilter === "ALL" ? true : p.model === modelFilter,
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Compare Challenge Programs"
        description="Side-by-side rules, targets, drawdown types, and fees across every capital tier."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/marketplace">Card View</Link>
          </Button>
        }
      />

      <div className="flex flex-wrap gap-2">
        {["ALL", "2-Step Evaluation", "1-Step Express", "Instant Funded"].map((m) => (
          <Button
            key={m}
            variant={modelFilter === m ? "default" : "outline"}
            size="sm"
            onClick={() => setModelFilter(m)}
          >
            {m === "ALL" ? "All Programs" : m}
          </Button>
        ))}
      </div>

      <Card>
        <CardContent className="pt-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Program</TableHead>
                <TableHead>Model</TableHead>
                <TableHead>Capital</TableHead>
                <TableHead>Target</TableHead>
                <TableHead>Daily / Max DD</TableHead>
                <TableHead>Split</TableHead>
                <TableHead>Fee</TableHead>
                <TableHead className="text-right">Select</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((p) => (
                <TableRow
                  key={p.id}
                  className={p.popular ? "bg-primary/[0.04]" : undefined}
                >
                  <TableCell className="font-medium">
                    <div className="flex items-center gap-2">
                      <span>{p.name}</span>
                      {p.popular ? (
                        <span className="text-[11px] font-semibold text-primary">Popular</span>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">{p.model}</TableCell>
                  <TableCell className="font-mono tabular-nums">{formatUsd(p.accountSizeUsd)}</TableCell>
                  <TableCell className="font-mono text-xs tabular-nums">
                    {p.profitTargetStep1Pct > 0
                      ? `${p.profitTargetStep1Pct}%${p.profitTargetStep2Pct ? ` / ${p.profitTargetStep2Pct}%` : ""}`
                      : "None"}
                  </TableCell>
                  <TableCell className="font-mono text-xs tabular-nums">
                    {p.maxDailyLossPct}% / {p.maxDrawdownPct}%
                  </TableCell>
                  <TableCell className="font-mono tabular-nums">{p.profitSplitPct}%</TableCell>
                  <TableCell className="font-mono font-semibold tabular-nums">${p.priceUsd}</TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" asChild>
                      <Link href={`/checkout?plan=${p.id}`}>Select</Link>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

export function CheckoutPage() {
  const store = useTraderStore();
  const params = useSearchParams();
  const router = useRouter();
  const { toast } = useToast();

  useSyncExternalStore(
    subscribeCheckoutMethods,
    getCheckoutMethodsVersion,
    () => 0,
  );

  const [planId, setPlanId] = useState(
    CHALLENGE_CATALOG.some((c) => c.id === params.get("plan"))
      ? (params.get("plan") as string)
      : CHALLENGE_CATALOG[2].id,
  );
  const [platform, setPlatform] = useState<TradingPlatformType>("MetaTrader 5");
  const [coupon, setCoupon] = useState("");
  const [affiliateCode, setAffiliateCode] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [addonSplit90, setAddonSplit90] = useState(false);
  const [addonNoMinDays, setAddonNoMinDays] = useState(false);
  const [addonResetProtection, setAddonResetProtection] = useState(false);

  const plan = CHALLENGE_CATALOG.find((c) => c.id === planId) ?? CHALLENGE_CATALOG[2];
  const pricing = calculateCheckoutBreakdown(
    plan.priceUsd,
    {
      split90: addonSplit90,
      noTimeLimit: addonNoMinDays,
      resetProtection: addonResetProtection,
    },
    coupon,
    affiliateCode,
  );

  const methods = getActiveTraderCheckoutMethods(store.profile.tenantId, {
    currency,
    amountUsd: pricing.subtotalUsd,
  });

  const [selectedMethodId, setSelectedMethodId] = useState<string>(
    methods[0]?.id ?? "card",
  );
  const chosenMethod = methods.find((m) => m.id === selectedMethodId) ?? methods[0];
  const kycCheckoutGate = Boolean(
    chosenMethod?.kycRequiredBeforeCheckout && store.kyc.status !== "verified",
  );
  const surchargePct = chosenMethod?.passFeeToTrader
    ? chosenMethod.traderFeeSurchargePct
    : 0;
  const surchargeUsd = Number(((pricing.subtotalUsd * surchargePct) / 100).toFixed(2));
  const finalTotal = Number((pricing.subtotalUsd + surchargeUsd).toFixed(2));

  const handleCheckout = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chosenMethod) {
      toast({
        title: "No checkout method available",
        description: "No payment rail is enabled for your firm & currency.",
        variant: "destructive",
      });
      return;
    }
    if (kycCheckoutGate) {
      toast({
        title: "KYC verification required",
        description: `${chosenMethod.displayLabel} requires verified KYC status before checkout.`,
        variant: "destructive",
      });
      return;
    }
    const result = completeChallengePurchase({
      challengeId: plan.id,
      platform,
      paymentMethodLabel: chosenMethod.displayLabel,
      amountPaidUsd: finalTotal,
      discountCode: pricing.couponCode ?? undefined,
      affiliateCode: pricing.affiliateCode ?? undefined,
      addons: {
        split90: addonSplit90,
        noMinDays: addonNoMinDays,
        resetProtection: addonResetProtection,
      },
    });
    toast({
      title: `Order ${result.purchase.orderNumber} completed`,
      description: `Account ${result.account.id} provisioned on ${platform}.`,
    });
    router.push(`/purchase-completed?order=${result.purchase.orderNumber}`);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Challenge Checkout"
        description="Configure your trading platform and complete payment using rails enabled by your prop firm."
      />

      <form onSubmit={handleCheckout} className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">1. Challenge &amp; Trading Platform</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-3">
              <div className="min-w-0 space-y-1.5">
                <Label>Program Tier</Label>
                <Select value={plan.id} onValueChange={setPlanId}>
                  <SelectTrigger className="w-full truncate">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CHALLENGE_CATALOG.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name} (${c.priceUsd})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-0 space-y-1.5">
                <Label>Trading Platform</Label>
                <Select
                  value={platform}
                  onValueChange={(v) => setPlatform(v as TradingPlatformType)}
                >
                  <SelectTrigger className="w-full truncate">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="MetaTrader 5">MetaTrader 5</SelectItem>
                    <SelectItem value="cTrader">cTrader</SelectItem>
                    <SelectItem value="TradeLocker">TradeLocker</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-0 space-y-1.5">
                <Label>Checkout Currency</Label>
                <Select value={currency} onValueChange={setCurrency}>
                  <SelectTrigger className="w-full truncate">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="USD">USD ($)</SelectItem>
                    <SelectItem value="EUR">EUR (€)</SelectItem>
                    <SelectItem value="GBP">GBP (£)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2.5 border-t pt-4 sm:col-span-3">
                <div className="text-xs font-semibold text-foreground">Optional Account Upgrades</div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border p-3 text-xs hover:bg-muted/30">
                    <Checkbox
                      checked={addonSplit90}
                      onCheckedChange={(v) => setAddonSplit90(Boolean(v))}
                    />
                    <div className="flex-1">
                      <div className="font-semibold text-foreground">90/10 Profit Split (+15%)</div>
                      <div className="text-muted-foreground">Lock 90% payout share from your first withdrawal.</div>
                    </div>
                  </label>
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border p-3 text-xs hover:bg-muted/30">
                    <Checkbox
                      checked={addonNoMinDays}
                      onCheckedChange={(v) => setAddonNoMinDays(Boolean(v))}
                    />
                    <div className="flex-1">
                      <div className="font-semibold text-foreground">No Time / Min Days (+10%)</div>
                      <div className="text-muted-foreground">Pass evaluations as soon as profit target is reached.</div>
                    </div>
                  </label>
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border p-3 text-xs hover:bg-muted/30">
                    <Checkbox
                      checked={addonResetProtection}
                      onCheckedChange={(v) => setAddonResetProtection(Boolean(v))}
                    />
                    <div className="flex-1">
                      <div className="font-semibold text-foreground">1-Click Reset Protection (+12%)</div>
                      <div className="text-muted-foreground">Includes 1 complimentary Phase 1 reset if breached.</div>
                    </div>
                  </label>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <CreditCard className="h-4 w-4 text-primary" />
                2. Payment Method ({methods.length} Active for {store.profile.tenantName})
              </CardTitle>
              <CardDescription>
                Controlled live via Platform Admin provisioning and Prop Firm checkout toggles.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {kycCheckoutGate ? (
                <div className="flex flex-col gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>
                      {chosenMethod?.displayLabel} requires KYC identity verification before completing payment.
                    </span>
                  </div>
                  <Button variant="outline" size="sm" asChild>
                    <Link href="/verification">Verify KYC</Link>
                  </Button>
                </div>
              ) : null}

              {methods.length === 0 ? (
                <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">
                  No payment methods are currently enabled for {currency} at ${pricing.subtotalUsd.toFixed(2)}. Try switching
                  currency to USD or contact support.
                </div>
              ) : (
                <RadioGroup
                  value={chosenMethod?.id ?? ""}
                  onValueChange={setSelectedMethodId}
                  className="space-y-3"
                >
                  {methods.map((m) => (
                    <label
                      key={m.id}
                      htmlFor={`pm-${m.id}`}
                      className={`flex cursor-pointer items-start justify-between gap-3 rounded-xl border p-4 transition ${
                        chosenMethod?.id === m.id
                          ? "border-primary bg-primary/5"
                          : "border-border hover:bg-muted/30"
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <RadioGroupItem value={m.id} id={`pm-${m.id}`} className="mt-1" />
                        <div>
                          <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                            <span>{m.displayLabel}</span>
                            {m.badgeText ? (
                              <Badge variant="secondary" className="text-[10px]">
                                {m.badgeText}
                              </Badge>
                            ) : null}
                            {m.kycRequiredBeforeCheckout ? (
                              <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                                KYC Verified
                              </span>
                            ) : null}
                          </div>
                          <p className="text-xs text-muted-foreground">{m.subtitle}</p>
                          <p className="mt-1 text-[11px] text-muted-foreground">
                            Processor: {m.processorName} · Settlement: {m.settlementWindow}
                          </p>
                        </div>
                      </div>
                      <div className="text-right font-mono text-xs text-muted-foreground">
                        {m.passFeeToTrader ? `+${m.traderFeeSurchargePct}% fee` : "0% fee"}
                      </div>
                    </label>
                  ))}
                </RadioGroup>
              )}
            </CardContent>
          </Card>
        </div>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-base">Order Summary</CardTitle>
            <CardDescription>{plan.name}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="chk-coupon">Promo Code</Label>
              <Input
                id="chk-coupon"
                value={coupon}
                onChange={(e) => setCoupon(e.target.value)}
                placeholder="Enter promo code"
              />
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {["APEX10", "VIP15", "RESET20"].map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setCoupon(code)}
                    className={`rounded-md border px-2 py-0.5 font-mono text-[11px] transition-colors ${
                      coupon.trim().toUpperCase() === code
                        ? "border-primary bg-primary/10 font-semibold text-primary"
                        : "border-border text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {code}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="chk-affiliate">Affiliate / IB Partner Code (Optional)</Label>
              <Input
                id="chk-affiliate"
                value={affiliateCode}
                onChange={(e) => setAffiliateCode(e.target.value)}
                placeholder="e.g. ALEX-APEX15"
              />
            </div>
            <div className="space-y-2 border-t pt-3 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Program Fee</span>
                <span className="font-mono tabular-nums">${plan.priceUsd.toFixed(2)}</span>
              </div>
              {pricing.addonsUsd > 0 ? (
                <div className="flex justify-between text-muted-foreground">
                  <span>Account Add-ons</span>
                  <span className="font-mono tabular-nums">+${pricing.addonsUsd.toFixed(2)}</span>
                </div>
              ) : null}
              {pricing.discountUsd > 0 && pricing.couponCode ? (
                <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                  <span>Discount ({pricing.couponCode} · {pricing.discountPct}%)</span>
                  <span className="font-mono tabular-nums">-${pricing.discountUsd.toFixed(2)}</span>
                </div>
              ) : null}
              {surchargeUsd > 0 ? (
                <div className="flex justify-between text-muted-foreground">
                  <span>Processor Fee</span>
                  <span className="font-mono tabular-nums">+${surchargeUsd.toFixed(2)}</span>
                </div>
              ) : null}
              <div className="flex justify-between border-t pt-2 text-base font-semibold">
                <span>Total Due</span>
                <span className="font-mono tabular-nums">${finalTotal.toFixed(2)}</span>
              </div>
            </div>
            <Button type="submit" className="w-full" disabled={!chosenMethod || kycCheckoutGate}>
              <ShieldCheck className="mr-1.5 h-4 w-4" />
              Complete Purchase (${finalTotal.toFixed(2)})
            </Button>
          </CardContent>
        </Card>
      </form>
    </div>
  );
}

export function CheckoutValidationPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Checkout Validation & 3DS"
        description="Confirming payment processor authorization and instant bridge provisioning."
      />
      <Card>
        <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
          <ShieldCheck className="h-10 w-10 text-primary" />
          <p className="max-w-md text-sm text-muted-foreground">
            Your payment verification is complete. Proceed to view your newly provisioned credentials.
          </p>
          <Button asChild>
            <Link href="/purchase-completed">Continue to Receipt</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

export function CheckoutFailurePage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Payment Authorization Declined"
        description="Your card issuer or wallet timed out before settlement completed."
      />
      <Card className="border-destructive/30">
        <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
          <AlertCircle className="h-10 w-10 text-destructive" />
          <p className="max-w-md text-sm text-muted-foreground">
            No funds were captured. Retry with another enabled checkout rail or lower order size.
          </p>
          <div className="flex gap-2">
            <Button variant="outline" asChild>
              <Link href="/support">Contact Billing Support</Link>
            </Button>
            <Button asChild>
              <Link href="/checkout">Return to Checkout</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export function PurchaseCompletedPage() {
  const store = useTraderStore();
  const params = useSearchParams();
  const orderNumber = params.get("order");
  const purchase =
    store.purchases.find((p) => p.orderNumber === orderNumber) ?? store.purchases[0];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Challenge Provisioned Successfully"
        description="Your trading credentials are live and synced to your workspace."
      />
      {purchase ? (
        <Card className="border-emerald-500/40 bg-emerald-500/5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              Order {purchase.orderNumber} Confirmed
            </CardTitle>
            <CardDescription>
              {purchase.planName} · {purchase.platform} · Paid ${purchase.amountPaidUsd.toFixed(2)} via{" "}
              {purchase.paymentMethodLabel}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <Button asChild>
              <Link href={`/account-detail?id=${purchase.provisionedAccountId ?? ""}`}>
                Inspect New Account ({purchase.provisionedAccountId})
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/trading-credentials">View Platform Credentials</Link>
            </Button>
            <Button variant="ghost" asChild>
              <Link href="/dashboard">Go to Dashboard</Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

export function PurchaseHistoryPage() {
  const store = useTraderStore();
  const [query, setQuery] = useState("");

  const filteredPurchases = store.purchases.filter((p) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return `${p.orderNumber} ${p.planName} ${p.platform} ${p.paymentMethodLabel} ${p.provisionedAccountId ?? ""}`
      .toLowerCase()
      .includes(q);
  });

  const totalSpent = store.purchases.reduce((s, p) => s + p.amountPaidUsd, 0);
  const provisionedCount = store.purchases.filter((p) => Boolean(p.provisionedAccountId)).length;

  const exportCsv = () => {
    const header = "OrderNumber,Program,Platform,PaymentMethod,AccountId,AmountPaidUSD,PurchasedAt\n";
    const rows = filteredPurchases
      .map((p) =>
        [
          p.orderNumber,
          `"${p.planName}"`,
          p.platform,
          `"${p.paymentMethodLabel}"`,
          p.provisionedAccountId ?? "",
          p.amountPaidUsd.toFixed(2),
          p.purchasedAt,
        ].join(","),
      )
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "apex-purchase-history.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Purchase History & Invoices"
        description="Complete billing ledger for challenge enrollments and account resets."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={exportCsv}>
              <Download className="mr-1.5 h-4 w-4" />
              Export CSV
            </Button>
            <Button size="sm" asChild>
              <Link href="/marketplace">
                <ShoppingBag className="mr-1.5 h-4 w-4" />
                Buy Challenge
              </Link>
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiMetricCard
          label="Total Billing Volume"
          value={formatUsd(totalSpent)}
          hint={`${store.purchases.length} completed order(s)`}
          icon={<Wallet className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Provisioned Accounts"
          value={String(provisionedCount)}
          hint="Live credentials synced to workspace"
          tone="positive"
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Latest Enrollment"
          value={store.purchases[0]?.orderNumber ?? "—"}
          hint={store.purchases[0]?.planName ?? "No purchases yet"}
          icon={<ShoppingBag className="h-4 w-4" />}
        />
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base">Billing Ledger ({filteredPurchases.length})</CardTitle>
            <CardDescription>Click View to open or print an itemized receipt.</CardDescription>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              aria-label="Search purchases"
              placeholder="Search order, plan, account..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-8"
            />
          </div>
        </CardHeader>
        <CardContent className="pt-0">
          {filteredPurchases.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
              <p className="text-sm text-muted-foreground">No orders match &ldquo;{query}&rdquo;.</p>
              <Button variant="outline" size="sm" onClick={() => setQuery("")}>
                <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                Clear Search
              </Button>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Order #</TableHead>
                  <TableHead>Program</TableHead>
                  <TableHead>Platform</TableHead>
                  <TableHead>Payment Method</TableHead>
                  <TableHead>Account</TableHead>
                  <TableHead className="text-right">Paid</TableHead>
                  <TableHead className="text-right">Invoice</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredPurchases.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="font-mono text-xs">{p.orderNumber}</TableCell>
                    <TableCell className="font-medium">{p.planName}</TableCell>
                    <TableCell className="text-xs">{p.platform}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{p.paymentMethodLabel}</TableCell>
                    <TableCell className="font-mono text-xs">{p.provisionedAccountId ?? "—"}</TableCell>
                    <TableCell className="text-right font-mono font-semibold tabular-nums">
                      ${p.amountPaidUsd.toFixed(2)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="sm" asChild>
                        <Link href={`/invoice-detail?order=${p.orderNumber}`}>View</Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export function MyChallengesPage() {
  const store = useTraderStore();
  const router = useRouter();
  const { toast } = useToast();
  const evals = store.accounts.filter((a) => a.phase !== "funded");

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Evaluations & Challenges"
        description="Track Phase 1 and Phase 2 progression across all challenge enrollments."
        actions={
          <Button asChild>
            <Link href="/marketplace">New Challenge</Link>
          </Button>
        }
      />
      {evals.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center gap-3 py-10 text-center">
            <p className="text-sm font-medium text-foreground">All current accounts are funded.</p>
            <Button asChild size="sm">
              <Link href="/marketplace">Browse New Challenge Tiers</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {evals.map((acc) => {
            const dd = computeDrawdownHeadroom({
              startingBalance: acc.startingBalance,
              balance: acc.balance,
              equity: acc.equity,
              dailyStartEquity: acc.dailyStartEquity,
              maxDailyLossPct: acc.maxDailyLossPct,
              maxDrawdownPct: acc.maxDrawdownPct,
              profitTargetPct: acc.profitTargetPct,
              trailingDrawdown: acc.trailingDrawdown,
              highWaterMarkEquity: acc.highWaterMarkEquity,
            });
            return (
              <Card key={acc.id}>
                <CardHeader className="flex flex-row items-start justify-between gap-2 pb-2">
                  <div>
                    <CardTitle className="text-base">{acc.label}</CardTitle>
                    <CardDescription className="font-mono text-xs">
                      {acc.id} · {acc.platform} · Target +{acc.profitTargetPct}%
                    </CardDescription>
                  </div>
                  <AccountPhaseBadge phase={acc.phase} />
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-3 gap-3 rounded-lg bg-muted/40 p-3 text-xs">
                    <div>
                      <div className="text-muted-foreground">Live Equity</div>
                      <div className="font-mono font-semibold tabular-nums">{formatUsd(acc.equity)}</div>
                    </div>
                    <div>
                      <div className="text-muted-foreground">Trading Days</div>
                      <div className="font-mono font-semibold tabular-nums">
                        {acc.tradingDaysCompleted} / {acc.minTradingDays}
                      </div>
                    </div>
                    <div>
                      <div className="text-muted-foreground">Daily Buffer</div>
                      <div className="font-mono font-semibold tabular-nums">{formatUsd(dd.dailyBufferUsd)}</div>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs text-muted-foreground">
                        <span>Profit Target Progress</span>
                        <span className="font-mono font-semibold tabular-nums text-foreground">
                          {Math.max(0, Math.round(dd.profitProgressPct))}%
                        </span>
                      </div>
                      <Progress value={Math.max(0, Math.min(100, dd.profitProgressPct))} className="h-1.5" />
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs text-muted-foreground">
                        <span>Max Drawdown Used</span>
                        <span className="font-mono tabular-nums">{dd.maxUsedPct}%</span>
                      </div>
                      <Progress value={dd.maxUsedPct} className="h-1.5" />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    {acc.status === "breached" ? (
                      <Button variant="outline" size="sm" asChild>
                        <Link href="/account-breach">Breach Report</Link>
                      </Button>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setActiveAccountId(acc.id);
                          toast({ title: `Workspace switched to ${acc.id}` });
                          router.push("/web-terminal");
                        }}
                      >
                        <Terminal className="mr-1.5 h-3.5 w-3.5" />
                        Set Active &amp; Trade
                      </Button>
                    )}
                    <div className="flex gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setActiveAccountId(acc.id);
                          router.push("/objectives");
                        }}
                      >
                        <Target className="mr-1.5 h-3.5 w-3.5" />
                        Objectives
                      </Button>
                      <Button size="sm" asChild>
                        <Link href={`/account-detail?id=${acc.id}`}>Inspect</Link>
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
