"use client";

import Link from "next/link";
import { ArrowRight, CheckCircle2, Gift, Sparkles, Ticket } from "lucide-react";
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
import { useToast } from "@/hooks/use-toast";
import { redeemLoyaltyReward, useTraderStore } from "@/lib/trader-store";
import { KpiMetricCard, PageHeader } from "@/components/trader/shared";

const REWARDS_CATALOG = [
  {
    id: "rwd-10off",
    title: "10% Challenge Fee Voucher",
    description: "Instant 10% discount code valid on any 1-Step or 2-Step evaluation checkout.",
    costPoints: 750,
    promoCode: "APEX10",
  },
  {
    id: "rwd-vip15",
    title: "15% VIP Evaluation Discount",
    description: "Unlocks VIP15 checkout code for $50K, $100K, and $200K Prime tiers.",
    costPoints: 1_250,
    promoCode: "VIP15",
  },
  {
    id: "rwd-reset20",
    title: "20% Breached Account Reset Pass",
    description: "Redeem points for RESET20 — save 20% when resetting a breached Phase 1/2 evaluation.",
    costPoints: 1_800,
    promoCode: "RESET20",
  },
  {
    id: "rwd-flash25",
    title: "25% Flash Bonus Coupon",
    description: "Maximum-value seasonal discount voucher registered straight into your Promo Wallet.",
    costPoints: 2_400,
    promoCode: "FLASH25",
  },
];

export function RewardsCatalogPage() {
  const store = useTraderStore();
  const { toast } = useToast();

  const handleRedeem = (item: (typeof REWARDS_CATALOG)[number]) => {
    const res = redeemLoyaltyReward(item.id, item.costPoints, item.promoCode);
    if (!res.ok) {
      toast({
        title: "Not enough points",
        description: res.message,
        variant: "destructive",
      });
      return;
    }
    toast({
      title: `Redeemed: ${item.title}`,
      description: `Code ${item.promoCode} is active and ready to use at checkout.`,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Rewards & Voucher Catalog"
        description="Convert earned loyalty points into verified Apex Markets checkout vouchers."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/loyalty">Loyalty Status</Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/promos">
                <Ticket className="mr-1.5 h-3.5 w-3.5" />
                Promo Wallet
              </Link>
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <KpiMetricCard
          label="Redeemable Points"
          value={`${store.loyaltyPoints.toLocaleString()} pts`}
          hint={`Account holder: ${store.profile.fullName}`}
          tone="positive"
          icon={<Sparkles className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Redeemed Vouchers"
          value={String(store.redeemedRewardIds.length)}
          hint="All codes synced to /checkout"
          icon={<Gift className="h-4 w-4" />}
        />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {REWARDS_CATALOG.map((item) => {
          const redeemed = store.redeemedRewardIds.includes(item.id);
          const canAfford = store.loyaltyPoints >= item.costPoints;
          return (
            <Card key={item.id} className="flex flex-col justify-between">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="outline" className="font-mono text-xs">
                    {item.costPoints.toLocaleString()} pts
                  </Badge>
                  <span className="font-mono text-xs font-semibold text-primary">
                    {item.promoCode}
                  </span>
                </div>
                <CardTitle className="mt-1.5 text-base">{item.title}</CardTitle>
                <CardDescription>{item.description}</CardDescription>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                {redeemed ? (
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Redeemed — code {item.promoCode} ready for checkout
                  </span>
                ) : (
                  <span>Instant unlock upon redemption.</span>
                )}
              </CardContent>
              <CardFooter className="flex gap-2">
                {redeemed ? (
                  <Button size="sm" className="w-full" asChild>
                    <Link href={`/checkout?promo=${encodeURIComponent(item.promoCode)}`}>
                      Use {item.promoCode} at Checkout
                      <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                    </Link>
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    className="w-full"
                    disabled={!canAfford}
                    onClick={() => handleRedeem(item)}
                  >
                    {canAfford
                      ? `Redeem for ${item.costPoints.toLocaleString()} pts`
                      : `Need ${(item.costPoints - store.loyaltyPoints).toLocaleString()} more pts`}
                  </Button>
                )}
              </CardFooter>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
