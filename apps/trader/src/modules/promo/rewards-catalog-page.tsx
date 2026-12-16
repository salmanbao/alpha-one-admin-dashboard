"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Copy,
  Gift,
  History,
  Sparkles,
  Ticket,
} from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { redeemLoyaltyReward, useTraderStore } from "@/lib/trader-store";
import { KpiMetricCard, PageHeader } from "@/components/trader/shared";

type RewardCategory = "ALL" | "Account Grants" | "Funded Boosts" | "Discounts" | "Coaching & Desk";

interface CatalogReward {
  id: string;
  title: string;
  category: Exclude<RewardCategory, "ALL">;
  description: string;
  costPoints: number;
  valueBadge: string;
  checkoutHint?: string;
}

const REWARDS_CATALOG: CatalogReward[] = [
  {
    id: "rwd-free-5k",
    title: "Free $5K Express Challenge",
    category: "Account Grants",
    description:
      "100% fee waiver voucher for a brand-new $5K 1-Step Express evaluation with 3 min trading days.",
    costPoints: 2_800,
    valueBadge: "$59 Value",
    checkoutHint: "/checkout?plan=eval-1step-5k",
  },
  {
    id: "rwd-p1-reset",
    title: "Free Phase 1 Reset Token",
    category: "Account Grants",
    description:
      "Instantly restores a breached Phase 1 evaluation balance back to starting capital at zero cost.",
    costPoints: 1_600,
    valueBadge: "Reset Pass",
    checkoutHint: "/account-breach",
  },
  {
    id: "rwd-split-boost",
    title: "+5% Profit Split Booster",
    category: "Funded Boosts",
    description:
      "Permanently lifts your active funded profit split by +5% (up to 95% ceiling) on your next payout cycle.",
    costPoints: 2_200,
    valueBadge: "+5% Split",
    checkoutHint: "/payouts",
  },
  {
    id: "rwd-fast-payout",
    title: "Fast-Track 7-Day Payout Pass",
    category: "Funded Boosts",
    description:
      "Reduces your bi-weekly funded payout cycle to 7 calendar days for your next withdrawal request.",
    costPoints: 1_400,
    valueBadge: "7-Day Cycle",
    checkoutHint: "/payouts",
  },
  {
    id: "rwd-risk-session",
    title: "1-on-1 Risk Desk Session",
    category: "Coaching & Desk",
    description:
      "Private 30-minute trade telemetry & drawdown review with a Senior Apex Markets Risk Manager.",
    costPoints: 900,
    valueBadge: "Desk Concierge",
    checkoutHint: "/risk-consultation",
  },
  {
    id: "rwd-checkout-25",
    title: "25% Checkout Voucher",
    category: "Discounts",
    description:
      "Unique single-use 25% fee reduction valid on any $25K, $50K, $100K, or $200K Prime evaluation.",
    costPoints: 1_800,
    valueBadge: "25% OFF",
    checkoutHint: "/checkout",
  },
  {
    id: "rwd-checkout-15",
    title: "15% VIP Checkout Voucher",
    category: "Discounts",
    description:
      "Unique single-use 15% discount code synced straight into your Promo Wallet and checkout.",
    costPoints: 1_100,
    valueBadge: "15% OFF",
    checkoutHint: "/checkout",
  },
];

const CATEGORIES: RewardCategory[] = [
  "ALL",
  "Account Grants",
  "Funded Boosts",
  "Discounts",
  "Coaching & Desk",
];

