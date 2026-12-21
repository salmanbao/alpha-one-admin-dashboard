"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Award,
  Calculator,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Landmark,
  Layers,
  PenLine,
  Receipt,
  RotateCcw,
  Scale,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Tag,
  Target,
  Terminal,
  Timer,
  TrendingUp,
  Wallet,
} from "lucide-react";
import {
  calculateCheckoutBreakdown,
  checkGlobalSanctionsMatch,
  computeDrawdownHeadroom,
  evaluatePhasePromotion,
  findSharedPromoCoupon,
  getActiveTraderCheckoutMethods,
  getCheckoutMethodsVersion,
  getSharedChallengeTemplatesVersion,
  getSharedPromosVersion,
  listSharedPromoCoupons,
  subscribeCheckoutMethods,
  subscribeSharedChallengeTemplates,
  subscribeSharedPromos,
} from "@pfaas/platform-core";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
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
  completeResetCheckout,
  getMergedChallengeCatalog,
  promoteEvaluationAccount,
  setActiveAccountId,
  useTraderStore,
  type ChallengeCatalogItem,
  type TradingPlatformType,
} from "@/lib/trader-store";
import {
  AccountPhaseBadge,
  KpiMetricCard,
  PageHeader,
  formatUsd,
} from "@/components/trader/shared";
import { QrCodeSvg } from "@/components/trader/qr-code-svg";
import { FirmMarketContextLine } from "@/components/trader/firm-market-context-line";
import {
  PROP_FIRM_TYPE_CATALOG,
  getTenantFirmProfilesVersion,
  readTenantFirmProfile,
  subscribeTenantFirmProfiles,
} from "@pfaas/platform-core";

const FX_RATES: Record<string, { rate: number; symbol: string }> = {
  USD: { rate: 1.0, symbol: "$" },
  EUR: { rate: 0.92, symbol: "€" },
  GBP: { rate: 0.79, symbol: "£" },
};

const SIZE_FILTERS = [
  { id: 0, label: "All Sizes" },
  { id: 5_000, label: "$5K" },
  { id: 10_000, label: "$10K" },
  { id: 25_000, label: "$25K" },
  { id: 50_000, label: "$50K" },
  { id: 100_000, label: "$100K" },
  { id: 200_000, label: "$200K" },
] as const;

const MAX_COMBINED_ALLOCATION_USD = 400_000;

