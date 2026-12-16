"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Award,
  CheckCircle2,
  Clock,
  Copy,
  Filter,
  Gift,
  Layers,
  Link2,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Tag,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import {
  PARTNER_TIERS,
  deriveInitials,
  estimateRecurringCommission,
  filterReferralLedger,
  resolvePartnerTier,
  type ReferralLedgerFilter,
  type ReferralLedgerRecord,
} from "@pfaas/platform-core";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
  claimReferralCommission,
  createAffiliateCoupon,
  toggleAffiliateCoupon,
  useTraderStore,
} from "@/lib/trader-store";
import { KpiMetricCard, PageHeader, formatUsd } from "@/components/trader/shared";

const ATTRIBUTED_LEDGER: ReferralLedgerRecord[] = [
  {
    id: "REF-8412",
    traderMask: "L. Mercer",
    country: "UK",
    planName: "$200K Prime Institutional",
    accountPhase: "Funded Live",
    orderUsd: 1049,
    commissionUsd: 157.35,
    payoutStatus: "Claimable",
    enrolledAt: "2026-12-03",
  },
  {
    id: "REF-8394",
    traderMask: "A. Lindqvist",
    country: "SE",
    planName: "$100K Pro Standard",
    accountPhase: "Funded Live",
    orderUsd: 549,
    commissionUsd: 82.35,
    payoutStatus: "Claimable",
    enrolledAt: "2026-12-01",
  },
  {
    id: "REF-8379",
    traderMask: "M. Al-Mansoor",
    country: "AE",
    planName: "$100K Pro Standard",
    accountPhase: "Evaluation",
    orderUsd: 549,
    commissionUsd: 82.35,
    payoutStatus: "Claimable",
    enrolledAt: "2026-11-29",
  },
  {
    id: "REF-8350",
    traderMask: "K. Tanaka",
    country: "JP",
    planName: "$25K Rapid Starter",
    accountPhase: "Evaluation",
    orderUsd: 185,
    commissionUsd: 17.95,
    payoutStatus: "Claimable",
    enrolledAt: "2026-11-26",
  },
  {
    id: "REF-8311",
    traderMask: "S. Weber",
    country: "DE",
    planName: "$200K Prime Institutional",
    accountPhase: "Funded Live",
    orderUsd: 1049,
    commissionUsd: 157.35,
    payoutStatus: "Settled",
    enrolledAt: "2026-11-18",
  },
  {
    id: "REF-8284",
    traderMask: "D. Kowalski",
    country: "US",
    planName: "$100K Pro Standard",
    accountPhase: "Funded Live",
    orderUsd: 549,
    commissionUsd: 82.35,
    payoutStatus: "Settled",
    enrolledAt: "2026-11-11",
  },
  {
    id: "REF-8249",
    traderMask: "R. Patel",
    country: "CA",
    planName: "$50K Core Evaluation",
    accountPhase: "Evaluation",
    orderUsd: 349,
    commissionUsd: 52.35,
    payoutStatus: "Settled",
    enrolledAt: "2026-11-04",
  },
];

const LEDGER_TABS: { id: ReferralLedgerFilter; label: string }[] = [
  { id: "ALL", label: "All Referrals" },
  { id: "Funded Live", label: "Funded Live" },
  { id: "Evaluation", label: "Evaluation" },
  { id: "Claimable", label: "Claimable" },
];

const ENROLLMENT_PRESETS = [5, 15, 30, 60];
const AVG_PLAN_FEES = [
  { label: "$349 · 50K", fee: 349 },
  { label: "$549 · 100K", fee: 549 },
  { label: "$1,049 · 200K", fee: 1049 },
];