export function RewardsCatalogPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const [category, setCategory] = useState<RewardCategory>("ALL");
  const [pendingRedeem, setPendingRedeem] = useState<CatalogReward | null>(null);

  const visibleRewards = useMemo(
    () =>
      category === "ALL"
        ? REWARDS_CATALOG
        : REWARDS_CATALOG.filter((item) => item.category === category),
    [category],
  );

  const redemptions = store.rewardRedemptions ?? [];

  const confirmRedeem = () => {
    if (!pendingRedeem) return;
    const item = pendingRedeem;
    setPendingRedeem(null);

    const res = redeemLoyaltyReward(item.id, item.costPoints, undefined, item.title);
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
      description: `Unique single-use code ${res.code} generated and added to your Promo Wallet.`,
    });
  };

  const copyCode = (code: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(code).catch(() => {});
    }
    toast({ title: `Voucher code ${code} copied` });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Rewards & Voucher Catalog"
        description="Convert earned loyalty points into free challenges, reset tokens, profit split boosters, and unique single-use vouchers."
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

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiMetricCard
          label="Redeemable Points"
          value={`${store.loyaltyPoints.toLocaleString()} pts`}
          hint={`Account holder: ${store.profile.fullName}`}
          tone="positive"
          icon={<Sparkles className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Catalog Rewards"
          value={String(REWARDS_CATALOG.length)}
          hint="Grants, funded boosts, discounts & desk coaching"
          icon={<Gift className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="My Redeemed Vouchers"
          value={String(redemptions.length)}
          hint="Unique single-use codes synced to /checkout"
          icon={<Ticket className="h-4 w-4" />}
        />
      </div>

      {/* Category Filter Tabs */}
      <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/40 p-1">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              category === cat
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {cat === "ALL" ? `All Rewards (${REWARDS_CATALOG.length})` : cat}
          </button>
        ))}
      </div>

      {/* Rewards Grid */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {visibleRewards.map((item) => {
          const canAfford = store.loyaltyPoints >= item.costPoints;
          const latestRedemption = redemptions.find((r) => r.rewardId === item.id);

          return (
            <Card key={item.id} className="flex flex-col justify-between">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="outline" className="font-mono text-xs">
                    {item.costPoints.toLocaleString()} pts
                  </Badge>
                  <Badge variant="secondary" className="text-[10px] font-semibold text-primary">
                    {item.valueBadge}
                  </Badge>
                </div>
                <div className="pt-1 text-[11px] font-medium text-muted-foreground">
                  {item.category}
                </div>
                <CardTitle className="text-base leading-snug">{item.title}</CardTitle>
                <CardDescription className="text-xs leading-relaxed">
                  {item.description}
                </CardDescription>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                {latestRedemption ? (
                  <div className="flex items-center justify-between rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-emerald-700 dark:text-emerald-400">
                    <span className="inline-flex items-center gap-1 font-semibold">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Code: <code className="font-mono">{latestRedemption.code}</code>
                    </span>
                    <button
                      type="button"
                      onClick={() => copyCode(latestRedemption.code)}
                      className="rounded p-1 hover:bg-emerald-500/10"
                      aria-label="Copy redeemed code"
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                  </div>
                ) : (
                  <span>Generates a unique single-use code bound to {store.profile.traderId}.</span>
                )}
              </CardContent>
              <CardFooter className="flex gap-2">
                <Button
                  size="sm"
                  className="w-full"
                  disabled={!canAfford}
                  onClick={() => setPendingRedeem(item)}
                >
                  {canAfford
                    ? `Redeem for ${item.costPoints.toLocaleString()} pts`
                    : `Need ${(item.costPoints - store.loyaltyPoints).toLocaleString()} more pts`}
                </Button>
              </CardFooter>
            </Card>
          );
        })}
      </div>

      {/* My Redeemed Vouchers History */}
      <Card className="overflow-hidden">
        <CardHeader className="border-b bg-muted/20">
          <CardTitle className="flex items-center gap-2 text-base">
            <History className="h-4 w-4 text-primary" />
            My Redeemed Vouchers History
          </CardTitle>
          <CardDescription className="text-xs">
            Every single-use voucher minted from your loyalty points balance.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {redemptions.length === 0 ? (
            <div className="px-6 py-8 text-center text-xs text-muted-foreground">
              No vouchers redeemed yet. Select any reward above to generate a unique single-use checkout code.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/30">
                  <TableHead className="pl-6 text-[11px]">Date</TableHead>
                  <TableHead className="text-[11px]">Reward</TableHead>
                  <TableHead className="text-[11px]">Unique Code</TableHead>
                  <TableHead className="text-[11px]">Cost</TableHead>
                  <TableHead className="text-[11px]">Status</TableHead>
                  <TableHead className="pr-6 text-right text-[11px]">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {redemptions.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="pl-6 font-mono text-xs text-muted-foreground">
                      {r.redeemedAt}
                    </TableCell>
                    <TableCell className="text-xs font-medium text-foreground">
                      {r.title}
                    </TableCell>
                    <TableCell>
                      <button
                        type="button"
                        onClick={() => copyCode(r.code)}
                        className="inline-flex items-center gap-1.5 rounded bg-muted px-2 py-0.5 font-mono text-xs font-semibold text-foreground hover:text-primary"
                      >
                        {r.code}
                        <Copy className="h-3 w-3" />
                      </button>
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                      -{r.costPoints.toLocaleString()} pts
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-[10px] uppercase">
                        {r.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="pr-6 text-right">
                      <Button size="sm" variant="ghost" className="h-7 text-xs" asChild>
                        <Link href={`/checkout?promo=${encodeURIComponent(r.code)}`}>
                          Apply
                          <ArrowRight className="ml-1 h-3 w-3" />
                        </Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* AlertDialog Redemption Confirmation */}
      <AlertDialog
        open={pendingRedeem !== null}
        onOpenChange={(open) => {
          if (!open) setPendingRedeem(null);
        }}
      >
        <AlertDialogContent>
          {pendingRedeem ? (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>Confirm Loyalty Reward Redemption</AlertDialogTitle>
                <AlertDialogDescription>
                  Deduct{" "}
                  <strong className="font-mono text-foreground">
                    {pendingRedeem.costPoints.toLocaleString()} pts
                  </strong>{" "}
                  from your balance ({store.loyaltyPoints.toLocaleString()} pts available) to mint a
                  unique single-use voucher for{" "}
                  <strong className="text-foreground">{pendingRedeem.title}</strong>? Points
                  redemptions are final once the code is issued.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={confirmRedeem}>
                  Confirm &amp; Generate Code
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          ) : null}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