function formatCurrencyDisplay(amountUsd: number, currency: string): string {
  const fx = FX_RATES[currency] ?? FX_RATES.USD;
  const converted = Number((amountUsd * fx.rate).toFixed(2));
  return `${fx.symbol}${converted.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function getPlanConsistencyLabel(plan: ChallengeCatalogItem): string {
  if (plan.model === "2-Step Evaluation") return "None (0% cap)";
  if (plan.model === "1-Step Express") return "45% Best-Day Cap";
  return "35% Best-Day Cap";
}

function getPlanNewsWeekendPolicy(plan: ChallengeCatalogItem): {
  newsEval: string;
  newsFunded: string;
  weekend: string;
  eaAllowed: string;
  copyTrading: string;
} {
  if (plan.model === "2-Step Evaluation") {
    return {
      newsEval: "Unrestricted",
      newsFunded: "±5 min Tier-1 blackout",
      weekend: "Allowed (FX, Metals, Crypto)",
      eaAllowed: "Allowed (non-HFT / non-arb)",
      copyTrading: "Own accounts only",
    };
  }
  if (plan.model === "1-Step Express") {
    return {
      newsEval: "Unrestricted",
      newsFunded: "±5 min Tier-1 blackout",
      weekend: "Allowed (close Indices Fri)",
      eaAllowed: "Allowed (risk-managed EAs)",
      copyTrading: "Own accounts only",
    };
  }
  return {
    newsEval: "N/A (Instant Live)",
    newsFunded: "Strict ±5 min blackout",
    weekend: "Flat before 21:45 UTC Fri",
    eaAllowed: "Trade-management EAs only",
    copyTrading: "Prohibited on Instant tier",
  };
}

function getNextUtcRolloverCountdown(): string {
  const now = new Date();
  const target = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate(),
      22,
      0,
      0,
    ),
  );
  if (now.getTime() >= target.getTime()) {
    target.setUTCDate(target.getUTCDate() + 1);
  }
  const diffSec = Math.max(0, Math.floor((target.getTime() - now.getTime()) / 1000));
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  return `${String(hrs).padStart(2, "0")}h ${String(mins).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`;
}

export function MarketplacePage() {
  const store = useTraderStore();
  const [modelFilter, setModelFilter] = useState<string>("ALL");
  const [sizeFilter, setSizeFilter] = useState<number>(0);
  const tplVersion = useSyncExternalStore(
    subscribeSharedChallengeTemplates,
    getSharedChallengeTemplatesVersion,
    () => 0,
  );
  const catalog = tplVersion >= 0 ? getMergedChallengeCatalog() : CHALLENGE_CATALOG;
  const filtered = catalog.filter((c) => {
    if (modelFilter !== "ALL" && c.model !== modelFilter) return false;
    if (sizeFilter !== 0 && c.accountSizeUsd !== sizeFilter) return false;
    return true;
  });

  const activeAllocationUsd = store.accounts
    .filter((a) => a.status === "active")
    .reduce((sum, a) => sum + a.startingBalance, 0);
  const allocationPct = Math.min(
    100,
    Math.round((activeAllocationUsd / MAX_COMBINED_ALLOCATION_USD) * 100),
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Challenge Marketplace"
        description="Select a funded evaluation tier or instant funding model with institutional raw spreads and transparent drawdown guardrails."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/challenge-comparison">Compare Plans Side-by-Side</Link>
          </Button>
        }
      />

      <FirmMarketContextLine tenantId={store.profile.tenantId} />

      <Card className="border-primary/25 bg-gradient-to-r from-primary/[0.06] via-card to-emerald-500/[0.05]">
        <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
              <Layers className="h-4 w-4 text-primary" />
              <span>Max Combined Capital Allocation: $400,000</span>
              <Badge variant="outline" className="font-mono text-[10px]">
                Up to $2M via Scaling Plan
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Active allocation across your {store.profile.tenantName} accounts:{" "}
              <span className="font-mono font-semibold text-foreground">
                {formatUsd(activeAllocationUsd)}
              </span>{" "}
              / {formatUsd(MAX_COMBINED_ALLOCATION_USD)} ({allocationPct}% utilized ·{" "}
              {formatUsd(Math.max(0, MAX_COMBINED_ALLOCATION_USD - activeAllocationUsd))} remaining).
            </p>
          </div>
          <div className="w-full space-y-1 sm:w-52 shrink-0">
            <Progress value={allocationPct} className="h-2" />
            <div className="flex justify-between font-mono text-[10px] text-muted-foreground">
              <span>{formatUsd(activeAllocationUsd)} active</span>
              <span>$400K cap</span>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-muted-foreground mr-1">Model:</span>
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

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold text-muted-foreground mr-1">Account Size:</span>
          {SIZE_FILTERS.map((sf) => (
            <button
              key={sf.id}
              type="button"
              onClick={() => setSizeFilter(sf.id)}
              className={`rounded-full border px-3 py-1 font-mono text-xs font-medium transition-colors ${
                sizeFilter === sf.id
                  ? "border-primary bg-primary text-primary-foreground shadow-xs"
                  : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground"
              }`}
            >
              {sf.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            <p className="text-sm font-medium text-foreground">
              No programs match this Model + Account Size combination.
            </p>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setModelFilter("ALL");
                setSizeFilter(0);
              }}
            >
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
              Reset Filters
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((plan) => {
            const refundable = plan.model !== "Instant Funded";
            const consistencyLabel = getPlanConsistencyLabel(plan);
            return (
              <Card
                key={plan.id}
                className={`flex flex-col justify-between ${
                  plan.popular ? "border-primary ring-1 ring-primary/30" : ""
                }`}
              >
                <div>
                  <CardHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-muted-foreground">
                        {plan.model}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {refundable ? (
                          <Badge
                            variant="outline"
                            className="border-emerald-500/40 bg-emerald-500/10 text-[10px] text-emerald-700 dark:text-emerald-400"
                          >
                            100% Refundable on 1st Payout
                          </Badge>
                        ) : (
                          <Badge variant="secondary" className="text-[10px]">
                            Funded Day 1
                          </Badge>
                        )}
                        {plan.popular ? (
                          <Badge className="bg-primary text-primary-foreground text-[10px]">
                            <Sparkles className="mr-1 h-3 w-3" />
                            Popular
                          </Badge>
                        ) : null}
                      </div>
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
                        <div className="text-xs text-muted-foreground">
                          {refundable ? "Refundable Fee" : "One-time Fee"}
                        </div>
                        <div className="font-serif text-2xl font-bold tabular-nums text-primary">
                          ${plan.priceUsd}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="rounded-lg bg-muted/40 p-2">
                        <div className="text-[10px] text-muted-foreground">Daily Loss Cap</div>
                        <div className="font-mono font-semibold">{plan.maxDailyLossPct}%</div>
                      </div>
                      <div className="rounded-lg bg-muted/40 p-2">
                        <div className="text-[10px] text-muted-foreground">Drawdown Type</div>
                        <div className="font-mono font-semibold">
                          {plan.maxDrawdownPct}%{" "}
                          {plan.trailingDrawdown ? "EOD Trailing" : "Static Balance"}
                        </div>
                      </div>
                      <div className="rounded-lg bg-muted/40 p-2">
                        <div className="text-[10px] text-muted-foreground">Profit Target</div>
                        <div className="font-mono font-semibold">
                          {plan.profitTargetStep1Pct > 0
                            ? `${plan.profitTargetStep1Pct}%${plan.profitTargetStep2Pct ? ` / ${plan.profitTargetStep2Pct}%` : ""}`
                            : "None (Instant)"}
                        </div>
                      </div>
                      <div className="rounded-lg bg-muted/40 p-2">
                        <div className="text-[10px] text-muted-foreground">Max Leverage</div>
                        <div className="font-mono font-semibold">1:{plan.leverage}</div>
                      </div>
                      <div className="rounded-lg bg-muted/40 p-2">
                        <div className="text-[10px] text-muted-foreground">Min Trading Days</div>
                        <div className="font-mono font-semibold">{plan.minTradingDays} days</div>
                      </div>
                      <div className="rounded-lg bg-muted/40 p-2">
                        <div className="text-[10px] text-muted-foreground">Consistency Rule</div>
                        <div className="font-mono font-semibold">{consistencyLabel}</div>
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
                </div>
                <CardFooter className="flex gap-2">
                  <Button variant="outline" size="sm" className="flex-1" asChild>
                    <Link href={`/challenge-detail?id=${plan.id}`}>Full Rules</Link>
                  </Button>
                  <Button size="sm" className="flex-1" asChild>
                    <Link href={`/checkout?plan=${plan.id}`}>Start Now</Link>
                  </Button>
                </CardFooter>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function ChallengeDetailPage() {
  const params = useSearchParams();
  const tplVersion = useSyncExternalStore(
    subscribeSharedChallengeTemplates,
    getSharedChallengeTemplatesVersion,
    () => 0,
  );
  const catalog = tplVersion >= 0 ? getMergedChallengeCatalog() : CHALLENGE_CATALOG;
  const plan =
    catalog.find((c) => c.id === params.get("id")) ??
    catalog.find((c) => c.popular) ??
    catalog[0];

  const [simReturnPct, setSimReturnPct] = useState<number>(6);
  const refundable = plan.model !== "Instant Funded";
  const policies = getPlanNewsWeekendPolicy(plan);
  const consistencyLabel = getPlanConsistencyLabel(plan);
  const fundedMinDaysLabel =
    plan.model === "Instant Funded"
      ? `${plan.minTradingDays} profitable days`
      : `${plan.minTradingDays} days / cycle`;

  const simGrossProfitUsd = Number(
    ((plan.accountSizeUsd * simReturnPct) / 100).toFixed(2),
  );
  const simTraderShareUsd = Number(
    ((simGrossProfitUsd * plan.profitSplitPct) / 100).toFixed(2),
  );
  const simFirmShareUsd = Number((simGrossProfitUsd - simTraderShareUsd).toFixed(2));
  const simFeeRefundUsd = refundable ? plan.priceUsd : 0;
  const simFirstPayoutTotalUsd = Number(
    (simTraderShareUsd + simFeeRefundUsd).toFixed(2),
  );

  const ddFloorUsd = Number(
    (plan.accountSizeUsd * (1 - plan.maxDrawdownPct / 100)).toFixed(2),
  );
  const dailyLossCapUsd = Number(
    ((plan.accountSizeUsd * plan.maxDailyLossPct) / 100).toFixed(2),
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title={plan.name}
        description={`${plan.model} · ${formatUsd(plan.accountSizeUsd)} capital allocation · 1:${plan.leverage} leverage`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <Link href="/challenge-comparison">Compare All Plans</Link>
            </Button>
            <Button asChild>
              <Link href={`/checkout?plan=${plan.id}`}>
                Proceed to Checkout (${plan.priceUsd})
              </Link>
            </Button>
          </div>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Phase Progression Matrix</CardTitle>
          <CardDescription>
            Plan-specific targets, loss allowances, consistency rules, and payout terms across every stage
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Rule Parameter</TableHead>
                <TableHead>{plan.model === "Instant Funded" ? "Instant Funded Live" : "Phase 1"}</TableHead>
                {plan.model !== "Instant Funded" ? (
                  <TableHead>{plan.profitTargetStep2Pct ? "Phase 2" : "Funded Live"}</TableHead>
                ) : null}
                {plan.profitTargetStep2Pct ? <TableHead>Funded Live</TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell className="font-medium">Profit Target</TableCell>
                <TableCell className="font-mono">
                  {plan.profitTargetStep1Pct > 0
                    ? `+${plan.profitTargetStep1Pct}% (${formatUsd((plan.accountSizeUsd * plan.profitTargetStep1Pct) / 100)})`
                    : "Uncapped (Live Day 1)"}
                </TableCell>
                {plan.model !== "Instant Funded" ? (
                  <TableCell className="font-mono">
                    {plan.profitTargetStep2Pct
                      ? `+${plan.profitTargetStep2Pct}% (${formatUsd((plan.accountSizeUsd * plan.profitTargetStep2Pct) / 100)})`
                      : "Uncapped"}
                  </TableCell>
                ) : null}
                {plan.profitTargetStep2Pct ? (
                  <TableCell className="font-mono">Uncapped</TableCell>
                ) : null}
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">Daily Loss Cap (22:00 UTC Reset)</TableCell>
                <TableCell className="font-mono">
                  {plan.maxDailyLossPct}% ({formatUsd(dailyLossCapUsd)})
                </TableCell>
                {plan.model !== "Instant Funded" ? (
                  <TableCell className="font-mono">{plan.maxDailyLossPct}%</TableCell>
                ) : null}
                {plan.profitTargetStep2Pct ? (
                  <TableCell className="font-mono">{plan.maxDailyLossPct}%</TableCell>
                ) : null}
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">Max Overall Drawdown</TableCell>
                <TableCell className="font-mono">
                  {plan.maxDrawdownPct}% ({plan.trailingDrawdown ? "EOD Trailing" : "Static Balance"})
                </TableCell>
                {plan.model !== "Instant Funded" ? (
                  <TableCell className="font-mono">
                    {plan.maxDrawdownPct}% ({plan.trailingDrawdown ? "EOD Trailing" : "Static"})
                  </TableCell>
                ) : null}
                {plan.profitTargetStep2Pct ? (
                  <TableCell className="font-mono">
                    {plan.maxDrawdownPct}% ({plan.trailingDrawdown ? "EOD Trailing" : "Static"})
                  </TableCell>
                ) : null}
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">Minimum Trading Days</TableCell>
                <TableCell className="font-mono">
                  {plan.model === "Instant Funded"
                    ? fundedMinDaysLabel
                    : `${plan.minTradingDays} days`}
                </TableCell>
                {plan.model !== "Instant Funded" ? (
                  <TableCell className="font-mono">
                    {plan.profitTargetStep2Pct
                      ? `${plan.minTradingDays} days`
                      : fundedMinDaysLabel}
                  </TableCell>
                ) : null}
                {plan.profitTargetStep2Pct ? (
                  <TableCell className="font-mono">{fundedMinDaysLabel}</TableCell>
                ) : null}
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">Consistency Rule</TableCell>
                <TableCell className="font-mono text-xs">{consistencyLabel}</TableCell>
                {plan.model !== "Instant Funded" ? (
                  <TableCell className="font-mono text-xs">{consistencyLabel}</TableCell>
                ) : null}
                {plan.profitTargetStep2Pct ? (
                  <TableCell className="font-mono text-xs">{consistencyLabel}</TableCell>
                ) : null}
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">Max Leverage</TableCell>
                <TableCell className="font-mono">1:{plan.leverage}</TableCell>
                {plan.model !== "Instant Funded" ? (
                  <TableCell className="font-mono">1:{plan.leverage}</TableCell>
                ) : null}
                {plan.profitTargetStep2Pct ? (
                  <TableCell className="font-mono">1:{plan.leverage}</TableCell>
                ) : null}
              </TableRow>
              <TableRow>
                <TableCell className="font-medium">Trader Profit Split &amp; Cadence</TableCell>
                <TableCell className="font-mono text-xs">
                  {plan.model === "Instant Funded"
                    ? `${plan.profitSplitPct}% · ${plan.payoutCadence}`
                    : "Evaluation"}
                </TableCell>
                {plan.model !== "Instant Funded" ? (
                  <TableCell className="font-mono text-xs">
                    {plan.profitTargetStep2Pct
                      ? "Evaluation"
                      : `${plan.profitSplitPct}% · ${plan.payoutCadence}`}
                  </TableCell>
                ) : null}
                {plan.profitTargetStep2Pct ? (
                  <TableCell className="font-mono text-xs">
                    {plan.profitSplitPct}% · {plan.payoutCadence}
                  </TableCell>
                ) : null}
              </TableRow>
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Interactive Profit Split & Fee Refund Simulator */}
      <Card className="border-primary/30 bg-gradient-to-br from-primary/[0.05] via-card to-emerald-500/[0.04]">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Calculator className="h-4 w-4 text-primary" />
            Interactive Funded Profit Split &amp; Fee Refund Simulator
          </CardTitle>
          <CardDescription>
            Estimate your 1st funded payout on {plan.name} ({plan.profitSplitPct}% split
            {refundable ? ` + $${plan.priceUsd} evaluation fee refund` : ""}).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium text-foreground">Simulated Funded Profit (%)</span>
              <span className="font-mono text-base font-bold text-primary tabular-nums">
                +{simReturnPct}% ({formatUsd(simGrossProfitUsd)})
              </span>
            </div>
            <Slider
              value={[simReturnPct]}
              min={1}
              max={20}
              step={1}
              onValueChange={(vals) => setSimReturnPct(vals[0] ?? 6)}
            />
            <div className="flex justify-between font-mono text-[11px] text-muted-foreground">
              <span>+1% ({formatUsd(plan.accountSizeUsd * 0.01)})</span>
              <span>+5% ({formatUsd(plan.accountSizeUsd * 0.05)})</span>
              <span>+10% ({formatUsd(plan.accountSizeUsd * 0.1)})</span>
              <span>+20% ({formatUsd(plan.accountSizeUsd * 0.2)})</span>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-border/80 bg-background/80 p-3.5">
              <div className="text-[11px] text-muted-foreground">Gross Realized Profit</div>
              <div className="mt-1 font-mono text-lg font-bold tabular-nums">
                {formatUsd(simGrossProfitUsd)}
              </div>
              <div className="text-[11px] text-muted-foreground">
                Firm share ({100 - plan.profitSplitPct}%): {formatUsd(simFirmShareUsd)}
              </div>
            </div>
            <div className="rounded-xl border border-border/80 bg-background/80 p-3.5">
              <div className="text-[11px] text-muted-foreground">
                Trader Split ({plan.profitSplitPct}%)
              </div>
              <div className="mt-1 font-mono text-lg font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                {formatUsd(simTraderShareUsd)}
              </div>
              <div className="text-[11px] text-muted-foreground">
                Cadence: {plan.payoutCadence}
              </div>
            </div>
            <div className="rounded-xl border border-border/80 bg-background/80 p-3.5">
              <div className="text-[11px] text-muted-foreground">1st Payout Fee Refund</div>
              <div className="mt-1 font-mono text-lg font-bold text-primary tabular-nums">
                {refundable ? `+${formatUsd(simFeeRefundUsd)}` : "$0.00"}
              </div>
              <div className="text-[11px] text-muted-foreground">
                {refundable ? "100% base fee returned" : "No eval fee on Instant"}
              </div>
            </div>
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5">
              <div className="text-[11px] font-medium text-emerald-800 dark:text-emerald-300">
                Total 1st Withdrawal Cash
              </div>
              <div className="mt-1 font-mono text-xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                {formatUsd(simFirstPayoutTotalUsd)}
              </div>
              <div className="text-[11px] text-emerald-800/80 dark:text-emerald-300/80">
                ROI on ${plan.priceUsd} fee:{" "}
                {Math.round((simFirstPayoutTotalUsd / Math.max(1, plan.priceUsd)) * 100)}%
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Scale className="h-4 w-4 text-primary" />
              Drawdown Calculation Formula
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs text-muted-foreground">
            <div className="rounded-lg border border-border/80 bg-muted/35 p-3 font-mono text-[11px] text-foreground">
              {plan.trailingDrawdown ? (
                <>
                  <div>Max Loss Floor = lower of Starting Balance or Peak End-of-Day Equity × {(1 - plan.maxDrawdownPct / 100).toFixed(2)}</div>
                  <div className="mt-1 text-muted-foreground">
                    Initial floor: {formatUsd(ddFloorUsd)} · Locks at {formatUsd(plan.accountSizeUsd)} once you reach +{plan.maxDrawdownPct}% closed profit.
                  </div>
                </>
              ) : (
                <>
                  <div>Max Loss Floor = Starting Balance × {(1 - plan.maxDrawdownPct / 100).toFixed(2)} = {formatUsd(ddFloorUsd)}</div>
                  <div className="mt-1 text-muted-foreground">
                    Fixed static floor never trails upward — profits increase your total loss cushion dollar-for-dollar.
                  </div>
                </>
              )}
            </div>
            <div className="rounded-lg border border-border/80 bg-muted/35 p-3 font-mono text-[11px] text-foreground">
              <div>Daily Loss Floor = higher of Day-Start Balance or Equity × {(1 - plan.maxDailyLossPct / 100).toFixed(2)}</div>
              <div className="mt-1 text-muted-foreground">
                Resets daily at 22:00 UTC (00:00 Server Time). Includes unrealized floating PnL, swaps, and commissions.
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Receipt className="h-4 w-4 text-primary" />
              Refundable Fee Terms
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs text-muted-foreground">
            {refundable ? (
              <>
                <p className="leading-relaxed">
                  Your base evaluation enrollment fee of{" "}
                  <strong className="font-mono text-foreground">${plan.priceUsd}.00</strong> is{" "}
                  <strong className="text-emerald-700 dark:text-emerald-400">100% refundable</strong>{" "}
                  and automatically credited alongside your first approved Funded Live profit split withdrawal.
                </p>
                <ul className="space-y-1.5 pt-1">
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    <span>No separate refund claim form required — toggled directly on Payout Request.</span>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    <span>Optional checkout add-ons (90% split, weekly payouts, reset protection) are non-refundable.</span>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    <span>Unused evaluations with zero executed trades qualify for a 14-day full billing refund.</span>
                  </li>
                </ul>
              </>
            ) : (
              <p className="leading-relaxed">
                Instant Funded accounts bypass Phase 1 and Phase 2 evaluations with immediate Day-1 live profit split eligibility. Because live risk capital is allocated immediately, the one-time activation fee of{" "}
                <strong className="font-mono text-foreground">${plan.priceUsd}.00</strong> is non-refundable once the first trade is executed.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Execution & Compliance Policy Matrix + Raw Spread Schedule */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="h-4 w-4 text-primary" />
              Execution &amp; Compliance Policy Matrix
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableBody className="text-xs">
                <TableRow>
                  <TableCell className="font-medium">High-Impact News Trading</TableCell>
                  <TableCell className="text-right">
                    Eval: <strong className="text-foreground">{policies.newsEval}</strong> · Funded:{" "}
                    <strong className="text-foreground">{policies.newsFunded}</strong>
                  </TableCell>
                </TableRow>
                <TableRow>
                  <TableCell className="font-medium">Weekend Holding</TableCell>
                  <TableCell className="text-right font-medium text-foreground">
                    {policies.weekend}
                  </TableCell>
                </TableRow>
                <TableRow>
                  <TableCell className="font-medium">Expert Advisors (EAs) / Bots</TableCell>
                  <TableCell className="text-right font-medium text-foreground">
                    {policies.eaAllowed}
                  </TableCell>
                </TableRow>
                <TableRow>
                  <TableCell className="font-medium">Copy Trading</TableCell>
                  <TableCell className="text-right font-medium text-foreground">
                    {policies.copyTrading}
                  </TableCell>
                </TableRow>
                <TableRow>
                  <TableCell className="font-medium">Prohibited Strategies</TableCell>
                  <TableCell className="text-right text-destructive">
                    Latency arb, tick scalping, reverse/group hedging, account sharing
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <TrendingUp className="h-4 w-4 text-primary" />
              Raw Spread, Commission &amp; Swap-Free Schedule
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs">Asset Class</TableHead>
                  <TableHead className="text-xs">Raw ECN Spread</TableHead>
                  <TableHead className="text-xs">Commission (RT)</TableHead>
                  <TableHead className="text-right text-xs">Leverage</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="font-mono text-xs">
                <TableRow>
                  <TableCell className="font-sans font-medium">FX Majors &amp; Minors</TableCell>
                  <TableCell>From 0.0 pips</TableCell>
                  <TableCell>$3.50 / lot</TableCell>
                  <TableCell className="text-right">1:{plan.leverage}</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell className="font-sans font-medium">Metals (XAU / XAG)</TableCell>
                  <TableCell>From 0.12 pts</TableCell>
                  <TableCell>$3.50 / lot</TableCell>
                  <TableCell className="text-right">1:{Math.min(30, plan.leverage)}</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell className="font-sans font-medium">Indices (NAS100 / US30)</TableCell>
                  <TableCell>From 0.6 pts</TableCell>
                  <TableCell>$0.00 / lot</TableCell>
                  <TableCell className="text-right">1:{Math.min(20, plan.leverage)}</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell className="font-sans font-medium">Crypto (BTC / ETH)</TableCell>
                  <TableCell>Market Raw</TableCell>
                  <TableCell>0.04% notional</TableCell>
                  <TableCell className="text-right">1:2</TableCell>
                </TableRow>
              </TableBody>
            </Table>
            <p className="mt-3 text-[11px] text-muted-foreground">
              Swap-Free (Islamic) execution profile is available at checkout ($0 overnight financing on FX &amp; Metals; 7-day admin-free window).
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export function ChallengeComparisonPage() {
  const [modelFilter, setModelFilter] = useState<string>("ALL");
  const tplVersion = useSyncExternalStore(
    subscribeSharedChallengeTemplates,
    getSharedChallengeTemplatesVersion,
    () => 0,
  );
  const catalog = tplVersion >= 0 ? getMergedChallengeCatalog() : CHALLENGE_CATALOG;
  const rows = catalog.filter((p) =>
    modelFilter === "ALL" ? true : p.model === modelFilter,
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Compare Challenge Programs"
        description="Side-by-side institutional matrix of drawdown mechanics, leverage, consistency caps, refundable fees, and payout cadence."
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

      {/* Desktop Comparison Table */}
      <Card className="hidden md:block">
        <CardContent className="overflow-x-auto pt-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Program</TableHead>
                <TableHead>Capital</TableHead>
                <TableHead>Target</TableHead>
                <TableHead>Daily / Max Loss</TableHead>
                <TableHead>Drawdown Type</TableHead>
                <TableHead>Leverage</TableHead>
                <TableHead>Min Days</TableHead>
                <TableHead>Payout Cadence</TableHead>
                <TableHead>Consistency</TableHead>
                <TableHead>Refundable Fee</TableHead>
                <TableHead>News / Weekend</TableHead>
                <TableHead>Split</TableHead>
                <TableHead>Fee</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((p) => {
                const refundable = p.model !== "Instant Funded";
                const pol = getPlanNewsWeekendPolicy(p);
                return (
                  <TableRow
                    key={p.id}
                    className={p.popular ? "bg-primary/[0.04]" : undefined}
                  >
                    <TableCell className="font-medium whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <Link
                          href={`/challenge-detail?id=${p.id}`}
                          className="hover:text-primary hover:underline"
                        >
                          {p.name}
                        </Link>
                        {p.popular ? (
                          <Badge className="px-1.5 py-0 text-[9px]">Popular</Badge>
                        ) : null}
                      </div>
                      <div className="text-[11px] text-muted-foreground">{p.model}</div>
                    </TableCell>
                    <TableCell className="font-mono tabular-nums whitespace-nowrap">
                      {formatUsd(p.accountSizeUsd)}
                    </TableCell>
                    <TableCell className="font-mono text-xs tabular-nums whitespace-nowrap">
                      {p.profitTargetStep1Pct > 0
                        ? `${p.profitTargetStep1Pct}%${p.profitTargetStep2Pct ? ` / ${p.profitTargetStep2Pct}%` : ""}`
                        : "None"}
                    </TableCell>
                    <TableCell className="font-mono text-xs tabular-nums whitespace-nowrap">
                      {p.maxDailyLossPct}% / {p.maxDrawdownPct}%
                    </TableCell>
                    <TableCell className="text-xs whitespace-nowrap">
                      <Badge variant="outline" className="text-[10px]">
                        {p.trailingDrawdown ? "EOD Trailing" : "Static Balance"}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-mono text-xs tabular-nums">
                      1:{p.leverage}
                    </TableCell>
                    <TableCell className="font-mono text-xs tabular-nums">
                      {p.minTradingDays}d
                    </TableCell>
                    <TableCell className="text-xs whitespace-nowrap">{p.payoutCadence}</TableCell>
                    <TableCell className="font-mono text-xs whitespace-nowrap">
                      {getPlanConsistencyLabel(p)}
                    </TableCell>
                    <TableCell className="text-xs whitespace-nowrap">
                      {refundable ? (
                        <span className="font-medium text-emerald-700 dark:text-emerald-400">
                          100% on 1st Payout
                        </span>
                      ) : (
                        <span className="text-muted-foreground">N/A (Instant)</span>
                      )}
                    </TableCell>
                    <TableCell className="text-[11px] text-muted-foreground">
                      <div>News: {pol.newsFunded}</div>
                      <div>Wknd: {pol.weekend.split(" ")[0]}</div>
                    </TableCell>
                    <TableCell className="font-mono font-semibold tabular-nums">
                      {p.profitSplitPct}%
                    </TableCell>
                    <TableCell className="font-mono font-semibold tabular-nums">
                      ${p.priceUsd}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" asChild>
                        <Link href={`/checkout?plan=${p.id}`}>Select</Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Mobile Comparison Cards */}
      <div className="space-y-4 md:hidden">
        {rows.map((p) => {
          const refundable = p.model !== "Instant Funded";
          const pol = getPlanNewsWeekendPolicy(p);
          return (
            <Card key={p.id} className={p.popular ? "border-primary ring-1 ring-primary/30" : ""}>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-muted-foreground">{p.model}</span>
                  <span className="font-mono text-base font-bold text-primary">${p.priceUsd}</span>
                </div>
                <CardTitle className="text-base">{p.name}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-md bg-muted/40 p-2">
                    <div className="text-[10px] text-muted-foreground">Capital / Split</div>
                    <div className="font-mono font-semibold">
                      {formatUsd(p.accountSizeUsd)} · {p.profitSplitPct}%
                    </div>
                  </div>
                  <div className="rounded-md bg-muted/40 p-2">
                    <div className="text-[11px] text-muted-foreground">Drawdown Type</div>
                    <div className="font-mono font-semibold">
                      {p.maxDailyLossPct}% / {p.maxDrawdownPct}%{" "}
                      {p.trailingDrawdown ? "Trailing" : "Static"}
                    </div>
                  </div>
                  <div className="rounded-md bg-muted/40 p-2">
                    <div className="text-[10px] text-muted-foreground">Leverage / Min Days</div>
                    <div className="font-mono font-semibold">
                      1:{p.leverage} · {p.minTradingDays}d
                    </div>
                  </div>
                  <div className="rounded-md bg-muted/40 p-2">
                    <div className="text-[10px] text-muted-foreground">Consistency</div>
                    <div className="font-mono font-semibold">{getPlanConsistencyLabel(p)}</div>
                  </div>
                  <div className="rounded-md bg-muted/40 p-2">
                    <div className="text-[10px] text-muted-foreground">Payout Cadence</div>
                    <div className="font-medium">{p.payoutCadence}</div>
                  </div>
                  <div className="rounded-md bg-muted/40 p-2">
                    <div className="text-[10px] text-muted-foreground">Refundable Fee</div>
                    <div className="font-medium">
                      {refundable ? "100% on 1st Payout" : "N/A"}
                    </div>
                  </div>
                </div>
                <div className="text-[11px] text-muted-foreground">
                  News: {pol.newsFunded} · Weekend: {pol.weekend}
                </div>
                <div className="flex gap-2 pt-1">
                  <Button variant="outline" size="sm" className="flex-1" asChild>
                    <Link href={`/challenge-detail?id=${p.id}`}>Rules</Link>
                  </Button>
                  <Button size="sm" className="flex-1" asChild>
                    <Link href={`/checkout?plan=${p.id}`}>Select Plan</Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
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
  const tplVersion = useSyncExternalStore(
    subscribeSharedChallengeTemplates,
    getSharedChallengeTemplatesVersion,
    () => 0,
  );
  const promosVersion = useSyncExternalStore(
    subscribeSharedPromos,
    getSharedPromosVersion,
    () => 0,
  );

  const catalog = tplVersion >= 0 ? getMergedChallengeCatalog() : CHALLENGE_CATALOG;
  const isResetMode = params.get("mode") === "reset";
  const resetAccountId = params.get("accountId") ?? "";
  const resetAccount = isResetMode
    ? store.accounts.find((a) => a.id === resetAccountId) ??
      store.accounts.find((a) => a.status === "breached") ??
      null
    : null;

  const defaultPopularPlan = catalog.find((c) => c.popular) ?? catalog[0];
  const matchedResetPlan = resetAccount
    ? catalog.find((c) => c.accountSizeUsd === resetAccount.startingBalance) ??
      defaultPopularPlan
    : defaultPopularPlan;

  const [planId, setPlanId] = useState(
    isResetMode && resetAccount
      ? matchedResetPlan.id
      : catalog.some((c) => c.id === params.get("plan"))
        ? (params.get("plan") as string)
        : defaultPopularPlan.id,
  );
  const firmProfilesVersion = useSyncExternalStore(
    subscribeTenantFirmProfiles,
    getTenantFirmProfilesVersion,
    () => 0,
  );
  void firmProfilesVersion;
  const resolvedFirmTenantId =
    store.profile.tenantId === "apex-markets" ? "tenant-alpha" : store.profile.tenantId;
  const firmProfile = readTenantFirmProfile(resolvedFirmTenantId);
  const firmTypeSpec = PROP_FIRM_TYPE_CATALOG[firmProfile.firmType];
  const allowedPlatforms = (
    firmProfile.supportedPlatforms.length > 0
      ? firmProfile.supportedPlatforms
      : firmTypeSpec.defaultPlatforms
  ) as TradingPlatformType[];

  const [platform, setPlatform] = useState<TradingPlatformType>(
    resetAccount?.platform && allowedPlatforms.includes(resetAccount.platform)
      ? resetAccount.platform
      : allowedPlatforms[0] ?? "MetaTrader 5",
  );
  const effectivePlatform: TradingPlatformType = allowedPlatforms.includes(platform)
    ? platform
    : allowedPlatforms[0] ?? "MetaTrader 5";
  const [spreadProfile, setSpreadProfile] = useState<"raw_ecn" | "standard">("raw_ecn");
  const [swapFreeIslamic, setSwapFreeIslamic] = useState(false);

  const initialPromo = params.get("promo") ?? (isResetMode ? "RESET20" : "");
  const [couponInput, setCouponInput] = useState(initialPromo);
  const [appliedCoupon, setAppliedCoupon] = useState(initialPromo);
  const [promoFeedback, setPromoFeedback] = useState<{
    type: "success" | "error";
    message: string;
    code?: string;
    reason?: string;
  } | null>(null);

  const [affiliateCode, setAffiliateCode] = useState(params.get("ref") ?? "");
  const [currency, setCurrency] = useState("USD");
  const [addonSplit90, setAddonSplit90] = useState(false);
  const [addonNoMinDays, setAddonNoMinDays] = useState(false);
  const [addonResetProtection, setAddonResetProtection] = useState(false);
  const [addonBiWeekly, setAddonBiWeekly] = useState(false);
  const [addonWeeklyPayouts, setAddonWeeklyPayouts] = useState(false);

  // Billing Address & optional VAT/Tax ID
  const [billingAddress, setBillingAddress] = useState(
    store.profile.billingAddress || "420 Bishopsgate, London EC2N 4AH",
  );
  const [billingCountry, setBillingCountry] = useState(store.profile.country);
  const [vatTaxId, setVatTaxId] = useState("");

  // Mandatory e-signature state
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [eSignName, setESignName] = useState(store.profile.fullName);

  // Interactive payment step state
  const [cardHolder, setCardHolder] = useState(store.profile.fullName);
  const [cardNumber, setCardNumber] = useState("4242 •••• •••• 4242");
  const [cardExpiry, setCardExpiry] = useState("09/29");
  const [cardCvc, setCardCvc] = useState("842");
  const [cryptoNetwork, setCryptoNetwork] = useState<
    "USDT (TRC-20)" | "USDC (TRC-20)" | "USDC (ERC-20)" | "USDT (SOL)"
  >("USDT (TRC-20)");
  const [cryptoConfirmed, setCryptoConfirmed] = useState(false);
  const [cryptoLockSeconds, setCryptoLockSeconds] = useState(15 * 60);
  const [wireConfirmed, setWireConfirmed] = useState(false);
  const [ewalletEmail, setEwalletEmail] = useState(store.profile.email);

  const plan = catalog.find((c) => c.id === planId) ?? defaultPopularPlan;

  // Detect natively included perks so we never double-charge!
  const split90Included = plan.profitSplitPct >= 90;
  const biWeeklyIncluded =
    plan.payoutCadence.toLowerCase().includes("bi-weekly") ||
    plan.payoutCadence.toLowerCase().includes("14d") ||
    plan.payoutCadence.toLowerCase().includes("weekly") ||
    plan.payoutCadence.toLowerCase().includes("10 days");
  const weeklyIncluded = plan.payoutCadence.toLowerCase().includes("weekly (7d)");

  const effectiveAddonSplit90 = !isResetMode && !split90Included && addonSplit90;
  const effectiveAddonBiWeekly =
    !isResetMode && !biWeeklyIncluded && !addonWeeklyPayouts && addonBiWeekly;
  const effectiveAddonWeekly =
    !isResetMode && !weeklyIncluded && addonWeeklyPayouts;
  const effectiveAddonNoMinDays = !isResetMode && addonNoMinDays;
  const effectiveAddonResetProtection = !isResetMode && addonResetProtection;

  const baseProgramPriceUsd =
    isResetMode && resetAccount
      ? Number((plan.priceUsd * 0.85).toFixed(2))
      : plan.priceUsd;

  const basePricing = calculateCheckoutBreakdown(
    baseProgramPriceUsd,
    {
      split90: effectiveAddonSplit90,
      noTimeLimit: effectiveAddonNoMinDays,
      resetProtection: effectiveAddonResetProtection,
    },
    appliedCoupon,
    affiliateCode,
  );

  // Itemized add-on amounts
  const split90Usd = effectiveAddonSplit90
    ? Number((baseProgramPriceUsd * 0.15).toFixed(2))
    : 0;
  const noMinDaysUsd = effectiveAddonNoMinDays
    ? Number((baseProgramPriceUsd * 0.1).toFixed(2))
    : 0;
  const resetProtectionUsd = effectiveAddonResetProtection
    ? Number((baseProgramPriceUsd * 0.12).toFixed(2))
    : 0;
  const biWeeklyAddonUsd = effectiveAddonBiWeekly
    ? Number((baseProgramPriceUsd * 0.1).toFixed(2))
    : 0;
  const weeklyAddonUsd = effectiveAddonWeekly
    ? Number((baseProgramPriceUsd * 0.15).toFixed(2))
    : 0;

  const itemizedAddons = [
    ...(split90Usd > 0 ? [{ label: "90/10 Profit Split (+15%)", usd: split90Usd }] : []),
    ...(biWeeklyAddonUsd > 0 ? [{ label: "Bi-weekly Payouts (+10%)", usd: biWeeklyAddonUsd }] : []),
    ...(weeklyAddonUsd > 0 ? [{ label: "Weekly (7-day) Payouts (+15%)", usd: weeklyAddonUsd }] : []),
    ...(noMinDaysUsd > 0 ? [{ label: "No Min Trading Days (+10%)", usd: noMinDaysUsd }] : []),
    ...(resetProtectionUsd > 0 ? [{ label: "1-Click Reset Protection (+12%)", usd: resetProtectionUsd }] : []),
    ...(swapFreeIslamic && !isResetMode ? [{ label: "Swap-Free / Islamic Execution", usd: 0 }] : []),
  ];

  const totalAddonsUsd = Number(
    (
      split90Usd +
      noMinDaysUsd +
      resetProtectionUsd +
      biWeeklyAddonUsd +
      weeklyAddonUsd
    ).toFixed(2),
  );
  const preDiscountUsd = Number((baseProgramPriceUsd + totalAddonsUsd).toFixed(2));
  const sharedCoupon =
    promosVersion >= 0 ? findSharedPromoCoupon(appliedCoupon) : undefined;
  const matchedAffiliateCoupon = store.affiliateCoupons.find(
    (c) => c.active && c.code.toUpperCase() === appliedCoupon.trim().toUpperCase(),
  );
  const effectiveDiscountPct = sharedCoupon
    ? sharedCoupon.discountPct
    : basePricing.discountPct > 0
      ? basePricing.discountPct
      : matchedAffiliateCoupon
        ? matchedAffiliateCoupon.discountPct
        : 0;
  const effectiveCouponCode = sharedCoupon
    ? sharedCoupon.code
    : basePricing.discountPct > 0
      ? basePricing.couponCode
      : matchedAffiliateCoupon
        ? matchedAffiliateCoupon.code
        : null;
  const effectiveDiscountUsd = Number(
    ((preDiscountUsd * effectiveDiscountPct) / 100).toFixed(2),
  );
  const effectiveSubtotalUsd = Number(
    Math.max(0, preDiscountUsd - effectiveDiscountUsd).toFixed(2),
  );

  const sanctionsCheck = checkGlobalSanctionsMatch({
    countryCode: store.profile.country,
    email: store.profile.email,
  });

  const methods = getActiveTraderCheckoutMethods(store.profile.tenantId, {
    currency,
    amountUsd: effectiveSubtotalUsd,
  });

  const preferredMethodParam = params.get("method");
  const initialMethodId = (() => {
    if (preferredMethodParam === "crypto") {
      const cryptoM = methods.find((m) => m.category === "crypto" || m.id === "crypto");
      if (cryptoM) return cryptoM.id;
    }
    return methods[0]?.id ?? "card";
  })();

  const [selectedMethodId, setSelectedMethodId] = useState<string>(initialMethodId);
  const chosenMethod = methods.find((m) => m.id === selectedMethodId) ?? methods[0];
  const kycCheckoutGate = Boolean(
    chosenMethod?.kycRequiredBeforeCheckout && store.kyc.status !== "verified",
  );
  const surchargePct = chosenMethod?.passFeeToTrader
    ? chosenMethod.traderFeeSurchargePct
    : 0;
  const surchargeUsd = Number(((effectiveSubtotalUsd * surchargePct) / 100).toFixed(2));
  const finalTotalUsd = Number((effectiveSubtotalUsd + surchargeUsd).toFixed(2));

  const paymentKind: "card" | "crypto" | "wire" | "ewallet" =
    chosenMethod?.category === "crypto" || chosenMethod?.id === "crypto"
      ? "crypto"
      : chosenMethod?.category === "bank" || chosenMethod?.id === "bank_transfer"
        ? "wire"
        : chosenMethod?.category === "ewallet"
          ? "ewallet"
          : "card";

  // 15-minute crypto quote-lock countdown timer
  useEffect(() => {
    if (paymentKind !== "crypto" || cryptoConfirmed) return;
    const id = window.setInterval(() => {
      setCryptoLockSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [paymentKind, cryptoConfirmed]);

  const cryptoDepositAddresses: Record<typeof cryptoNetwork, string> = {
    "USDT (TRC-20)": "TY7vApexMkt9kL2xQ4pR8mN1vC3zW6bH9",
    "USDC (TRC-20)": "TR4mApexUsdc7pW2kL9qN5xJ8vB1cZ4fD2",
    "USDC (ERC-20)": "0x742d35Cc6634C0532925a3b844Bc454e4438f44e",
    "USDT (SOL)": "ApEx7mK9vQ2xR4pL8nJ5wC3zB6hF1tY9uD4sG",
  };
  const activeCryptoAddress = cryptoDepositAddresses[cryptoNetwork];
  const wireReference = `APX-${store.profile.traderId.replace(/\D/g, "")}-${plan.accountSizeUsd / 1000}K`;

  const copyInline = (label: string, val: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(val).catch(() => {});
    }
    toast({ title: `${label} copied`, description: val });
  };

  const handleApplyPromo = (codeOverride?: string) => {
    const raw = (codeOverride ?? couponInput).trim().toUpperCase();
    if (!raw) {
      setAppliedCoupon("");
      setPromoFeedback(null);
      return;
    }
    const allShared = listSharedPromoCoupons();
    const sharedHit = findSharedPromoCoupon(raw);
    const inactiveShared = allShared.find(
      (c) => c.code.toUpperCase() === raw && !c.active,
    );
    const affiliateHit = store.affiliateCoupons.find(
      (c) => c.active && c.code.toUpperCase() === raw,
    );
    const pricingCheck = calculateCheckoutBreakdown(
      baseProgramPriceUsd,
      { split90: false, noTimeLimit: false, resetProtection: false },
      raw,
      affiliateCode,
    );

    if (sharedHit) {
      if (
        typeof sharedHit.maxRedemptions === "number" &&
        sharedHit.redemptions >= sharedHit.maxRedemptions
      ) {
        setAppliedCoupon("");
        setPromoFeedback({
          type: "error",
          code: raw,
          reason: "usage_cap_reached",
          message: `Code "${raw}" has reached its redemption cap.`,
        });
        return;
      }
      setAppliedCoupon(sharedHit.code);
      setPromoFeedback({
        type: "success",
        code: sharedHit.code,
        message: `Applied ${sharedHit.code} — ${sharedHit.discountPct}% OFF (${sharedHit.description}).`,
      });
      return;
    }

    if (affiliateHit) {
      setAppliedCoupon(affiliateHit.code);
      setPromoFeedback({
        type: "success",
        code: affiliateHit.code,
        message: `Applied partner code ${affiliateHit.code} — ${affiliateHit.discountPct}% OFF.`,
      });
      return;
    }

    if (pricingCheck.discountPct > 0) {
      setAppliedCoupon(raw);
      setPromoFeedback({
        type: "success",
        code: raw,
        message: `Applied ${raw} — ${pricingCheck.discountPct}% OFF.`,
      });
      return;
    }

    setAppliedCoupon("");
    const inferredReason = inactiveShared
      ? "expired"
      : raw.includes("EXPIRED")
        ? "expired"
        : "invalid";
    setPromoFeedback({
      type: "error",
      code: raw,
      reason: inferredReason,
      message: inactiveShared
        ? `Code "${raw}" has expired or is inactive.`
        : `Code "${raw}" is invalid or not eligible for this order.`,
    });
  };

  const eSignValid = termsAccepted && eSignName.trim().length >= 3;
  const paymentStepValid =
    paymentKind === "crypto"
      ? cryptoConfirmed
      : paymentKind === "wire"
        ? wireConfirmed
        : paymentKind === "ewallet"
          ? ewalletEmail.trim().includes("@")
          : cardHolder.trim().length >= 2 &&
            cardNumber.replace(/\s+/g, "").length >= 12 &&
            cardExpiry.trim().length >= 4 &&
            cardCvc.trim().length >= 3;

  const isRefundableBase = !isResetMode && plan.model !== "Instant Funded";
  const quoteMins = Math.floor(cryptoLockSeconds / 60);
  const quoteSecs = cryptoLockSeconds % 60;

  const handleCheckout = (e: React.FormEvent) => {
    e.preventDefault();
    if (sanctionsCheck.blocked) {
      toast({
        title: "Checkout blocked by Platform Sanctions",
        description: sanctionsCheck.reason,
        variant: "destructive",
      });
      return;
    }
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
    if (!eSignValid) {
      toast({
        title: "Trading rules e-signature required",
        description: "Accept the Trading Rules & Terms and type your full legal name to sign.",
        variant: "destructive",
      });
      return;
    }
    if (!paymentStepValid) {
      toast({
        title: "Complete payment authorization",
        description:
          paymentKind === "crypto"
            ? "Confirm your on-chain payment after verifying the deposit address and network."
            : paymentKind === "wire"
              ? "Confirm your bank wire transfer reference before continuing."
              : "Verify your card or wallet details before submitting.",
        variant: "destructive",
      });
      return;
    }
    const paymentLabel =
      paymentKind === "crypto"
        ? `${chosenMethod.displayLabel} · ${cryptoNetwork}`
        : chosenMethod.displayLabel;

    if (isResetMode && resetAccount) {
      const resetRes = completeResetCheckout({
        accountId: resetAccount.id,
        paymentMethodLabel: paymentLabel,
        amountPaidUsd: finalTotalUsd,
        discountCode: effectiveCouponCode ?? undefined,
      });
      if (!resetRes) {
        toast({ title: "Could not locate breached account", variant: "destructive" });
        return;
      }
      toast({
        title: `Reset Order ${resetRes.purchase.orderNumber} completed`,
        description: `Account ${resetRes.account.id} restored to $${resetRes.account.startingBalance.toLocaleString()} Phase 1.`,
      });
      router.push(`/purchase-completed?order=${resetRes.purchase.orderNumber}`);
      return;
    }

    const result = completeChallengePurchase({
      challengeId: plan.id,
      platform: effectivePlatform,
      paymentMethodLabel: paymentLabel,
      amountPaidUsd: finalTotalUsd,
      discountCode: effectiveCouponCode ?? undefined,
      affiliateCode: basePricing.affiliateCode ?? undefined,
      addons: {
        split90: effectiveAddonSplit90,
        noMinDays: effectiveAddonNoMinDays,
        resetProtection: effectiveAddonResetProtection,
        biWeeklyPayouts: effectiveAddonBiWeekly || effectiveAddonWeekly,
      },
    });
    toast({
      title: `Order ${result.purchase.orderNumber} completed`,
      description: `Account ${result.account.id} provisioned on ${platform} (${spreadProfile === "raw_ecn" ? "Raw ECN" : "Standard"}${swapFreeIslamic ? " · Swap-Free" : ""}).`,
    });
    router.push(`/purchase-completed?order=${result.purchase.orderNumber}`);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={
          isResetMode && resetAccount
            ? `Discounted Account Reset · ${resetAccount.id}`
            : "Challenge Checkout"
        }
        description={
          isResetMode && resetAccount
            ? `Restore ${resetAccount.programName} (${resetAccount.id}) to starting balance with your reset discount.`
            : "Configure platform execution profile, account upgrades, billing details, and payment rail."
        }
      />

      {sanctionsCheck.blocked ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-xs text-destructive">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <div className="font-semibold">Sanctions Compliance Hold</div>
            <p className="mt-0.5">{sanctionsCheck.reason}</p>
          </div>
        </div>
      ) : null}

      {isResetMode && resetAccount ? (
        <Card className="border-primary/40 bg-primary/5">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <RotateCcw className="h-4 w-4 text-primary" />
              Discounted Account Reset — {resetAccount.id} ({resetAccount.programName})
            </CardTitle>
            <CardDescription>
              Restores balance &amp; equity to {formatUsd(resetAccount.startingBalance)}, clears breach status, and retains your {resetAccount.platform} login (#{resetAccount.loginId}).
            </CardDescription>
          </CardHeader>
        </Card>
      ) : null}

      <form onSubmit={handleCheckout} className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {isResetMode && resetAccount
                  ? "1. Reset Configuration"
                  : "1. Challenge, Execution Profile & Upgrades"}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="min-w-0 space-y-1.5">
                  <Label>Program Tier</Label>
                  <Select
                    value={plan.id}
                    onValueChange={setPlanId}
                    disabled={Boolean(isResetMode && resetAccount)}
                  >
                    <SelectTrigger className="w-full truncate">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {catalog.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name} ({formatCurrencyDisplay(c.priceUsd, currency)})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="min-w-0 space-y-1.5">
                  <Label>Trading Platform ({firmTypeSpec.shortLabel})</Label>
                  <Select
                    value={effectivePlatform}
                    onValueChange={(v) => setPlatform(v as TradingPlatformType)}
                  >
                    <SelectTrigger className="w-full truncate">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {allowedPlatforms.map((plat) => (
                        <SelectItem key={plat} value={plat}>
                          {plat}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="min-w-0 space-y-1.5">
                  <Label>Display Currency</Label>
                  <Select value={currency} onValueChange={setCurrency}>
                    <SelectTrigger className="w-full truncate">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="USD">USD ($) · 1.00</SelectItem>
                      <SelectItem value="EUR">EUR (€) · 0.92</SelectItem>
                      <SelectItem value="GBP">GBP (£) · 0.79</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {!isResetMode ? (
                <>
                  <div className="grid gap-4 border-t pt-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Spread &amp; Commission Profile</Label>
                      <Select
                        value={spreadProfile}
                        onValueChange={(v) =>
                          setSpreadProfile(v as "raw_ecn" | "standard")
                        }
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="raw_ecn">
                            Raw ECN (0.0 pips · $3.50/lot RT)
                          </SelectItem>
                          <SelectItem value="standard">
                            Standard All-In (0.8 pips · $0 commission)
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/25 px-3.5 py-2.5">
                      <div className="space-y-0.5 text-xs">
                        <div className="font-semibold text-foreground">
                          Swap-Free / Islamic Account
                        </div>
                        <div className="text-muted-foreground">
                          Zero overnight rollover interest ($0 complimentary)
                        </div>
                      </div>
                      <Switch
                        checked={swapFreeIslamic}
                        onCheckedChange={setSwapFreeIslamic}
                        aria-label="Enable Swap-Free Islamic account"
                      />
                    </div>
                  </div>

                  <div className="space-y-2.5 border-t pt-4">
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-semibold text-foreground">
                        Optional Account Upgrades (Non-Refundable Add-ons)
                      </div>
                      <span className="text-[11px] text-muted-foreground">
                        Natively included perks are automatically locked at $0
                      </span>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label
                        className={`flex items-start gap-2.5 rounded-lg border p-3 text-xs ${
                          split90Included
                            ? "border-emerald-500/40 bg-emerald-500/5"
                            : "cursor-pointer border-border hover:bg-muted/30"
                        }`}
                      >
                        <Checkbox
                          checked={split90Included || addonSplit90}
                          disabled={split90Included}
                          onCheckedChange={(v) => setAddonSplit90(Boolean(v))}
                        />
                        <div className="flex-1">
                          <div className="flex items-center justify-between gap-2 font-semibold text-foreground">
                            <span>90/10 Profit Split</span>
                            {split90Included ? (
                              <Badge variant="secondary" className="text-[10px]">
                                Included ($0)
                              </Badge>
                            ) : (
                              <span className="font-mono text-[11px] text-primary">+15%</span>
                            )}
                          </div>
                          <div className="text-muted-foreground">
                            Lock 90% trader profit split from your first funded withdrawal.
                          </div>
                        </div>
                      </label>

                      <label
                        className={`flex items-start gap-2.5 rounded-lg border p-3 text-xs ${
                          biWeeklyIncluded
                            ? "border-emerald-500/40 bg-emerald-500/5"
                            : "cursor-pointer border-border hover:bg-muted/30"
                        }`}
                      >
                        <Checkbox
                          checked={biWeeklyIncluded || addonBiWeekly}
                          disabled={biWeeklyIncluded || addonWeeklyPayouts}
                          onCheckedChange={(v) => setAddonBiWeekly(Boolean(v))}
                        />
                        <div className="flex-1">
                          <div className="flex items-center justify-between gap-2 font-semibold text-foreground">
                            <span>Bi-weekly (14d) Payouts</span>
                            {biWeeklyIncluded ? (
                              <Badge variant="secondary" className="text-[10px]">
                                Included ($0)
                              </Badge>
                            ) : (
                              <span className="font-mono text-[11px] text-primary">+10%</span>
                            )}
                          </div>
                          <div className="text-muted-foreground">
                            Standard 14-day withdrawal cycle starting from first funded trade.
                          </div>
                        </div>
                      </label>

                      <label
                        className={`flex items-start gap-2.5 rounded-lg border p-3 text-xs ${
                          weeklyIncluded
                            ? "border-emerald-500/40 bg-emerald-500/5"
                            : "cursor-pointer border-border hover:bg-muted/30"
                        }`}
                      >
                        <Checkbox
                          checked={weeklyIncluded || addonWeeklyPayouts}
                          disabled={weeklyIncluded}
                          onCheckedChange={(v) => {
                            const checked = Boolean(v);
                            setAddonWeeklyPayouts(checked);
                            if (checked) setAddonBiWeekly(false);
                          }}
                        />
                        <div className="flex-1">
                          <div className="flex items-center justify-between gap-2 font-semibold text-foreground">
                            <span>Weekly (7-day) Payouts</span>
                            {weeklyIncluded ? (
                              <Badge variant="secondary" className="text-[10px]">
                                Included ($0)
                              </Badge>
                            ) : (
                              <span className="font-mono text-[11px] text-primary">+15%</span>
                            )}
                          </div>
                          <div className="text-muted-foreground">
                            Fastest 7-day profit withdrawal eligibility on Funded Live.
                          </div>
                        </div>
                      </label>

                      <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border p-3 text-xs hover:bg-muted/30">
                        <Checkbox
                          checked={addonNoMinDays}
                          onCheckedChange={(v) => setAddonNoMinDays(Boolean(v))}
                        />
                        <div className="flex-1">
                          <div className="flex items-center justify-between gap-2 font-semibold text-foreground">
                            <span>No Time / Min Days</span>
                            <span className="font-mono text-[11px] text-primary">+10%</span>
                          </div>
                          <div className="text-muted-foreground">
                            Pass evaluations immediately upon hitting profit target.
                          </div>
                        </div>
                      </label>

                      <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border p-3 text-xs hover:bg-muted/30 sm:col-span-2">
                        <Checkbox
                          checked={addonResetProtection}
                          onCheckedChange={(v) => setAddonResetProtection(Boolean(v))}
                        />
                        <div className="flex-1">
                          <div className="flex items-center justify-between gap-2 font-semibold text-foreground">
                            <span>1-Click Reset Protection</span>
                            <span className="font-mono text-[11px] text-primary">+12%</span>
                          </div>
                          <div className="text-muted-foreground">
                            Includes 1 complimentary Phase 1 reset if daily or overall drawdown is breached.
                          </div>
                        </div>
                      </label>
                    </div>

                    {/* Interactive Effective Rule Morphing Simulator */}
                    <div
                      data-testid="checkout-rule-morph-preview"
                      className="mt-3 rounded-xl border border-primary/30 bg-primary/[0.04] p-3.5"
                    >
                      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                          <Sparkles className="h-3.5 w-3.5 text-primary" />
                          <span>Live Effective Account Rules (Auto-Morphed)</span>
                        </div>
                        <span className="font-mono text-[11px] text-muted-foreground">
                          {itemizedAddons.length > 0
                            ? `${itemizedAddons.length} upgrade${itemizedAddons.length === 1 ? "" : "s"} active`
                            : "Base plan specification"}
                        </span>
                      </div>
                      <div className="grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-4">
                        <div className="rounded-lg border border-border/70 bg-background/80 px-2.5 py-2">
                          <div className="text-[11px] text-muted-foreground">Profit Split</div>
                          <div className="mt-0.5 font-mono font-semibold text-foreground">
                            {split90Included || effectiveAddonSplit90 ? (
                              <span className="text-emerald-600 dark:text-emerald-400">
                                90/10 {effectiveAddonSplit90 ? "(Upgraded)" : "(Included)"}
                              </span>
                            ) : (
                              `${plan.profitSplitPct}/${100 - plan.profitSplitPct}`
                            )}
                          </div>
                        </div>
                        <div className="rounded-lg border border-border/70 bg-background/80 px-2.5 py-2">
                          <div className="text-[11px] text-muted-foreground">Payout Cycle</div>
                          <div className="mt-0.5 font-mono font-semibold text-foreground">
                            {weeklyIncluded || effectiveAddonWeekly ? (
                              <span className="text-emerald-600 dark:text-emerald-400">Weekly (7d)</span>
                            ) : biWeeklyIncluded || effectiveAddonBiWeekly ? (
                              <span className="text-emerald-600 dark:text-emerald-400">Bi-Weekly (14d)</span>
                            ) : (
                              plan.payoutCadence
                            )}
                          </div>
                        </div>
                        <div className="rounded-lg border border-border/70 bg-background/80 px-2.5 py-2">
                          <div className="text-[11px] text-muted-foreground">Min Trading Days</div>
                          <div className="mt-0.5 font-mono font-semibold text-foreground">
                            {effectiveAddonNoMinDays ? (
                              <span className="text-emerald-600 dark:text-emerald-400">
                                0 Days (Instant)
                              </span>
                            ) : (
                              `${plan.minTradingDays} Days`
                            )}
                          </div>
                        </div>
                        <div className="rounded-lg border border-border/70 bg-background/80 px-2.5 py-2">
                          <div className="text-[11px] text-muted-foreground">Swaps &amp; Reset</div>
                          <div className="mt-0.5 font-mono font-semibold text-foreground">
                            {swapFreeIslamic ? "Swap-Free" : "Standard"} ·{" "}
                            {effectiveAddonResetProtection ? (
                              <span className="text-emerald-600 dark:text-emerald-400">1 Free Reset</span>
                            ) : (
                              "Standard"
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                <div className="flex items-start gap-2.5 rounded-lg border border-primary/30 bg-primary/5 p-3.5 text-xs">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <div>
                    <div className="font-semibold text-foreground">
                      Retains original account add-ons
                    </div>
                    <p className="mt-0.5 text-muted-foreground">
                      Discounted account resets automatically preserve your original profit split ({resetAccount?.profitSplitPct ?? plan.profitSplitPct}%), payout cadence, and execution profile with no additional upgrade fees.
                    </p>
                  </div>
                </div>
              )}

              {/* Billing Address & optional VAT/Tax ID */}
              <div className="grid gap-3 border-t pt-4 sm:grid-cols-3">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="chk-bill-addr" className="text-xs">
                    Billing Address (For Commercial VAT Invoice)
                  </Label>
                  <Input
                    id="chk-bill-addr"
                    value={billingAddress}
                    onChange={(e) => setBillingAddress(e.target.value)}
                    placeholder="Street address, City, Postal Code"
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="chk-bill-country" className="text-xs">
                    Billing Country
                  </Label>
                  <Input
                    id="chk-bill-country"
                    value={billingCountry}
                    onChange={(e) => setBillingCountry(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-3">
                  <Label htmlFor="chk-vat" className="text-xs">
                    VAT / Corporate Tax ID (Optional — Reverse Charge Eligible)
                  </Label>
                  <Input
                    id="chk-vat"
                    value={vatTaxId}
                    onChange={(e) => setVatTaxId(e.target.value)}
                    placeholder="e.g. GB123456789 or EU VAT ID (leave blank for individual)"
                    className="h-9 font-mono text-xs"
                  />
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

              {/* Localized Regional APM Express Rails (PIX / UPI / SEPA / USDT TRC-20) */}
              <div
                data-testid="localized-apm-rails"
                className="space-y-2 rounded-xl border border-border/80 bg-muted/20 p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-foreground">
                    Localized Regional Express Rails (Instant FX)
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    One-click local settlement routing
                  </span>
                </div>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {[
                    {
                      id: "pix",
                      label: "PIX Instant",
                      region: "Brazil · BRL",
                      est: `R$ ${(finalTotalUsd * 5.05).toFixed(0)}`,
                      targetKind: "ewallet" as const,
                    },
                    {
                      id: "upi",
                      label: "UPI Express",
                      region: "India · INR",
                      est: `₹${Math.round(finalTotalUsd * 83.4).toLocaleString()}`,
                      targetKind: "ewallet" as const,
                    },
                    {
                      id: "sepa",
                      label: "SEPA Instant",
                      region: "Eurozone · EUR",
                      est: `€${(finalTotalUsd * 0.92).toFixed(2)}`,
                      targetKind: "bank" as const,
                    },
                    {
                      id: "usdt",
                      label: "USDT TRC-20",
                      region: "Global · 0% FX",
                      est: `${finalTotalUsd.toFixed(2)} USDT`,
                      targetKind: "crypto" as const,
                    },
                  ].map((rail) => (
                    <button
                      key={rail.id}
                      type="button"
                      onClick={() => {
                        if (rail.id === "sepa") setCurrency("EUR");
                        if (rail.id === "usdt") setCryptoNetwork("USDT (TRC-20)");
                        const match =
                          methods.find((m) => m.category === rail.targetKind) ??
                          methods.find((m) =>
                            rail.targetKind === "crypto"
                              ? m.id === "crypto"
                              : rail.targetKind === "bank"
                                ? m.id === "bank_transfer"
                                : m.id === "card",
                          );
                        if (match) setSelectedMethodId(match.id);
                        toast({
                          title: `${rail.label} selected`,
                          description: `Estimated local settlement: ${rail.est} (${rail.region}).`,
                        });
                      }}
                      className="flex flex-col items-start rounded-lg border border-border/80 bg-background px-3 py-2 text-start transition-colors hover:border-primary/60 hover:bg-primary/[0.04]"
                    >
                      <span className="text-xs font-semibold text-foreground">{rail.label}</span>
                      <span className="text-[10px] text-muted-foreground">{rail.region}</span>
                      <span className="mt-1 font-mono text-[11px] font-semibold tabular-nums text-primary">
                        {rail.est}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {methods.length === 0 ? (
                <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">
                  No payment methods are currently enabled for {currency} at{" "}
                  {formatCurrencyDisplay(effectiveSubtotalUsd, currency)}. Try switching currency to USD or contact support.
                </div>
              ) : (
                <RadioGroup
                  value={chosenMethod?.id ?? ""}
                  onValueChange={(nextId) => {
                    setSelectedMethodId(nextId);
                    setCryptoConfirmed(false);
                    setCryptoLockSeconds(15 * 60);
                    setWireConfirmed(false);
                  }}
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

              {chosenMethod ? (
                <div className="space-y-3 rounded-xl border border-border/80 bg-muted/25 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-foreground">
                    <span>Payment Authorization Details · {chosenMethod.displayLabel}</span>
                    <span className="font-mono text-primary">
                      {formatCurrencyDisplay(finalTotalUsd, currency)} {currency}
                    </span>
                  </div>

                  {paymentKind === "card" ? (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1 sm:col-span-2">
                        <Label htmlFor="chk-card-holder" className="text-xs">
                          Cardholder Name
                        </Label>
                        <Input
                          id="chk-card-holder"
                          value={cardHolder}
                          onChange={(e) => setCardHolder(e.target.value)}
                          placeholder="Full name on card"
                        />
                      </div>
                      <div className="space-y-1 sm:col-span-2">
                        <Label htmlFor="chk-card-num" className="text-xs">
                          Card Number (3DS Enabled · Sandbox)
                        </Label>
                        <Input
                          id="chk-card-num"
                          value={cardNumber}
                          onChange={(e) => setCardNumber(e.target.value)}
                          placeholder="4242 4242 4242 4242"
                          className="font-mono"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="chk-card-exp" className="text-xs">
                          Expiry (MM/YY)
                        </Label>
                        <Input
                          id="chk-card-exp"
                          value={cardExpiry}
                          onChange={(e) => setCardExpiry(e.target.value)}
                          placeholder="09/29"
                          className="font-mono"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="chk-card-cvc" className="text-xs">
                          CVC
                        </Label>
                        <Input
                          id="chk-card-cvc"
                          value={cardCvc}
                          onChange={(e) => setCardCvc(e.target.value)}
                          placeholder="842"
                          className="font-mono"
                        />
                      </div>
                    </div>
                  ) : paymentKind === "crypto" ? (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs">
                        <div className="flex items-center gap-1.5 text-amber-900 dark:text-amber-200">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            <strong>Chain-Mismatch Warning:</strong> Send strictly{" "}
                            <span className="font-mono font-semibold">{cryptoNetwork}</span>. Wrong-chain deposits are permanently lost.
                          </span>
                        </div>
                        <Badge
                          variant="outline"
                          className="gap-1 border-amber-500/50 bg-background font-mono text-[11px]"
                        >
                          <Timer className="h-3 w-3 text-amber-600" />
                          Quote Lock {String(quoteMins).padStart(2, "0")}:
                          {String(quoteSecs).padStart(2, "0")}
                        </Badge>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label className="text-xs">Stablecoin &amp; Network</Label>
                          <Select
                            value={cryptoNetwork}
                            onValueChange={(v) => {
                              setCryptoNetwork(v as typeof cryptoNetwork);
                              setCryptoConfirmed(false);
                              setCryptoLockSeconds(15 * 60);
                            }}
                          >
                            <SelectTrigger className="w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="USDT (TRC-20)">USDT (TRC-20 · Tron)</SelectItem>
                              <SelectItem value="USDC (TRC-20)">USDC (TRC-20 · Tron)</SelectItem>
                              <SelectItem value="USDC (ERC-20)">USDC (ERC-20 · Ethereum)</SelectItem>
                              <SelectItem value="USDT (SOL)">USDT (Solana SPL)</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-xs">Exact USD Stablecoin Due</Label>
                          <div className="flex h-9 items-center justify-between rounded-md border border-border bg-background px-3 font-mono text-xs font-semibold">
                            <span>
                              {finalTotalUsd.toFixed(2)} {cryptoNetwork.split(" ")[0]}
                            </span>
                            <span className="text-[10px] font-normal text-muted-foreground">
                              1:1 USD Peg
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-col items-center gap-4 rounded-lg border border-border/70 bg-background p-3.5 sm:flex-row">
                        <div className="shrink-0 overflow-hidden rounded-lg border border-border bg-white p-1.5">
                          <QrCodeSvg
                            value={`pay:${cryptoNetwork}:${activeCryptoAddress}?amount=${finalTotalUsd.toFixed(2)}`}
                            size={104}
                            label={`${cryptoNetwork} deposit QR code`}
                          />
                        </div>
                        <div className="min-w-0 flex-1 space-y-2 text-xs">
                          <div className="font-medium text-foreground">
                            Deposit Address ({cryptoNetwork})
                          </div>
                          <div className="flex items-center gap-1.5">
                            <code className="flex-1 truncate rounded bg-muted px-2 py-1.5 font-mono text-[11px]">
                              {activeCryptoAddress}
                            </code>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => copyInline("Deposit Address", activeCryptoAddress)}
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            {cryptoConfirmed ? (
                              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                                <CheckCircle2 className="h-4 w-4" />
                                On-chain settlement verified (12/12 confirmations)
                              </span>
                            ) : (
                              <span className="text-muted-foreground">
                                Awaiting on-chain transfer detection…
                              </span>
                            )}
                            <div className="inline-flex items-center gap-1.5 rounded-md border border-dashed border-border bg-muted/30 px-2 py-1">
                              <span className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
                                Sandbox / Testnet
                              </span>
                              <Button
                                type="button"
                                size="sm"
                                className="h-6 px-2 text-[11px]"
                                variant={cryptoConfirmed ? "secondary" : "default"}
                                onClick={() => {
                                  setCryptoConfirmed(true);
                                  toast({
                                    title: "Testnet on-chain payment confirmed",
                                    description: `${finalTotalUsd.toFixed(2)} ${cryptoNetwork} verified.`,
                                  });
                                }}
                              >
                                {cryptoConfirmed ? "Confirmed" : "Confirm Testnet Payment"}
                              </Button>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : paymentKind === "wire" ? (
                    <div className="space-y-3 text-xs">
                      <div className="grid gap-2 rounded-lg border border-border/70 bg-background p-3 sm:grid-cols-2">
                        <div>
                          <div className="text-muted-foreground">Beneficiary</div>
                          <div className="font-semibold text-foreground">
                            {store.profile.tenantName} Treasury Ltd.
                          </div>
                        </div>
                        <div>
                          <div className="text-muted-foreground">IBAN / Routing</div>
                          <div className="font-mono font-semibold text-foreground">
                            GB29 APEX 6016 1331 9268 19
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 border-t pt-2 sm:col-span-2">
                          <div>
                            <div className="text-muted-foreground">Mandatory Wire Reference Code</div>
                            <div className="font-mono text-sm font-semibold text-primary">
                              {wireReference}
                            </div>
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => copyInline("Wire Reference", wireReference)}
                          >
                            <Copy className="mr-1.5 h-3.5 w-3.5" />
                            Copy Ref
                          </Button>
                        </div>
                      </div>
                      <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-background p-2.5">
                        <Checkbox
                          checked={wireConfirmed}
                          onCheckedChange={(v) => setWireConfirmed(Boolean(v))}
                        />
                        <span className="text-foreground">
                          <Landmark className="mr-1 inline h-3.5 w-3.5 text-primary" />
                          I have initiated the wire transfer with reference{" "}
                          <strong className="font-mono">{wireReference}</strong>.
                        </span>
                      </label>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <Label htmlFor="chk-ewallet" className="text-xs">
                        E-Wallet Account Email
                      </Label>
                      <Input
                        id="chk-ewallet"
                        type="email"
                        value={ewalletEmail}
                        onChange={(e) => setEwalletEmail(e.target.value)}
                        placeholder="trader@example.com"
                      />
                    </div>
                  )}
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <PenLine className="h-4 w-4 text-primary" />
                3. Trading Rules &amp; Terms E-Signature
              </CardTitle>
              <CardDescription>
                Required digital acknowledgement of drawdown rules, prohibited strategies, and evaluation terms.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-muted/25 p-3 text-xs">
                <Checkbox
                  checked={termsAccepted}
                  onCheckedChange={(v) => setTermsAccepted(Boolean(v))}
                  className="mt-0.5"
                />
                <span className="leading-relaxed text-muted-foreground">
                  I have read and agree to the{" "}
                  <Link href="/rules" className="font-medium text-primary underline">
                    Trading Rules &amp; Drawdown Policy
                  </Link>{" "}
                  and{" "}
                  <Link href="/terms" className="font-medium text-primary underline">
                    Terms of Service
                  </Link>
                  , including daily loss limits ({plan.maxDailyLossPct}%), max drawdown (
                  {plan.maxDrawdownPct}%), refundable base evaluation terms, and non-refundable checkout add-ons upon first trade execution.
                </span>
              </label>
              <div className="space-y-1.5">
                <Label htmlFor="chk-esign" className="text-xs">
                  Type Full Legal Name to E-Sign
                </Label>
                <Input
                  id="chk-esign"
                  value={eSignName}
                  onChange={(e) => setESignName(e.target.value)}
                  placeholder="Enter your full name"
                  className="font-serif italic"
                />
                <p className="text-[11px] text-muted-foreground">
                  {eSignValid
                    ? `Digitally signed as "${eSignName.trim()}" — timestamp locked on submission.`
                    : "Check the rules acknowledgement and type your full name (min. 3 characters) to unlock payment."}
                </p>
              </div>
            </CardContent>
          </Card>
        </div>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-base">Order Summary</CardTitle>
            <CardDescription>
              {plan.name} · {platform}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="chk-coupon">Promo Code</Label>
              <div className="flex gap-2">
                <Input
                  id="chk-coupon"
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value)}
                  placeholder="Enter promo code"
                  className="font-mono uppercase"
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="shrink-0"
                  onClick={() => handleApplyPromo()}
                >
                  <Tag className="mr-1 h-3.5 w-3.5" />
                  Apply
                </Button>
              </div>
              {promoFeedback ? (
                <div
                  className={`rounded-md border px-2.5 py-2 text-[11px] ${
                    promoFeedback.type === "success"
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                      : "border-destructive/40 bg-destructive/10 text-destructive"
                  }`}
                >
                  <div>{promoFeedback.message}</div>
                  {promoFeedback.type === "error" && promoFeedback.code ? (
                    <Link
                      href={`/promo-error?code=${encodeURIComponent(promoFeedback.code)}&reason=${encodeURIComponent(promoFeedback.reason ?? "invalid")}&plan=${encodeURIComponent(plan.id)}${affiliateCode ? `&ref=${encodeURIComponent(affiliateCode)}` : ""}`}
                      className="mt-1 inline-flex items-center font-semibold underline"
                    >
                      View eligibility details &amp; valid codes
                      <ArrowRight className="ml-1 h-3 w-3" />
                    </Link>
                  ) : null}
                </div>
              ) : null}
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {["APEX10", "VIP15", "RESET20"].map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => {
                      setCouponInput(code);
                      handleApplyPromo(code);
                    }}
                    className={`rounded-md border px-2 py-0.5 font-mono text-[11px] transition-colors ${
                      appliedCoupon.trim().toUpperCase() === code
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
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-foreground">
                    {isResetMode && resetAccount
                      ? "Discounted Reset Base Fee"
                      : "Base Program Fee"}
                  </div>
                  <div className="text-[11px]">
                    {isRefundableBase ? (
                      <span className="font-medium text-emerald-700 dark:text-emerald-400">
                        100% Refundable on 1st Payout
                      </span>
                    ) : (
                      <span className="text-muted-foreground">Non-refundable activation fee</span>
                    )}
                  </div>
                </div>
                <span className="font-mono tabular-nums">
                  {formatCurrencyDisplay(baseProgramPriceUsd, currency)}
                </span>
              </div>

              {itemizedAddons.length > 0 ? (
                <div className="space-y-1 border-t border-dashed pt-2 text-xs">
                  <div className="text-[11px] font-semibold text-muted-foreground">
                    Selected Add-ons (Non-Refundable)
                  </div>
                  {itemizedAddons.map((ad) => (
                    <div
                      key={ad.label}
                      className="flex justify-between text-muted-foreground"
                    >
                      <span>{ad.label}</span>
                      <span className="font-mono tabular-nums">
                        {ad.usd > 0
                          ? `+${formatCurrencyDisplay(ad.usd, currency)}`
                          : "Included ($0)"}
                      </span>
                    </div>
                  ))}
                </div>
              ) : null}

              {effectiveDiscountUsd > 0 && effectiveCouponCode ? (
                <div className="flex justify-between text-xs text-emerald-700 dark:text-emerald-400">
                  <span>
                    Promo ({effectiveCouponCode} · {effectiveDiscountPct}%)
                  </span>
                  <span className="font-mono tabular-nums">
                    -{formatCurrencyDisplay(effectiveDiscountUsd, currency)}
                  </span>
                </div>
              ) : null}

              {surchargeUsd > 0 ? (
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>Processor Fee ({surchargePct}%)</span>
                  <span className="font-mono tabular-nums">
                    +{formatCurrencyDisplay(surchargeUsd, currency)}
                  </span>
                </div>
              ) : null}

              <div className="flex justify-between border-t pt-2.5 text-base font-semibold">
                <span>Total Due ({currency})</span>
                <span className="font-mono tabular-nums">
                  {formatCurrencyDisplay(finalTotalUsd, currency)}
                </span>
              </div>

              {currency !== "USD" ? (
                <p className="rounded-md bg-muted/50 px-2.5 py-1.5 text-[11px] text-muted-foreground">
                  Settled in USD (<span className="font-mono font-semibold text-foreground">${finalTotalUsd.toFixed(2)} USD</span>) at checkout — indicative {currency} rate ({FX_RATES[currency]?.rate}).
                </p>
              ) : null}
            </div>

            <Button
              type="submit"
              className="w-full"
              disabled={
                sanctionsCheck.blocked ||
                !chosenMethod ||
                kycCheckoutGate ||
                !eSignValid ||
                !paymentStepValid
              }
            >
              <ShieldCheck className="mr-1.5 h-4 w-4" />
              {isResetMode && resetAccount
                ? `Complete Account Reset (${formatCurrencyDisplay(finalTotalUsd, currency)})`
                : `Complete Purchase (${formatCurrencyDisplay(finalTotalUsd, currency)})`}
            </Button>
          </CardContent>
        </Card>
      </form>
    </div>
  );
}

const VALIDATION_STEPS = [
  {
    title: "3DS / On-Chain Authorization",
    detail: "Verifying issuer 3D-Secure challenge or stablecoin block confirmations.",
  },
  {
    title: "Sanctions & Risk Screening",
    detail: "Running OFAC/EU jurisdiction screening and duplicate-profile compliance checks.",
  },
  {
    title: "Broker Bridge Allocation",
    detail: "Provisioning trading server account, leverage tier, and drawdown monitor.",
  },
  {
    title: "Credentials Ready",
    detail: "Encrypting Master & Investor passwords and syncing account to workspace.",
  },
] as const;

export function CheckoutValidationPage() {
  const params = useSearchParams();
  const order = params.get("order");
  const [activeStep, setActiveStep] = useState(1);

  useEffect(() => {
    const t1 = window.setTimeout(() => setActiveStep(2), 900);
    const t2 = window.setTimeout(() => setActiveStep(3), 1800);
    const t3 = window.setTimeout(() => setActiveStep(4), 2600);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, []);

  const ready = activeStep >= 4;
  const completedHref = order
    ? `/purchase-completed?order=${encodeURIComponent(order)}`
    : "/purchase-completed";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Checkout Validation & Provisioning"
        description="Confirming payment settlement, compliance screening, and live broker bridge allocation."
      />
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="h-5 w-5 text-primary" />
            {ready
              ? "All Verification & Provisioning Checks Passed"
              : "Provisioning Your Trading Account…"}
          </CardTitle>
          <CardDescription>
            {order ? `Order Reference: ${order}` : "Real-time institutional bridge onboarding"}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {VALIDATION_STEPS.map((step, idx) => {
              const stepNum = idx + 1;
              const done = activeStep >= stepNum;
              const current = activeStep === stepNum - 1;
              return (
                <div
                  key={step.title}
                  className={`rounded-xl border p-4 text-xs transition-colors ${
                    done
                      ? "border-emerald-500/40 bg-emerald-500/[0.06]"
                      : current
                        ? "border-primary/50 bg-primary/5"
                        : "border-border bg-muted/20 opacity-70"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-muted-foreground">
                      STEP 0{stepNum}
                    </span>
                    {done ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    ) : (
                      <Clock className="h-4 w-4 text-amber-600" />
                    )}
                  </div>
                  <div className="mt-2 font-semibold text-foreground">{step.title}</div>
                  <p className="mt-1 text-muted-foreground">{step.detail}</p>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <span className="text-xs text-muted-foreground">
              {ready
                ? "Your trading credentials and commercial invoice are ready."
                : "Hold tight — finalizing broker bridge sync…"}
            </span>
            <Button asChild disabled={!ready}>
              <Link href={completedHref}>
                Continue to Credentials &amp; Receipt
                <ArrowRight className="ml-1.5 h-4 w-4" />
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

const FAILURE_REASONS: Record<
  string,
  { title: string; detail: string; tip: string }
> = {
  "3ds_failed": {
    title: "3D-Secure Authentication Incomplete",
    detail: "Your issuing bank did not confirm the 3DS / OTP challenge in time.",
    tip: "Retry with your mobile banking app open, or settle instantly with zero card friction via USDT/USDC.",
  },
  insufficient_funds: {
    title: "Insufficient Card Balance or Daily Limit",
    detail: "Your bank declined the transaction due to available funds or international spend cap.",
    tip: "Lower your selected tier, raise your card e-commerce limit, or use crypto stablecoins.",
  },
  bank_declined: {
    title: "Issuer Declined Cross-Border Transaction",
    detail: "Some retail debit cards block international proprietary trading merchants by default.",
    tip: "Pay with USDT (TRC-20) or USDC instead for instant 0% card-decline settlement.",
  },
  crypto_timeout: {
    title: "Crypto Quote Window Expired",
    detail: "The 15-minute on-chain quote lock expired before broadcast was detected.",
    tip: "Return to checkout to generate a fresh quote and deposit address.",
  },
  risk_flag: {
    title: "Automated Fraud Prevention Hold",
    detail: "Billing country or IP mismatch triggered a temporary processor decline.",
    tip: "Disable VPNs and match your billing address to your card statement, or contact Billing Support.",
  },
};

export function CheckoutFailurePage() {
  const params = useSearchParams();
  const reasonKey = params.get("reason") ?? "bank_declined";
  const reason = FAILURE_REASONS[reasonKey] ?? FAILURE_REASONS.bank_declined;
  const plan = params.get("plan");
  const promo = params.get("promo");
  const ref = params.get("ref");

  const buildRetryHref = (forceCrypto?: boolean) => {
    const qs = new URLSearchParams();
    if (plan) qs.set("plan", plan);
    if (promo) qs.set("promo", promo);
    if (ref) qs.set("ref", ref);
    if (forceCrypto) qs.set("method", "crypto");
    const s = qs.toString();
    return s ? `/checkout?${s}` : "/checkout";
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payment Authorization Declined"
        description="No funds were captured. Review the decline reason or switch to instant stablecoin settlement."
      />
      <Card className="border-destructive/35 bg-destructive/[0.03]">
        <CardHeader className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="destructive" className="font-mono text-[10px] uppercase">
              {reasonKey.replace(/_/g, " ")}
            </Badge>
            {plan ? (
              <Badge variant="outline" className="font-mono text-[10px]">
                Plan: {plan}
              </Badge>
            ) : null}
            {promo ? (
              <Badge variant="outline" className="font-mono text-[10px]">
                Promo: {promo}
              </Badge>
            ) : null}
          </div>
          <CardTitle className="flex items-center gap-2 text-base text-destructive">
            <AlertCircle className="h-5 w-5 shrink-0" />
            {reason.title}
          </CardTitle>
          <CardDescription className="text-foreground/80">
            {reason.detail}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-lg border border-border bg-background p-3.5 text-xs text-muted-foreground">
            <strong className="text-foreground">Recommended Recovery:</strong> {reason.tip}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild>
              <Link href={buildRetryHref(true)}>
                <Wallet className="mr-1.5 h-4 w-4" />
                Pay with Crypto (USDT/USDC) Instead
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href={buildRetryHref(false)}>Retry Checkout with Card</Link>
            </Button>
            <Button variant="ghost" asChild>
              <Link href="/support">Contact Billing Support</Link>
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
  const { toast } = useToast();
  const [showPasswords, setShowPasswords] = useState(false);

  const orderNumber = params.get("order");
  const purchase =
    store.purchases.find((p) => p.orderNumber === orderNumber) ?? store.purchases[0];
  const provisionedAccount = purchase?.provisionedAccountId
    ? store.accounts.find((a) => a.id === purchase.provisionedAccountId)
    : undefined;

  const masterPwd = provisionedAccount?.credentials?.masterPassword ?? "Apx#9042Trd!";
  const investorPwd = provisionedAccount?.credentials?.investorPassword ?? "Inv#9042View";
  const serverName =
    provisionedAccount?.server ??
    `Apex-${(purchase?.platform ?? "MetaTrader 5").replace(/\s+/g, "")}-01`;
  const loginId = provisionedAccount?.loginId ?? "59024811";
  const platformName = provisionedAccount?.platform ?? purchase?.platform ?? "MetaTrader 5";

  const copyField = (label: string, value: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(value).catch(() => {});
    }
    toast({ title: `${label} copied`, description: value });
  };

  const handleCopyAllCredentials = () => {
    if (!purchase) return;
    const bundle = [
      `${store.profile.tenantName} — Provisioned Trading Credentials`,
      `Order: ${purchase.orderNumber}`,
      `Account ID: ${purchase.provisionedAccountId ?? "ACC-NEW"}`,
      `Platform: ${platformName}`,
      `Broker Server: ${serverName}`,
      `Login ID: ${loginId}`,
      `Master Password (Trading): ${masterPwd}`,
      `Investor Password (Read-Only): ${investorPwd}`,
    ].join("\n");
    copyField("All Trading Credentials", bundle);
  };

  const isResetOrder =
    purchase?.orderNumber.startsWith("RST") ||
    purchase?.planName.toLowerCase().includes("reset");
  const isInstantOrder = purchase?.planName.toLowerCase().includes("instant");
  const refundableBase = !isResetOrder && !isInstantOrder;

  const platformDownloadLinks: Partial<
    Record<TradingPlatformType, Array<{ label: string; href: string }>>
  > = {
    "MetaTrader 4": [
      { label: "MT4 Desktop", href: "https://www.metatrader4.com/en/download" },
      { label: "Launch Web Terminal", href: "/web-terminal" },
    ],
    "MetaTrader 5": [
      { label: "MT5 Windows / macOS", href: "https://www.metatrader5.com/en/download" },
      { label: "MT5 iOS / Android", href: "https://www.metatrader5.com/en/mobile-trading" },
      { label: "Launch Web Terminal", href: "/web-terminal" },
    ],
    cTrader: [
      { label: "cTrader Desktop", href: "https://ctrader.com/download" },
      { label: "cTrader Web", href: "https://app.ctrader.com" },
      { label: "Launch Web Terminal", href: "/web-terminal" },
    ],
    TradeLocker: [
      { label: "TradeLocker Web App", href: "https://demo.tradelocker.com" },
      { label: "TradeLocker Mobile", href: "https://tradelocker.com/download" },
      { label: "Launch Web Terminal", href: "/web-terminal" },
    ],
    Rithmic: [
      { label: "R | Trader Pro", href: "https://www.rithmic.com/rtraderpro" },
      { label: "Futures Hub", href: "/futures-hub" },
    ],
    Tradovate: [
      { label: "Tradovate Web", href: "https://trader.tradovate.com" },
      { label: "Futures Hub", href: "/futures-hub" },
    ],
    CQG: [
      { label: "CQG Desktop", href: "https://m.cqg.com" },
      { label: "Futures Hub", href: "/futures-hub" },
    ],
    "DAS Trader": [
      { label: "DAS Trader Pro", href: "https://dastrader.com" },
      { label: "Launch Web Terminal", href: "/web-terminal" },
    ],
    "Sterling Trader": [
      { label: "Sterling Trader Pro", href: "https://www.sterlingtradingtech.com" },
      { label: "Launch Web Terminal", href: "/web-terminal" },
    ],
    DXtrade: [
      { label: "DXtrade Web", href: "https://dx.trade" },
      { label: "Launch Web Terminal", href: "/web-terminal" },
    ],
    "Bybit Institutional": [
      { label: "Bybit Unified Account", href: "https://www.bybit.com" },
      { label: "Launch Web Terminal", href: "/web-terminal" },
    ],
  };

  const downloads = platformDownloadLinks[platformName] ?? platformDownloadLinks["MetaTrader 5"] ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Challenge Provisioned Successfully"
        description="Your trading credentials, commercial invoice, and workspace sync are live."
        actions={
          purchase ? (
            <Button variant="outline" size="sm" asChild>
              <Link href={`/invoice-detail?order=${encodeURIComponent(purchase.orderNumber)}`}>
                <FileText className="mr-1.5 h-4 w-4" />
                Download Invoice
              </Link>
            </Button>
          ) : null
        }
      />

      {purchase ? (
        <div className="space-y-5">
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
            <CardContent className="flex flex-wrap gap-2.5">
              <Button asChild>
                <Link href={`/account-detail?id=${purchase.provisionedAccountId ?? ""}`}>
                  Inspect New Account ({purchase.provisionedAccountId})
                </Link>
              </Button>
              <Button variant="outline" asChild>
                <Link href="/web-terminal">Launch Web Terminal</Link>
              </Button>
              <Button variant="outline" asChild>
                <Link href={`/invoice-detail?order=${encodeURIComponent(purchase.orderNumber)}`}>
                  <Download className="mr-1.5 h-4 w-4" />
                  Download Invoice
                </Link>
              </Button>
              <Button variant="outline" asChild>
                <Link href="/trading-credentials">All Platform Credentials</Link>
              </Button>
              <Button variant="ghost" asChild>
                <Link href="/dashboard">Go to Dashboard</Link>
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <KeyRound className="h-4 w-4 text-primary" />
                  Instant Provisioned Trading Credentials
                </CardTitle>
                <CardDescription>
                  Ready to log in immediately on {platformName}.
                </CardDescription>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleCopyAllCredentials}
                >
                  <Copy className="mr-1.5 h-3.5 w-3.5" />
                  Copy All Credentials
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowPasswords((prev) => !prev)}
                >
                  {showPasswords ? (
                    <>
                      <EyeOff className="mr-1.5 h-3.5 w-3.5" />
                      Hide Passwords
                    </>
                  ) : (
                    <>
                      <Eye className="mr-1.5 h-3.5 w-3.5" />
                      Reveal Passwords
                    </>
                  )}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {[
                  { label: "Platform", value: platformName, secret: false },
                  { label: "Broker Server", value: serverName, secret: false },
                  { label: "Login ID", value: loginId, secret: false },
                  { label: "Master Password (Trading)", value: masterPwd, secret: true },
                  { label: "Investor Password (Read-Only)", value: investorPwd, secret: true },
                  {
                    label: "Account ID",
                    value: purchase.provisionedAccountId ?? "ACC-NEW",
                    secret: false,
                  },
                ].map((cred) => (
                  <div
                    key={cred.label}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border/80 bg-muted/25 px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] text-muted-foreground">{cred.label}</div>
                      <div className="truncate font-mono text-xs font-semibold text-foreground">
                        {cred.secret && !showPasswords ? "••••••••••••" : cred.value}
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 shrink-0"
                      aria-label={`Copy ${cred.label}`}
                      onClick={() => copyField(cred.label, cred.value)}
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t pt-3 text-xs">
                <span className="font-semibold text-foreground">Platform Downloads ({platformName}):</span>
                {downloads.map((dl) =>
                  dl.href.startsWith("/") ? (
                    <Button key={dl.label} variant="outline" size="sm" className="h-7 text-xs" asChild>
                      <Link href={dl.href}>
                        <Terminal className="mr-1 h-3 w-3" />
                        {dl.label}
                      </Link>
                    </Button>
                  ) : (
                    <Button key={dl.label} variant="outline" size="sm" className="h-7 text-xs" asChild>
                      <a href={dl.href} target="_blank" rel="noreferrer">
                        <ExternalLink className="mr-1 h-3 w-3" />
                        {dl.label}
                      </a>
                    </Button>
                  ),
                )}
              </div>
            </CardContent>
          </Card>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Receipt className="h-4 w-4 text-primary" />
                  Itemized Receipt &amp; Fee Refund Eligibility
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Program &amp; Add-ons</span>
                  <span className="font-medium text-foreground text-right">{purchase.planName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Capital Allocation</span>
                  <span className="font-mono font-semibold">
                    {formatUsd(purchase.accountSizeUsd)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Payment Rail</span>
                  <span className="font-medium">{purchase.paymentMethodLabel}</span>
                </div>
                {purchase.discountCode ? (
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                    <span>Promo Code Applied</span>
                    <span className="font-mono font-semibold">{purchase.discountCode}</span>
                  </div>
                ) : null}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Base Fee Refund Status</span>
                  {refundableBase ? (
                    <Badge
                      variant="outline"
                      className="border-emerald-500/40 bg-emerald-500/10 text-[10px] text-emerald-700 dark:text-emerald-400"
                    >
                      Eligible on 1st Funded Payout
                    </Badge>
                  ) : (
                    <Badge variant="secondary" className="text-[10px]">
                      Non-Refundable ({isResetOrder ? "Reset" : "Instant"})
                    </Badge>
                  )}
                </div>
                <div className="flex justify-between border-t pt-2.5 text-sm font-semibold">
                  <span>Total Settled</span>
                  <span className="font-mono tabular-nums">
                    ${purchase.amountPaidUsd.toFixed(2)} USD
                  </span>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-base">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  First-Trade Onboarding Checklist
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5 text-xs">
                {[
                  {
                    title: "1. Connect to Broker Server",
                    detail: `Log into ${serverName} using Login #${loginId} and verify live quotes.`,
                    href: "/web-terminal",
                    cta: "Open Terminal",
                  },
                  {
                    title: "2. Review Daily Loss & News Guardrails",
                    detail: `Daily loss resets at 22:00 UTC. Check economic calendar before placing entries.`,
                    href: "/objectives",
                    cta: "View Rules",
                  },
                  {
                    title: "3. Verify KYC Early for Fast 1st Payout",
                    detail:
                      store.kyc.status === "verified"
                        ? "KYC already verified — instant payout lane ready."
                        : "Upload Government ID + POA now to avoid payout delays.",
                    href: "/verification",
                    cta: store.kyc.status === "verified" ? "Verified" : "Verify KYC",
                  },
                ].map((step) => (
                  <div
                    key={step.title}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border/80 bg-muted/20 p-2.5"
                  >
                    <div>
                      <div className="font-semibold text-foreground">{step.title}</div>
                      <div className="text-[11px] text-muted-foreground">{step.detail}</div>
                    </div>
                    <Button variant="outline" size="sm" className="h-7 shrink-0 text-[11px]" asChild>
                      <Link href={step.href}>{step.cta}</Link>
                    </Button>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function PurchaseHistoryPage() {
  const store = useTraderStore();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "completed" | "refunded" | "failed">(
    "ALL",
  );

  const filteredPurchases = store.purchases.filter((p) => {
    if (statusFilter !== "ALL" && p.status !== statusFilter) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return `${p.orderNumber} ${p.planName} ${p.platform} ${p.paymentMethodLabel} ${p.provisionedAccountId ?? ""} ${p.discountCode ?? ""}`
      .toLowerCase()
      .includes(q);
  });

  const totalSpent = store.purchases
    .filter((p) => p.status === "completed")
    .reduce((s, p) => s + p.amountPaidUsd, 0);
  const provisionedCount = store.purchases.filter((p) => Boolean(p.provisionedAccountId)).length;

  const resolveOrderMeta = (p: (typeof store.purchases)[number]) => {
    const isReset =
      p.orderNumber.startsWith("RST") || p.planName.toLowerCase().includes("reset");
    const isInstant = p.planName.toLowerCase().includes("instant");
    const linkedAcc = p.provisionedAccountId
      ? store.accounts.find((a) => a.id === p.provisionedAccountId)
      : undefined;
    const feeRefundStatus: "Refunded" | "Eligible on 1st Payout" | "Non-Refundable" =
      p.status === "refunded" || (linkedAcc && linkedAcc.phase === "funded" && linkedAcc.completedPayouts > 0 && !isReset && !isInstant)
        ? "Refunded"
        : p.status === "completed" && !isReset && !isInstant
          ? "Eligible on 1st Payout"
          : "Non-Refundable";

    return {
      orderType: isReset ? "Reset" : isInstant ? "Instant" : "New Eval",
      feeRefundStatus,
    };
  };

  const exportCsv = () => {
    const header =
      "OrderNumber,Type,Status,Program,Platform,DiscountCode,PaymentMethod,AccountId,FeeRefundStatus,AmountPaidUSD,PurchasedAt\n";
    const rows = filteredPurchases
      .map((p) => {
        const meta = resolveOrderMeta(p);
        return [
          p.orderNumber,
          meta.orderType,
          p.status,
          `"${p.planName}"`,
          p.platform,
          p.discountCode ?? "",
          `"${p.paymentMethodLabel}"`,
          p.provisionedAccountId ?? "",
          `"${meta.feeRefundStatus}"`,
          p.amountPaidUsd.toFixed(2),
          p.purchasedAt,
        ].join(",");
      })
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${store.profile.tenantId}-purchase-history.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const statusTabs = [
    { id: "ALL" as const, label: `All (${store.purchases.length})` },
    {
      id: "completed" as const,
      label: `Completed (${store.purchases.filter((p) => p.status === "completed").length})`,
    },
    {
      id: "refunded" as const,
      label: `Refunded (${store.purchases.filter((p) => p.status === "refunded").length})`,
    },
    {
      id: "failed" as const,
      label: `Failed (${store.purchases.filter((p) => p.status === "failed").length})`,
    },
  ];

  const renderStatusBadge = (status: (typeof store.purchases)[number]["status"]) => {
    if (status === "completed") {
      return (
        <Badge
          variant="outline"
          className="border-emerald-500/40 bg-emerald-500/10 text-[10px] capitalize text-emerald-700 dark:text-emerald-400"
        >
          completed
        </Badge>
      );
    }
    if (status === "refunded") {
      return (
        <Badge
          variant="outline"
          className="border-amber-500/40 bg-amber-500/10 text-[10px] capitalize text-amber-800 dark:text-amber-300"
        >
          refunded
        </Badge>
      );
    }
    return (
      <Badge variant="destructive" className="text-[10px] capitalize">
        failed
      </Badge>
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Purchase History & Invoices"
        description="Complete billing ledger for challenge enrollments, resets, promo codes, and evaluation fee refund eligibility."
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
          label="Total Settled Billing"
          value={formatUsd(totalSpent)}
          hint={(() => {
            const count = store.purchases.filter((p) => p.status === "completed").length;
            return `${count} completed ${count === 1 ? "order" : "orders"}`;
          })()}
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
        <CardHeader className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div>
            <CardTitle className="text-base">
              Billing Ledger ({filteredPurchases.length})
            </CardTitle>
            <CardDescription>
              Open any order to view or print an official Commercial VAT Invoice.
            </CardDescription>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/40 p-1">
              {statusTabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setStatusFilter(t.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                    statusFilter === t.id
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                aria-label="Search purchases"
                placeholder="Order, plan, promo, account..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="h-9 pl-8 text-xs"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-0">
          {filteredPurchases.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
              <p className="text-sm text-muted-foreground">
                No orders match &ldquo;{query.trim() || statusFilter}&rdquo;.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setQuery("");
                  setStatusFilter("ALL");
                }}
              >
                <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                Reset Filters
              </Button>
            </div>
          ) : (
            <>
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Order # &amp; Date</TableHead>
                      <TableHead>Type &amp; Status</TableHead>
                      <TableHead>Program &amp; Promo</TableHead>
                      <TableHead>Payment Rail</TableHead>
                      <TableHead>Account</TableHead>
                      <TableHead>Fee Refund</TableHead>
                      <TableHead className="text-right">Paid</TableHead>
                      <TableHead className="text-right">Invoice</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredPurchases.map((p) => {
                      const meta = resolveOrderMeta(p);
                      return (
                        <TableRow key={p.id}>
                          <TableCell>
                            <div className="font-mono text-xs font-semibold">
                              {p.orderNumber}
                            </div>
                            <div className="font-mono text-[11px] text-muted-foreground">
                              {p.purchasedAt.slice(0, 10)}
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-wrap items-center gap-1">
                              <Badge variant="secondary" className="text-[10px]">
                                {meta.orderType}
                              </Badge>
                              {renderStatusBadge(p.status)}
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="text-sm font-medium">{p.planName}</div>
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                              <span>{p.platform}</span>
                              {p.discountCode ? (
                                <Badge
                                  variant="outline"
                                  className="px-1.5 py-0 font-mono text-[10px] text-emerald-700 dark:text-emerald-400"
                                >
                                  {p.discountCode}
                                </Badge>
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {p.paymentMethodLabel}
                          </TableCell>
                          <TableCell className="font-mono text-xs">
                            {p.provisionedAccountId ?? "—"}
                          </TableCell>
                          <TableCell>
                            <span
                              className={`text-xs font-medium ${
                                meta.feeRefundStatus === "Refunded"
                                  ? "text-emerald-700 dark:text-emerald-400"
                                  : meta.feeRefundStatus === "Eligible on 1st Payout"
                                    ? "text-primary"
                                    : "text-muted-foreground"
                              }`}
                            >
                              {meta.feeRefundStatus}
                            </span>
                          </TableCell>
                          <TableCell className="text-right font-mono font-semibold tabular-nums">
                            ${p.amountPaidUsd.toFixed(2)}
                          </TableCell>
                          <TableCell className="text-right">
                            <Button variant="ghost" size="sm" asChild>
                              <Link href={`/invoice-detail?order=${p.orderNumber}`}>View</Link>
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile Stacked Cards */}
              <div className="space-y-3 md:hidden">
                {filteredPurchases.map((p) => {
                  const meta = resolveOrderMeta(p);
                  return (
                    <div
                      key={p.id}
                      className="space-y-2.5 rounded-xl border border-border/80 bg-muted/20 p-3.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-mono font-semibold text-foreground">
                            {p.orderNumber}
                          </div>
                          <div className="font-mono text-[11px] text-muted-foreground">
                            {p.purchasedAt.slice(0, 10)} · {p.platform}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-mono text-sm font-bold tabular-nums">
                            ${p.amountPaidUsd.toFixed(2)}
                          </div>
                          <div className="mt-0.5 flex justify-end gap-1">
                            <Badge variant="secondary" className="text-[10px]">
                              {meta.orderType}
                            </Badge>
                            {renderStatusBadge(p.status)}
                          </div>
                        </div>
                      </div>
                      <div className="font-medium text-foreground">{p.planName}</div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                        <span>{p.paymentMethodLabel}</span>
                        {p.discountCode ? (
                          <Badge variant="outline" className="font-mono text-[10px]">
                            Promo: {p.discountCode}
                          </Badge>
                        ) : null}
                      </div>
                      <div className="flex items-center justify-between border-t border-border/60 pt-2">
                        <span className="text-[11px] font-medium text-primary">
                          Fee: {meta.feeRefundStatus}
                        </span>
                        <Button variant="outline" size="sm" className="h-7 text-xs" asChild>
                          <Link href={`/invoice-detail?order=${p.orderNumber}`}>
                            View Invoice
                          </Link>
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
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
  const [statusFilter, setStatusFilter] = useState<"ALL" | "active" | "passed" | "breached">(
    "ALL",
  );
  const [rolloverCountdown, setRolloverCountdown] = useState(() =>
    getNextUtcRolloverCountdown(),
  );

  useEffect(() => {
    const id = window.setInterval(() => {
      setRolloverCountdown(getNextUtcRolloverCountdown());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const allEvals = store.accounts.filter((a) => a.phase !== "funded");
  const filteredEvals = allEvals.filter((a) => {
    if (statusFilter === "ALL") return true;
    return a.status === statusFilter;
  });

  const handlePromote = (accountId: string) => {
    const res = promoteEvaluationAccount(accountId);
    if (!res.ok) {
      toast({
        title: "Not yet eligible for promotion",
        description: res.message,
        variant: "destructive",
      });
      return;
    }
    toast({
      title:
        res.nextPhase === "funded"
          ? `${accountId} Promoted to Funded Live!`
          : `${accountId} Advanced to Phase 2!`,
      description: `Certificate ${res.certificateId} issued to your Documents Vault.`,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Evaluations & Challenges"
        description="Track Phase 1 → Phase 2 → Funded progression, daily drawdown resets, and instant reset/promotion actions."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="gap-1.5 py-1 font-mono text-xs">
              <Timer className="h-3.5 w-3.5 text-primary" />
              22:00 UTC Rollover in {rolloverCountdown}
            </Badge>
            <Button asChild>
              <Link href="/marketplace">New Challenge</Link>
            </Button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/40 p-1">
          {[
            { id: "ALL" as const, label: `All (${allEvals.length})` },
            {
              id: "active" as const,
              label: `Active (${allEvals.filter((a) => a.status === "active").length})`,
            },
            {
              id: "passed" as const,
              label: `Passed (${allEvals.filter((a) => a.status === "passed").length})`,
            },
            {
              id: "breached" as const,
              label: `Breached (${allEvals.filter((a) => a.status === "breached").length})`,
            },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setStatusFilter(t.id)}
              className={`rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                statusFilter === t.id
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {filteredEvals.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center gap-3 py-10 text-center">
            <p className="text-sm font-medium text-foreground">
              {allEvals.length === 0
                ? "All current accounts are funded."
                : `No ${statusFilter} evaluation accounts found.`}
            </p>
            <div className="flex gap-2">
              {statusFilter !== "ALL" ? (
                <Button variant="outline" size="sm" onClick={() => setStatusFilter("ALL")}>
                  Show All Evaluations
                </Button>
              ) : null}
              <Button asChild size="sm">
                <Link href="/marketplace">Browse New Challenge Tiers</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filteredEvals.map((acc) => {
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
            const openCount = store.positions.filter((p) => p.accountId === acc.id).length;
            const promoCheck = evaluatePhasePromotion({
              phase: acc.phase,
              status: acc.status,
              startingBalance: acc.startingBalance,
              balance: acc.balance,
              equity: acc.equity,
              profitTargetPct: acc.profitTargetPct,
              tradingDaysCompleted: acc.tradingDaysCompleted,
              minTradingDays: acc.minTradingDays,
              openPositionsCount: openCount,
            });

            const targetDollars = Number(
              ((acc.startingBalance * acc.profitTargetPct) / 100).toFixed(2),
            );
            const currentProfitUsd = Number(
              (Math.min(acc.balance, acc.equity) - acc.startingBalance).toFixed(2),
            );
            const isBreached = acc.status === "breached" || acc.phase === "breached";
            const stageStep =
              acc.phase === "phase_1" ? 1 : acc.phase === "phase_2" ? 2 : 0;

            return (
              <Card
                key={acc.id}
                className={
                  isBreached
                    ? "border-destructive/50 bg-destructive/[0.04]"
                    : promoCheck.eligible
                      ? "border-emerald-500/50 bg-emerald-500/[0.04]"
                      : undefined
                }
              >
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
                  {/* Phase 1 -> Phase 2 -> Funded Stepper */}
                  <div className="flex items-center gap-1.5 text-[11px]">
                    {[
                      { num: 1, label: "Phase 1" },
                      { num: 2, label: "Phase 2" },
                      { num: 3, label: "Funded Live" },
                    ].map((st, idx) => {
                      const done = !isBreached && stageStep > st.num;
                      const active = !isBreached && stageStep === st.num;
                      return (
                        <div key={st.label} className="flex flex-1 items-center gap-1.5">
                          <div
                            className={`flex flex-1 items-center justify-center gap-1 rounded-md border px-2 py-1 font-medium ${
                              done
                                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                                : active
                                  ? "border-primary/50 bg-primary/10 text-primary font-semibold"
                                  : isBreached && idx === 0
                                    ? "border-destructive/40 bg-destructive/10 text-destructive"
                                    : "border-border bg-muted/30 text-muted-foreground"
                            }`}
                          >
                            {done ? <CheckCircle2 className="h-3 w-3" /> : null}
                            <span>{st.label}</span>
                          </div>
                          {idx < 2 ? (
                            <ArrowRight className="h-3 w-3 shrink-0 text-muted-foreground/50" />
                          ) : null}
                        </div>
                      );
                    })}
                  </div>

                  {isBreached && acc.breachReason ? (
                    <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive">
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                      <div>
                        <div className="font-semibold">Account Breached</div>
                        <p className="text-[11px]">{acc.breachReason}</p>
                      </div>
                    </div>
                  ) : null}

                  <div className="grid grid-cols-3 gap-3 rounded-lg bg-muted/40 p-3 text-xs">
                    <div>
                      <div className="text-muted-foreground">Live Equity</div>
                      <div className="font-mono font-semibold tabular-nums">
                        {formatUsd(acc.equity)}
                      </div>
                    </div>
                    <div>
                      <div className="text-muted-foreground">Trading Days</div>
                      <div className="font-mono font-semibold tabular-nums">
                        {acc.tradingDaysCompleted} / {acc.minTradingDays}
                      </div>
                    </div>
                    <div>
                      <div className="text-muted-foreground">Daily Buffer</div>
                      <div className="font-mono font-semibold tabular-nums">
                        {formatUsd(dd.dailyBufferUsd)}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs text-muted-foreground">
                        <span>Profit Target Progress</span>
                        <span className="font-mono font-semibold tabular-nums text-foreground">
                          {formatUsd(Math.max(0, currentProfitUsd))} / {formatUsd(targetDollars)}{" "}
                          ({Math.max(0, Math.round(dd.profitProgressPct))}%)
                        </span>
                      </div>
                      <Progress
                        value={Math.max(0, Math.min(100, dd.profitProgressPct))}
                        className="h-1.5"
                      />
                      {!isBreached && promoCheck.profitRemainingUsd > 0 ? (
                        <div className="text-[11px] text-muted-foreground">
                          Remaining to pass:{" "}
                          <span className="font-mono font-medium text-foreground">
                            {formatUsd(promoCheck.profitRemainingUsd)}
                          </span>
                        </div>
                      ) : null}
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-xs text-muted-foreground">
                        <span>Daily Loss Used (Resets 22:00 UTC)</span>
                        <span className="font-mono tabular-nums">{dd.dailyUsedPct}%</span>
                      </div>
                      <Progress value={dd.dailyUsedPct} className="h-1.5" />
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-xs text-muted-foreground">
                        <span>
                          Max Drawdown Used ({acc.trailingDrawdown ? "Trailing" : "Static"})
                        </span>
                        <span className="font-mono tabular-nums">{dd.maxUsedPct}%</span>
                      </div>
                      <Progress value={dd.maxUsedPct} className="h-1.5" />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    {isBreached ? (
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" variant="destructive" asChild>
                          <Link
                            href={`/checkout?mode=reset&accountId=${encodeURIComponent(acc.id)}&promo=RESET20`}
                          >
                            <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                            Reset Account (20% Off)
                          </Link>
                        </Button>
                        <Button variant="outline" size="sm" asChild>
                          <Link href="/account-breach">Breach Forensics</Link>
                        </Button>
                      </div>
                    ) : promoCheck.eligible ? (
                      <Button size="sm" onClick={() => handlePromote(acc.id)}>
                        <Award className="mr-1.5 h-3.5 w-3.5" />
                        Promote Account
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
                      <Button size="sm" variant="secondary" asChild>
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