export function ReferralDashboardPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const stats = store.referralStats;

  const [ledgerFilter, setLedgerFilter] = useState<ReferralLedgerFilter>("ALL");
  const [query, setQuery] = useState("");
  const [simMonthlyCount, setSimMonthlyCount] = useState<number>(15);
  const [simPlanFee, setSimPlanFee] = useState<number>(549);
  const [newCouponCode, setNewCouponCode] = useState("");
  const [newCouponDiscount, setNewCouponDiscount] = useState("10");
  const [utmSource, setUtmSource] = useState("youtube");
  const [utmCampaign, setUtmCampaign] = useState("q4_funded_review");

  const funnel = store.affiliateFunnel;
  const signupRatePct =
    funnel.clicks > 0 ? ((funnel.signups / funnel.clicks) * 100).toFixed(1) : "0.0";
  const purchaseRatePct =
    funnel.signups > 0 ? ((funnel.purchases / funnel.signups) * 100).toFixed(1) : "0.0";
  const overallConvPct =
    funnel.clicks > 0 ? ((funnel.purchases / funnel.clicks) * 100).toFixed(2) : "0.00";

  const handleCreateCoupon = (e: React.FormEvent) => {
    e.preventDefault();
    const res = createAffiliateCoupon(newCouponCode, Number(newCouponDiscount));
    if (!res.ok) {
      toast({ title: "Could not create coupon", description: res.message, variant: "destructive" });
      return;
    }
    setNewCouponCode("");
    toast({
      title: `Coupon ${res.coupon.code} created`,
      description: `Buyers save ${res.coupon.discountPct}% and attribute directly to your partner tier.`,
    });
  };

  const basePartnerLink = `https://trader.apexmarkets.io/?ref=${store.profile.referralCode}`;
  const partnerLink = useMemo(() => {
    const params = new URLSearchParams();
    params.set("ref", store.profile.referralCode);
    if (utmSource.trim()) params.set("utm_source", utmSource.trim().toLowerCase());
    if (utmCampaign.trim()) params.set("utm_campaign", utmCampaign.trim().toLowerCase());
    return `https://trader.apexmarkets.io/?${params.toString()}`;
  }, [store.profile.referralCode, utmSource, utmCampaign]);

  const defaultMethod =
    store.withdrawalMethods.find((m) => m.isDefault) ?? store.withdrawalMethods[0];

  const tierStatus = useMemo(
    () => resolvePartnerTier(stats.referredTraders),
    [stats.referredTraders],
  );

  // Separate Pending (14-day refund hold), Claimable, and Paid Out
  const pendingHoldUsd = 239.7;
  const paidOutUsd = Math.max(
    0,
    Number((stats.earnedCommissionUsd - stats.availableCommissionUsd - pendingHoldUsd).toFixed(2)),
  );

  const affiliatePayoutHistory = useMemo(() => {
    const dynamicClaims = store.payouts
      .filter((p) => p.accountId === "PARTNER-AFFILIATE")
      .map((p) => ({
        id: p.id,
        date: p.requestedAt.slice(0, 10),
        amountUsd: p.netPayoutUsd,
        method: p.methodLabel,
        status: p.status === "paid" ? "Paid Out" : "Processing",
        ref: p.txHashOrRef,
      }));
    const seededHistory = [
      {
        id: "PAY-AFF-3902",
        date: "2026-11-20",
        amountUsd: 485.0,
        method: "USDT (TRC-20 Wallet)",
        status: "Paid Out",
        ref: "tron:0x72c1...49a8",
      },
      {
        id: "PAY-AFF-3614",
        date: "2026-11-01",
        amountUsd: 355.3,
        method: "Wise Multi-Currency",
        status: "Paid Out",
        ref: "WISE-7721904",
      },
    ];
    return [...dynamicClaims, ...seededHistory];
  }, [store.payouts]);

  const projectedTier = useMemo(
    () => resolvePartnerTier(Math.max(stats.referredTraders, simMonthlyCount)),
    [stats.referredTraders, simMonthlyCount],
  );

  const projection = useMemo(
    () =>
      estimateRecurringCommission(
        simMonthlyCount,
        simPlanFee,
        projectedTier.currentTier.ratePct,
      ),
    [simMonthlyCount, simPlanFee, projectedTier.currentTier.ratePct],
  );

  const effectiveLedger = useMemo(
    () =>
      ATTRIBUTED_LEDGER.map((row) =>
        stats.availableCommissionUsd <= 0 && row.payoutStatus === "Claimable"
          ? { ...row, payoutStatus: "Settled" as const }
          : row,
      ),
    [stats.availableCommissionUsd],
  );

  const filteredLedger = useMemo(
    () => filterReferralLedger(effectiveLedger, ledgerFilter, query),
    [effectiveLedger, ledgerFilter, query],
  );

  const copyText = (label: string, value: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(value).catch(() => {});
    }
    toast({ title: `${label} copied`, description: value });
  };

  const handleClaim = () => {
    const res = claimReferralCommission();
    if (!res.ok) {
      toast({ title: "No funds to claim", description: res.message, variant: "destructive" });
      return;
    }
    toast({
      title: `Commission ${res.payout.id} queued`,
      description: `${formatUsd(res.payout.netPayoutUsd)} routed to ${res.payout.methodLabel}.`,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trader Referral Partner Program"
        description="Earn recurring challenge and funded-reset commissions with same-day settlement to your verified withdrawal rails."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/referral-rewards" className="whitespace-nowrap">
                <Gift className="mr-1.5 h-4 w-4" />
                Milestone Perks
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/withdrawal-methods" className="whitespace-nowrap">
                <Wallet className="mr-1.5 h-4 w-4" />
                Payout Rails
              </Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/payout-history" className="whitespace-nowrap">
                View Payout History
                <ArrowUpRight className="ml-1.5 h-4 w-4" />
              </Link>
            </Button>
          </div>
        }
      />

      {/* Full-width 4-column KPI strip */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <KpiMetricCard
          label="Referred Traders"
          value={String(stats.referredTraders)}
          hint={`Active tier: ${tierStatus.currentTier.label} (${tierStatus.currentTier.ratePct}%)`}
          icon={<Users className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Pending (14d Hold)"
          value={formatUsd(pendingHoldUsd)}
          hint="Clears automatically after 14-day refund window"
          tone="warning"
          icon={<Clock className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Claimable Now"
          value={formatUsd(stats.availableCommissionUsd)}
          hint={
            stats.availableCommissionUsd > 0
              ? `Ready to route to ${defaultMethod?.label ?? "USDC Wallet"}`
              : "All matured commissions claimed"
          }
          tone={stats.availableCommissionUsd > 0 ? "positive" : "default"}
          icon={<Wallet className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Paid Out Lifetime"
          value={formatUsd(paidOutUsd)}
          hint={`Recurring ${tierStatus.currentTier.ratePct}% partner attribution (${formatUsd(stats.earnedCommissionUsd)} total)`}
          tone="positive"
          icon={<Award className="h-4 w-4" />}
        />
      </div>

      {/* Focal Anchor Row: Partner Vault Card + Dark Forest-Emerald Yield Simulator */}
      <div className="grid gap-4 lg:grid-cols-12 lg:items-stretch">
        <Card className="flex flex-col justify-between gap-0 overflow-hidden border-border/85 py-0 shadow-xs lg:col-span-7">
          <div>
            <CardHeader className="flex flex-col gap-2 border-b border-border/65 bg-gradient-to-br from-emerald-500/[0.07] via-card to-card px-6 pt-5 pb-4 sm:flex-row sm:items-center sm:justify-between [.border-b]:pb-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  <span>{tierStatus.currentTier.label}</span>
                  <span aria-hidden="true">·</span>
                  <span>{tierStatus.currentTier.payoutSla}</span>
                </div>
                <CardTitle className="mt-1 text-base font-semibold text-foreground">
                  Partner Attribution &amp; Instant Payout Vault
                </CardTitle>
                <CardDescription className="text-xs">
                  Share your attributed link or settle accrued commissions directly to your default wallet.
                </CardDescription>
              </div>
              <div className="shrink-0 text-left sm:text-right">
                <div className="text-[11px] text-muted-foreground">Partner Code</div>
                <div className="font-mono text-sm font-semibold text-foreground">
                  {store.profile.referralCode}
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-5 px-6 py-5">
              {/* Attribution Link Bar + UTM Campaign Builder */}
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 font-medium text-muted-foreground">
                    <Link2 className="h-3.5 w-3.5 text-primary" />
                    UTM Campaign Link Builder
                  </span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => copyText("Base Partner Link", basePartnerLink)}
                      className="font-medium text-muted-foreground hover:text-foreground"
                    >
                      Copy clean URL
                    </button>
                    <button
                      type="button"
                      onClick={() => copyText("Partner Code", store.profile.referralCode)}
                      className="font-medium text-primary hover:underline"
                    >
                      Copy code only
                    </button>
                  </div>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="utm-source" className="text-[11px] text-muted-foreground">
                      utm_source
                    </Label>
                    <Input
                      id="utm-source"
                      value={utmSource}
                      onChange={(e) => setUtmSource(e.target.value)}
                      placeholder="e.g. youtube, x, discord"
                      className="h-8 font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="utm-campaign" className="text-[11px] text-muted-foreground">
                      utm_campaign
                    </Label>
                    <Input
                      id="utm-campaign"
                      value={utmCampaign}
                      onChange={(e) => setUtmCampaign(e.target.value)}
                      placeholder="e.g. dec_funded_promo"
                      className="h-8 font-mono text-xs"
                    />
                  </div>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <code className="flex-1 truncate rounded-lg border border-border/80 bg-muted/35 px-3.5 py-2.5 font-mono text-xs text-foreground">
                    {partnerLink}
                  </code>
                  <Button
                    variant="outline"
                    onClick={() => copyText("UTM Partner Link", partnerLink)}
                    className="shrink-0 whitespace-nowrap"
                  >
                    <Copy className="mr-1.5 h-3.5 w-3.5" />
                    Copy UTM Link
                  </Button>
                </div>
              </div>

              {/* Tier Progression Meter */}
              <div className="space-y-2 border-t border-border/60 pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-foreground">
                    {tierStatus.nextTier
                      ? `Progress to ${tierStatus.nextTier.label} (${tierStatus.nextTier.ratePct}% share)`
                      : "Institutional Partner Tier Active"}
                  </span>
                  <span className="font-mono text-muted-foreground tabular-nums">
                    {stats.referredTraders}
                    {tierStatus.nextTier ? ` / ${tierStatus.nextTier.minReferrals}` : ""} referrals
                  </span>
                </div>
                <Progress value={tierStatus.progressToNextPct} className="h-2" />
                <p className="text-xs text-muted-foreground">
                  {tierStatus.nextTier
                    ? `Refer ${tierStatus.referralsToNextTier} more traders to unlock ${tierStatus.nextTier.ratePct}% commission and ${tierStatus.nextTier.payoutSla.toLowerCase()}.`
                    : "You receive the highest 20% recurring commission share and dedicated desk support."}
                </p>
              </div>
            </CardContent>
          </div>

          <div className="flex flex-col gap-3 border-t border-border/65 bg-muted/20 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-xs">
              <div className="text-muted-foreground">Destination Settlement Rail</div>
              <div className="mt-0.5 font-medium text-foreground">
                {defaultMethod?.label ?? "USDC (TRC-20 Wallet)"} ·{" "}
                <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  {formatUsd(stats.availableCommissionUsd)} ready
                </span>
              </div>
            </div>
            <Button
              onClick={handleClaim}
              disabled={stats.availableCommissionUsd <= 0}
              className="shrink-0 whitespace-nowrap"
            >
              <Wallet className="mr-1.5 h-4 w-4" />
              {stats.availableCommissionUsd > 0
                ? `Claim ${formatUsd(stats.availableCommissionUsd)} to Wallet`
                : "Commission Claimed"}
            </Button>
          </div>
        </Card>

        {/* Single Dark Anchor Card: Interactive Commission Estimator */}
        <Card className="relative flex flex-col justify-between gap-0 overflow-hidden border-[#2c4736]/75 bg-gradient-to-br from-[#13221a] via-[#17291f] to-[#0f1914] py-0 text-white shadow-sm lg:col-span-5">
          <CardHeader className="border-b border-white/15 px-6 pt-5 pb-3.5 [.border-b]:pb-3.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#96dfb0]">
                <TrendingUp className="h-3.5 w-3.5" />
                Partner Yield Simulator
              </span>
              <span className="font-mono text-white/75 tabular-nums">
                {projection.effectiveRatePct}% Rate
              </span>
            </div>
            <CardTitle className="mt-1 text-lg font-semibold text-white">
              Projected Partner Revenue
            </CardTitle>
            <CardDescription className="text-xs text-white/70">
              Model monthly recurring commission by challenge volume and average plan size.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4 px-6 py-4">
            <div className="flex items-baseline justify-between gap-3">
              <div>
                <div className="text-[11px] text-white/70">Estimated Monthly</div>
                <div className="font-serif text-3xl font-semibold text-[#8ee0aa] tabular-nums">
                  {formatUsd(projection.monthlyCommissionUsd)}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[11px] text-white/70">Annualized Run-Rate</div>
                <div className="font-mono text-base font-semibold text-white tabular-nums">
                  {formatUsd(projection.annualCommissionUsd)}
                </div>
              </div>
            </div>

            <div className="space-y-2 border-t border-white/15 pt-3">
              <div className="flex items-center justify-between text-xs text-white/75">
                <span>Monthly Enrollments</span>
                <span className="font-mono font-semibold text-white tabular-nums">
                  {simMonthlyCount} challenges / mo
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {ENROLLMENT_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setSimMonthlyCount(preset)}
                    className={`rounded-md border px-2 py-1.5 font-mono text-xs font-medium transition-colors ${
                      simMonthlyCount === preset
                        ? "border-[#8ee0aa] bg-white/15 text-white"
                        : "border-white/15 bg-white/5 text-white/70 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    {preset}/mo
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-white/75">
                <span>Average Challenge Size</span>
                <span className="font-mono font-semibold text-white tabular-nums">
                  {formatUsd(simPlanFee)}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {AVG_PLAN_FEES.map((item) => (
                  <button
                    key={item.fee}
                    type="button"
                    onClick={() => setSimPlanFee(item.fee)}
                    className={`rounded-md border px-2 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                      simPlanFee === item.fee
                        ? "border-[#8ee0aa] bg-white/15 text-white"
                        : "border-white/15 bg-white/5 text-white/70 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </CardContent>

          <div className="flex items-center justify-between border-t border-white/15 bg-black/20 px-6 py-3 text-xs text-white/75">
            <span>
              Tier applied:{" "}
              <strong className="text-white">{projectedTier.currentTier.label}</strong>
            </span>
            <Link
              href="/marketplace"
              className="inline-flex items-center gap-1 font-medium text-[#96dfb0] hover:underline whitespace-nowrap"
            >
              View Plans
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </Card>
      </div>

      {/* Partner Commission Tiers Progression */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {PARTNER_TIERS.map((tier) => {
          const isCurrent = tier.id === tierStatus.currentTier.id;
          const isUnlocked = stats.referredTraders >= tier.minReferrals;
          return (
            <Card
              key={tier.id}
              className={`gap-0 overflow-hidden py-0 shadow-xs ${
                isCurrent
                  ? "border-primary/50 bg-emerald-500/[0.04]"
                  : "border-border/80"
              }`}
            >
              <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-border/60 px-5 pt-4 pb-3 [.border-b]:pb-3">
                <div className="text-xs font-semibold text-foreground">{tier.label}</div>
                {isCurrent ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary">
                    <Sparkles className="h-3 w-3" />
                    Active
                  </span>
                ) : isUnlocked ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-3 w-3" />
                    Unlocked
                  </span>
                ) : (
                  <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                    {tier.minReferrals}+ traders
                  </span>
                )}
              </CardHeader>
              <CardContent className="flex items-baseline justify-between gap-2 px-5 py-3.5">
                <div className="font-serif text-2xl font-semibold text-foreground tabular-nums">
                  {tier.ratePct}%
                </div>
                <div className="text-right text-xs text-muted-foreground">
                  {tier.payoutSla}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Conversion Funnel Metrics & Self-Service Coupon Code Manager */}
      <div className="grid gap-4 lg:grid-cols-12">
        <Card className="border-border/85 lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Filter className="h-4 w-4 text-primary" />
              Conversion Funnel Metrics
            </CardTitle>
            <CardDescription className="text-xs">
              End-to-end partner attribution efficiency from link click to funded challenge checkout.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-border/80 bg-muted/25 p-3">
                <div className="text-[11px] text-muted-foreground">Link Clicks</div>
                <div className="mt-1 font-mono text-lg font-semibold tabular-nums">
                  {funnel.clicks.toLocaleString()}
                </div>
                <div className="mt-0.5 text-[10px] text-muted-foreground">100% top of funnel</div>
              </div>
              <div className="rounded-xl border border-border/80 bg-muted/25 p-3">
                <div className="text-[11px] text-muted-foreground">Trader Signups</div>
                <div className="mt-1 font-mono text-lg font-semibold tabular-nums">
                  {funnel.signups.toLocaleString()}
                </div>
                <div className="mt-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                  {signupRatePct}% CTR → Signup
                </div>
              </div>
              <div className="rounded-xl border border-primary/35 bg-primary/5 p-3">
                <div className="text-[11px] text-muted-foreground">Purchases</div>
                <div className="mt-1 font-mono text-lg font-semibold text-primary tabular-nums">
                  {funnel.purchases.toLocaleString()}
                </div>
                <div className="mt-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                  {purchaseRatePct}% Purchase
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1 text-muted-foreground">
                    Clicks <ArrowRight className="h-3 w-3" /> Signups
                  </span>
                  <span className="font-mono font-semibold tabular-nums">{signupRatePct}%</span>
                </div>
                <Progress value={Math.min(100, Number(signupRatePct) * 5)} className="h-1.5" />
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1 text-muted-foreground">
                    Signups <ArrowRight className="h-3 w-3" /> Challenge Purchases
                  </span>
                  <span className="font-mono font-semibold tabular-nums">{purchaseRatePct}%</span>
                </div>
                <Progress value={Math.min(100, Number(purchaseRatePct))} className="h-1.5" />
              </div>
              <div className="flex items-center justify-between rounded-lg border border-border/70 bg-muted/30 px-3 py-2 text-xs">
                <span className="text-muted-foreground">Overall Click-to-Purchase Conversion</span>
                <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                  {overallConvPct}%
                </span>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/85 lg:col-span-7">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Tag className="h-4 w-4 text-primary" />
              Self-Service Coupon Code Manager
            </CardTitle>
            <CardDescription className="text-xs">
              Mint custom buyer discount codes that automatically attribute challenge checkouts to your affiliate ledger.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleCreateCoupon} className="grid gap-2.5 sm:grid-cols-12">
              <div className="space-y-1 sm:col-span-6">
                <Label htmlFor="aff-cpn-code" className="text-xs">
                  Custom Coupon Code
                </Label>
                <Input
                  id="aff-cpn-code"
                  value={newCouponCode}
                  onChange={(e) => setNewCouponCode(e.target.value.toUpperCase())}
                  placeholder="e.g. ALEX20"
                  className="h-9 font-mono text-xs uppercase"
                />
              </div>
              <div className="space-y-1 sm:col-span-3">
                <Label className="text-xs">Buyer Discount</Label>
                <Select value={newCouponDiscount} onValueChange={setNewCouponDiscount}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="5">5% Off</SelectItem>
                    <SelectItem value="10">10% Off</SelectItem>
                    <SelectItem value="15">15% Off</SelectItem>
                    <SelectItem value="20">20% Off</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-end sm:col-span-3">
                <Button type="submit" size="sm" className="h-9 w-full">
                  <Plus className="mr-1 h-3.5 w-3.5" />
                  Create Code
                </Button>
              </div>
            </form>

            <div className="divide-y divide-border/70 rounded-xl border border-border/80">
              {store.affiliateCoupons.map((cpn) => {
                const estViews = Math.max(cpn.redemptions * 14, 18);
                const convPct = ((cpn.redemptions / estViews) * 100).toFixed(1);
                const earnedUsd = Math.round(
                  (cpn.revenueUsd * tierStatus.currentTier.ratePct) / 100,
                );
                return (
                  <div
                    key={cpn.id}
                    className="flex flex-col gap-2.5 px-3.5 py-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <code className="rounded bg-muted px-2 py-0.5 font-mono text-xs font-semibold text-foreground">
                          {cpn.code}
                        </code>
                        <Badge variant={cpn.active ? "secondary" : "outline"} className="text-[10px]">
                          {cpn.discountPct}% Off · {cpn.active ? "Active" : "Paused"}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                        <span>{cpn.redemptions} redemptions</span>
                        <span>·</span>
                        <span>{convPct}% checkout conv.</span>
                        <span>·</span>
                        <span>{formatUsd(cpn.revenueUsd)} vol</span>
                        <span>·</span>
                        <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                          {formatUsd(earnedUsd)} earned ({tierStatus.currentTier.ratePct}%)
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs"
                        onClick={() => copyText("Coupon Code", cpn.code)}
                      >
                        <Copy className="mr-1 h-3 w-3" />
                        Copy
                      </Button>
                      <div className="flex items-center gap-1.5">
                        <Switch
                          checked={cpn.active}
                          aria-label={`Toggle coupon ${cpn.code}`}
                          onCheckedChange={() => {
                            toggleAffiliateCoupon(cpn.id);
                            toast({
                              title: `Coupon ${cpn.code} ${cpn.active ? "paused" : "activated"}`,
                            });
                          }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Inline Affiliate Payout History Table */}
      <Card className="gap-0 overflow-hidden border-border/85 py-0 shadow-xs">
        <CardHeader className="flex flex-col gap-2 border-b border-border/65 bg-muted/20 px-6 pt-4 pb-3.5 sm:flex-row sm:items-center sm:justify-between [.border-b]:pb-3.5">
          <div>
            <CardTitle className="text-base font-semibold text-foreground">
              Affiliate Payout History
            </CardTitle>
            <CardDescription className="text-xs">
              Settled and in-flight partner commission disbursements (14-day refund hold cleared).
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Badge variant="outline" className="font-mono">
              Pending Hold: {formatUsd(pendingHoldUsd)}
            </Badge>
            <Badge variant="secondary" className="font-mono text-emerald-700 dark:text-emerald-400">
              Paid Out: {formatUsd(paidOutUsd)}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/30">
                <TableHead className="pl-6 text-[11px]">Payout ID</TableHead>
                <TableHead className="text-[11px]">Date</TableHead>
                <TableHead className="text-[11px]">Settlement Rail</TableHead>
                <TableHead className="text-[11px]">Reference</TableHead>
                <TableHead className="text-[11px]">Status</TableHead>
                <TableHead className="pr-6 text-right text-[11px]">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {affiliatePayoutHistory.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="pl-6 font-mono text-xs font-semibold text-foreground">
                    {row.id}
                  </TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">
                    {row.date}
                  </TableCell>
                  <TableCell className="text-xs text-foreground">{row.method}</TableCell>
                  <TableCell className="font-mono text-[11px] text-muted-foreground">
                    {row.ref}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={row.status === "Paid Out" ? "secondary" : "outline"}
                      className={
                        row.status === "Paid Out"
                          ? "text-[10px] text-emerald-700 dark:text-emerald-400"
                          : "text-[10px] text-amber-700 dark:text-amber-400"
                      }
                    >
                      {row.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="pr-6 text-right font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {formatUsd(row.amountUsd)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Attributed Referrals Ledger */}
      <Card className="gap-0 overflow-hidden border-border/85 py-0 shadow-xs">
        <CardHeader className="flex flex-col gap-3 border-b border-border/65 bg-gradient-to-br from-emerald-500/[0.06] via-card to-card px-6 pt-5 pb-4 xl:flex-row xl:items-end xl:justify-between [.border-b]:pb-4">
          <div className="space-y-1">
            <CardTitle className="text-base font-semibold text-foreground">
              Attributed Referral Ledger
            </CardTitle>
            <CardDescription className="text-xs">
              Real-time log of challenge enrollments, trader progress, and settled affiliate commissions.
            </CardDescription>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center shrink-0">
            <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/40 p-1 shrink-0">
              {LEDGER_TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setLedgerFilter(t.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                    ledgerFilter === t.id
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-48">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search trader or plan..."
                className="h-9 pl-8 text-xs"
              />
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {filteredLedger.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
              <div className="space-y-1">
                <p className="text-sm font-medium text-foreground">
                  No referrals match &ldquo;{query.trim() || ledgerFilter}&rdquo;
                </p>
                <p className="text-xs text-muted-foreground">
                  Clear your search or switch back to all referrals to inspect your attribution history.
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setLedgerFilter("ALL");
                  setQuery("");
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
                    <TableRow className="border-b border-border/70 bg-muted/35 hover:bg-muted/35">
                      <TableHead className="pl-6 text-[11px] font-semibold tracking-tight text-muted-foreground">
                        Referral ID
                      </TableHead>
                      <TableHead className="text-[11px] font-semibold tracking-tight text-muted-foreground">
                        Attributed Trader
                      </TableHead>
                      <TableHead className="text-[11px] font-semibold tracking-tight text-muted-foreground">
                        Challenge Plan
                      </TableHead>
                      <TableHead className="text-[11px] font-semibold tracking-tight text-muted-foreground">
                        Stage
                      </TableHead>
                      <TableHead className="text-[11px] font-semibold tracking-tight text-muted-foreground">
                        Status
                      </TableHead>
                      <TableHead className="text-right text-[11px] font-semibold tracking-tight text-muted-foreground">
                        Order Value
                      </TableHead>
                      <TableHead className="pr-6 text-right text-[11px] font-semibold tracking-tight text-muted-foreground">
                        Your Share
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredLedger.map((entry) => {
                      const initials = deriveInitials(entry.traderMask);
                      return (
                        <TableRow key={entry.id} className="hover:bg-muted/35">
                          <TableCell className="pl-6 py-3.5 font-mono text-xs font-medium text-muted-foreground tabular-nums">
                            <div>{entry.id}</div>
                            <div className="text-[11px] font-normal">{entry.enrolledAt}</div>
                          </TableCell>
                          <TableCell className="py-3.5">
                            <div className="flex items-center gap-2.5">
                              <Avatar className="h-7 w-7 shrink-0 border border-border/80">
                                <AvatarFallback className="bg-muted text-[10px] font-semibold text-foreground/80">
                                  {initials}
                                </AvatarFallback>
                              </Avatar>
                              <div className="min-w-0">
                                <div className="text-sm font-medium text-foreground">
                                  {entry.traderMask}
                                </div>
                                <div className="font-mono text-[11px] text-muted-foreground">
                                  {entry.country}
                                </div>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="py-3.5 text-xs font-medium text-foreground">
                            {entry.planName}
                          </TableCell>
                          <TableCell className="py-3.5">
                            <span
                              className={
                                entry.accountPhase === "Funded Live"
                                  ? "text-xs font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap"
                                  : "text-xs font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap"
                              }
                            >
                              {entry.accountPhase}
                            </span>
                          </TableCell>
                          <TableCell className="py-3.5">
                            <span
                              className={
                                entry.payoutStatus === "Claimable"
                                  ? "text-xs font-semibold text-primary whitespace-nowrap"
                                  : "text-xs font-medium text-muted-foreground whitespace-nowrap"
                              }
                            >
                              {entry.payoutStatus}
                            </span>
                          </TableCell>
                          <TableCell className="py-3.5 text-right font-mono text-xs text-muted-foreground tabular-nums">
                            {formatUsd(entry.orderUsd)}
                          </TableCell>
                          <TableCell className="pr-6 py-3.5 text-right font-mono text-sm font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                            {formatUsd(entry.commissionUsd, true)}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile <768px Stacked Cards */}
              <div className="divide-y divide-border/70 md:hidden">
                {filteredLedger.map((entry) => (
                  <div key={entry.id} className="space-y-2 p-4 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold text-foreground">
                          {entry.traderMask}{" "}
                          <span className="font-mono text-[11px] text-muted-foreground">
                            ({entry.country})
                          </span>
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {entry.planName} · {entry.enrolledAt}
                        </div>
                      </div>
                      <span className="font-mono text-sm font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {formatUsd(entry.commissionUsd, true)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="font-mono text-muted-foreground">
                        {entry.id} · Order {formatUsd(entry.orderUsd)}
                      </span>
                      <div className="flex items-center gap-2">
                        <span
                          className={
                            entry.accountPhase === "Funded Live"
                              ? "font-semibold text-emerald-700 dark:text-emerald-400"
                              : "font-medium text-amber-700 dark:text-amber-400"
                          }
                        >
                          {entry.accountPhase}
                        </span>
                        <span className="text-muted-foreground">·</span>
                        <span
                          className={
                            entry.payoutStatus === "Claimable"
                              ? "font-semibold text-primary"
                              : "text-muted-foreground"
                          }
                        >
                          {entry.payoutStatus}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </CardContent>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/65 bg-muted/20 px-6 py-3 text-xs text-muted-foreground">
          <span>
            Attribution tracks 60-day browser cookies and recurring evaluation resets across linked traders.
          </span>
          <Link
            href="/payout-history"
            className="inline-flex items-center gap-1 font-medium text-primary hover:underline whitespace-nowrap"
          >
            Inspect All Settled Commissions
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </Card>
    </div>
  );
}
