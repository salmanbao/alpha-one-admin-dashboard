"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Copy,
  KeyRound,
  Sparkles,
  Tag,
  Ticket,
} from "lucide-react";
import {
  getSharedPromosVersion,
  listSharedPromoCoupons,
  subscribeSharedPromos,
  upsertSharedPromoCoupon,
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
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { useTraderStore } from "@/lib/trader-store";
import { KpiMetricCard, PageHeader } from "@/components/trader/shared";

const CLAIMABLE_CAMPAIGN_CODES: Record<
  string,
  { discountPct: number; description: string; eligiblePlans: string; expiresIn: string }
> = {
  SILVER12: {
    discountPct: 12,
    description: "Silver Desk recurring loyalty discount",
    eligiblePlans: "All 1-Step & 2-Step",
    expiresIn: "30d remaining",
  },
  GOLD15: {
    discountPct: 15,
    description: "Gold Desk VIP evaluation voucher",
    eligiblePlans: "$50K–$200K Prime",
    expiresIn: "14d remaining",
  },
  WELCOME15: {
    discountPct: 15,
    description: "New trader desk welcome offer",
    eligiblePlans: "All 2-Step Plans",
    expiresIn: "7d remaining",
  },
  HOLIDAY20: {
    discountPct: 20,
    description: "Year-end institutional challenge campaign",
    eligiblePlans: "$100K & $200K Prime",
    expiresIn: "5d remaining",
  },
};

const ARCHIVED_OFFERS = [
  {
    code: "BLACKFRI30",
    discountPct: 30,
    source: "prop-admin",
    description: "Black Friday Flash 30% Evaluation Campaign",
    expiredOn: "2026-11-30",
    reason: "Expired",
    eligiblePlans: "All 2-Step Plans",
  },
  {
    code: "AUTUMN15",
    discountPct: 15,
    source: "prop-admin",
    description: "Q3 Institutional Trading Kickoff",
    expiredOn: "2026-10-31",
    reason: "Usage Limit Reached (1/1)",
    eligiblePlans: "$50K–$200K Plans",
  },
];

function deriveCouponMeta(code: string, source: string, personalCodes: Set<string>) {
  const isPersonal =
    personalCodes.has(code.toUpperCase()) ||
    code.startsWith("APEX-") ||
    source === "winback" ||
    source === "recovery";
  const expiresLabel =
    source === "winback" || source === "recovery"
      ? "6d 14h left"
      : isPersonal
        ? "29d left"
        : "12d 08h left";
  const usageLabel = isPersonal ? "0 / 1 single-use" : "0 / 3 per trader";
  const eligiblePlans =
    code.includes("RESET")
      ? "Phase 1 / 2 Resets"
      : code.includes("VIP") || code.includes("GOLD")
        ? "$50K–$200K Prime"
        : "All 1-Step & 2-Step";
  return { isPersonal, expiresLabel, usageLabel, eligiblePlans };
}

export function PromoWalletPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const [query, setQuery] = useState("");
  const [sourceFilter, setSourceFilter] = useState<string>("ALL");
  const [walletTab, setWalletTab] = useState<"active" | "archived">("active");
  const [claimCode, setClaimCode] = useState("");
  const [claimFeedback, setClaimFeedback] = useState<{
    tone: "ok" | "error";
    text: string;
  } | null>(null);

  const promosVersion = useSyncExternalStore(
    subscribeSharedPromos,
    getSharedPromosVersion,
    () => 0,
  );
  const sharedCoupons = useMemo(
    () => (promosVersion >= 0 ? listSharedPromoCoupons() : []),
    [promosVersion],
  );

  const personalCodes = useMemo(
    () => new Set((store.rewardRedemptions ?? []).map((r) => r.code.toUpperCase())),
    [store.rewardRedemptions],
  );

  const activeCoupons = sharedCoupons.filter((c) => {
    if (!c.active) return false;
    if (sourceFilter !== "ALL" && c.source !== sourceFilter) return false;
    const q = query.trim().toLowerCase();
    if (q && !`${c.code} ${c.description} ${c.source}`.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });

  const inactiveCoupons = sharedCoupons.filter((c) => !c.active);

  const bestDiscount = sharedCoupons
    .filter((c) => c.active)
    .reduce((max, c) => Math.max(max, c.discountPct), 0);

  const copyCode = (code: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(code).catch(() => {});
    }
    toast({ title: `Copied ${code}`, description: "Ready to paste at checkout." });
  };

  const handleManualClaim = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = claimCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
    if (!cleaned) return;

    const existing = sharedCoupons.find((c) => c.code.toUpperCase() === cleaned);
    if (existing && existing.active) {
      setClaimFeedback({
        tone: "ok",
        text: `${existing.code} (${existing.discountPct}% OFF) is already active in your Promo Wallet.`,
      });
      setClaimCode("");
      return;
    }

    const campaign = CLAIMABLE_CAMPAIGN_CODES[cleaned];
    if (campaign) {
      upsertSharedPromoCoupon({
        code: cleaned,
        discountPct: campaign.discountPct,
        source: "prop-admin",
        description: campaign.description,
        active: true,
        redemptions: 0,
      });
      setClaimFeedback({
        tone: "ok",
        text: `Validated & added ${cleaned} (${campaign.discountPct}% OFF · ${campaign.eligiblePlans}) to your wallet.`,
      });
      toast({
        title: `Promo code ${cleaned} claimed`,
        description: `${campaign.discountPct}% discount added and synced to checkout.`,
      });
      setClaimCode("");
      return;
    }

    setClaimFeedback({
      tone: "error",
      text: `Code "${cleaned}" is invalid or expired. Try SILVER12, GOLD15, WELCOME15, or HOLIDAY20.`,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Promo Wallet & Active Coupons"
        description="Every campaign, personal loyalty voucher, reset pass, and partner coupon synced live with Apex Markets checkout."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/loyalty">Loyalty Tier</Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/rewards">Rewards Catalog</Link>
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiMetricCard
          label="Active Promo Codes"
          value={String(sharedCoupons.filter((c) => c.active).length)}
          hint={`${personalCodes.size} personal loyalty ${personalCodes.size === 1 ? "voucher" : "vouchers"} synced`}
          icon={<Ticket className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Highest Savings"
          value={`${bestDiscount}% OFF`}
          hint="Applicable to eligible challenge plans"
          tone="positive"
          icon={<Sparkles className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Loyalty Balance"
          value={`${store.loyaltyPoints.toLocaleString()} pts`}
          hint="Redeemable for exclusive single-use codes"
          icon={<Tag className="h-4 w-4" />}
        />
      </div>

      {/* Manual Promo Code Claim / Validator */}
      <Card className="border-primary/25 bg-primary/[0.02]">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <KeyRound className="h-4 w-4 text-primary" />
            Claim or Validate Promo Code
          </CardTitle>
          <CardDescription className="text-xs">
            Enter a campaign, affiliate, or private giveaway code to verify eligibility and store it in your wallet.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5">
          <form onSubmit={handleManualClaim} className="flex flex-col gap-2 sm:flex-row">
            <Input
              value={claimCode}
              onChange={(e) => setClaimCode(e.target.value.toUpperCase())}
              placeholder="Enter code (e.g. HOLIDAY20, WELCOME15, GOLD15)..."
              className="font-mono text-xs uppercase sm:max-w-sm"
            />
            <Button type="submit" size="sm" className="whitespace-nowrap">
              Validate &amp; Add to Wallet
            </Button>
          </form>
          {claimFeedback ? (
            <p
              className={`text-xs font-medium ${
                claimFeedback.tone === "ok"
                  ? "text-emerald-700 dark:text-emerald-400"
                  : "text-destructive"
              }`}
            >
              {claimFeedback.text}
            </p>
          ) : null}
        </CardContent>
      </Card>

      {/* Active vs Archived Switch + Source Filter + Search */}
      <Card>
        <CardContent className="flex flex-col gap-3 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted/40 p-1">
              <button
                type="button"
                onClick={() => setWalletTab("active")}
                className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                  walletTab === "active"
                    ? "bg-card text-foreground shadow-xs border border-border/60"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Active ({sharedCoupons.filter((c) => c.active).length})
              </button>
              <button
                type="button"
                onClick={() => setWalletTab("archived")}
                className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                  walletTab === "archived"
                    ? "bg-card text-foreground shadow-xs border border-border/60"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Archived / Expired ({ARCHIVED_OFFERS.length + inactiveCoupons.length})
              </button>
            </div>

            {walletTab === "active" ? (
              <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/40 p-1">
                {[
                  { id: "ALL", label: "All Offers" },
                  { id: "prop-admin", label: "Campaigns" },
                  { id: "winback", label: "Reset Offers" },
                  { id: "affiliate", label: "Partner" },
                  { id: "recovery", label: "Recovery" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSourceFilter(tab.id)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                      sourceFilter === tab.id
                        ? "bg-primary text-primary-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <Input
            placeholder="Search promo code..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="sm:w-64"
          />
        </CardContent>
      </Card>

      {walletTab === "active" ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {activeCoupons.map((c) => {
            const meta = deriveCouponMeta(c.code, c.source, personalCodes);
            return (
              <Card key={c.code} className="flex flex-col justify-between">
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <Badge variant="default" className="font-mono text-xs">
                      {c.discountPct}% OFF
                    </Badge>
                    <div className="flex items-center gap-1.5">
                      <Badge
                        variant={meta.isPersonal ? "secondary" : "outline"}
                        className={
                          meta.isPersonal
                            ? "text-[10px] text-primary"
                            : "text-[10px]"
                        }
                      >
                        {meta.isPersonal ? "Personal" : "Public"}
                      </Badge>
                      <Badge variant="outline" className="text-[10px] uppercase">
                        {c.source}
                      </Badge>
                    </div>
                  </div>
                  <CardTitle className="mt-2 font-mono text-lg tracking-wide">
                    {c.code}
                  </CardTitle>
                  <CardDescription>{c.description}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2 text-xs text-muted-foreground">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline" className="text-[10px] font-normal">
                      {meta.eligiblePlans}
                    </Badge>
                    <Badge variant="outline" className="font-mono text-[10px] font-normal">
                      {meta.usageLabel}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between border-t border-border/50 pt-2 text-[11px]">
                    <span className="inline-flex items-center gap-1 font-mono text-amber-700 dark:text-amber-400">
                      <Clock className="h-3 w-3" />
                      {meta.expiresLabel}
                    </span>
                    <span>{c.redemptions} global uses</span>
                  </div>
                </CardContent>
                <CardFooter className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="flex-1"
                    onClick={() => copyCode(c.code)}
                  >
                    <Copy className="mr-1.5 h-3.5 w-3.5" />
                    Copy
                  </Button>
                  <Button size="sm" className="flex-1" asChild>
                    <Link href={`/checkout?promo=${encodeURIComponent(c.code)}`}>
                      Apply
                      <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                    </Link>
                  </Button>
                </CardFooter>
              </Card>
            );
          })}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[
            ...ARCHIVED_OFFERS,
            ...inactiveCoupons.map((c) => ({
              code: c.code,
              discountPct: c.discountPct,
              source: c.source,
              description: c.description,
              expiredOn: "Paused",
              reason: "Deactivated",
              eligiblePlans: "Evaluations",
            })),
          ].map((item) => (
            <Card key={item.code} className="border-dashed opacity-75">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="outline" className="font-mono text-xs line-through">
                    {item.discountPct}% OFF
                  </Badge>
                  <Badge variant="secondary" className="text-[10px]">
                    {item.reason}
                  </Badge>
                </div>
                <CardTitle className="mt-2 font-mono text-base text-muted-foreground">
                  {item.code}
                </CardTitle>
                <CardDescription>{item.description}</CardDescription>
              </CardHeader>
              <CardContent className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span>{item.eligiblePlans}</span>
                <span className="inline-flex items-center gap-1 font-mono">
                  <CheckCircle2 className="h-3 w-3" />
                  Ended {item.expiredOn}
                </span>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
