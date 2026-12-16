"use client";

import Link from "next/link";
import { Award, CheckCircle2, Gift, Sparkles, TrendingUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useTraderStore } from "@/lib/trader-store";
import { KpiMetricCard, PageHeader } from "@/components/trader/shared";

const LOYALTY_TIERS = [
  {
    name: "Bronze Desk",
    minPoints: 0,
    perk: "5% standing reset discount + standard support SLA",
    code: "APEX10",
  },
  {
    name: "Silver Desk",
    minPoints: 1_500,
    perk: "10% recurring challenge discount + priority KYC review",
    code: "VIP15",
  },
  {
    name: "Gold Desk",
    minPoints: 2_500,
    perk: "15% VIP discount + complimentary Risk Desk consultations",
    code: "VIP15",
  },
  {
    name: "Platinum Institutional",
    minPoints: 5_000,
    perk: "20% reset protection + instant USDC settlement priority",
    code: "RESET20",
  },
];

export function LoyaltyPage() {
  const store = useTraderStore();
  const points = store.loyaltyPoints;

  const currentTierIdx = LOYALTY_TIERS.reduce(
    (best, tier, idx) => (points >= tier.minPoints ? idx : best),
    0,
  );
  const currentTier = LOYALTY_TIERS[currentTierIdx];
  const nextTier = LOYALTY_TIERS[currentTierIdx + 1] ?? null;
  const progressPct = nextTier
    ? Math.min(
        100,
        Math.round(
          ((points - currentTier.minPoints) /
            Math.max(1, nextTier.minPoints - currentTier.minPoints)) *
            100,
        ),
      )
    : 100;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Apex Markets Loyalty Program"
        description={`Earn loyalty points for completed trading days, payouts, referrals, and Learning Center modules — ${store.profile.fullName}.`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/promos">Promo Wallet</Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/rewards">
                <Gift className="mr-1.5 h-3.5 w-3.5" />
                Redeem Rewards
              </Link>
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiMetricCard
          label="Available Loyalty Points"
          value={`${points.toLocaleString()} pts`}
          hint="Synced across workspace"
          tone="positive"
          icon={<Sparkles className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Current Status Tier"
          value={currentTier.name}
          hint={currentTier.perk}
          icon={<Award className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Next Milestone"
          value={nextTier ? nextTier.name : "Max Tier Reached"}
          hint={
            nextTier
              ? `${(nextTier.minPoints - points).toLocaleString()} pts remaining`
              : "All institutional perks unlocked"
          }
          icon={<TrendingUp className="h-4 w-4" />}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Tier Progression</CardTitle>
          <CardDescription>
            {nextTier
              ? `${progressPct}% progress toward ${nextTier.name} (${nextTier.minPoints.toLocaleString()} pts)`
              : "You have unlocked our highest Platinum Institutional tier."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Progress value={progressPct} className="h-2.5" />
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
            {LOYALTY_TIERS.map((tier, idx) => {
              const unlocked = points >= tier.minPoints;
              const isCurrent = idx === currentTierIdx;
              return (
                <div
                  key={tier.name}
                  className={`rounded-xl border p-4 text-xs ${
                    isCurrent
                      ? "border-primary bg-primary/5"
                      : unlocked
                        ? "border-emerald-500/35 bg-emerald-500/[0.04]"
                        : "border-border bg-muted/20"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-foreground">{tier.name}</span>
                    {isCurrent ? (
                      <Badge>Current</Badge>
                    ) : unlocked ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    ) : null}
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-muted-foreground">
                    {tier.minPoints.toLocaleString()}+ pts
                  </div>
                  <p className="mt-2 leading-relaxed text-muted-foreground">{tier.perk}</p>
                  {unlocked ? (
                    <Button variant="link" size="sm" className="mt-2 h-auto p-0 text-xs" asChild>
                      <Link href={`/checkout?promo=${tier.code}`}>Apply {tier.code} →</Link>
                    </Button>
                  ) : null}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
