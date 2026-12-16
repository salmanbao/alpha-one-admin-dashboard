"use client";

import { useMemo } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Award,
  BookOpen,
  CheckCircle2,
  Gift,
  History,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Trophy,
  Users,
  Wallet,
} from "lucide-react";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useTraderStore, type LoyaltyLedgerItem } from "@/lib/trader-store";
import { KpiMetricCard, PageHeader } from "@/components/trader/shared";

const LOYALTY_TIERS = [
  {
    name: "Bronze Desk",
    minPoints: 0,
    perk: "10% standing challenge discount + standard support SLA",
    code: "APEX10",
    actionLabel: "Apply APEX10",
    actionHref: "/checkout?promo=APEX10",
  },
  {
    name: "Silver Desk",
    minPoints: 1_500,
    perk: "12% recurring challenge discount + priority KYC review",
    code: "SILVER12",
    actionLabel: "Apply SILVER12",
    actionHref: "/checkout?promo=SILVER12",
  },
  {
    name: "Gold Desk",
    minPoints: 2_500,
    perk: "15% VIP discount + complimentary Risk Desk consultations",
    code: "GOLD15",
    actionLabel: "Book Risk Desk",
    actionHref: "/risk-consultation",
  },
  {
    name: "Platinum Institutional",
    minPoints: 5_000,
    perk: "20% reset protection + instant USDC settlement priority",
    code: "RESET20",
    actionLabel: "Review Instant Rails",
    actionHref: "/withdrawal-methods",
  },
];

const SEEDED_LEDGER: LoyaltyLedgerItem[] = [
  {
    id: "LP-SEED-04",
    at: "2026-11-15",
    delta: 600,
    reason: "First Verified Funded Payout Settled (PAY-4490)",
    refCode: "PAY-4490",
  },
  {
    id: "LP-SEED-03",
    at: "2026-11-04",
    delta: 300,
    reason: "Partner Referral Milestone — Attributed Challenge Purchase",
    refCode: "REF-8379",
  },
  {
    id: "LP-SEED-02",
    at: "2026-10-12",
    delta: 400,
    reason: "Passed Evaluation & Funded Activation (ACC-90210)",
    refCode: "ACC-90210",
  },
  {
    id: "LP-SEED-01",
    at: "2026-10-10",
    delta: 200,
    reason: "Identity & Biometric KYC Verification Completed",
    refCode: "KYC-VERIFIED",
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

  const activityLedger = useMemo(() => {
    const live = store.loyaltyLedger ?? [];
    return [...live, ...SEEDED_LEDGER];
  }, [store.loyaltyLedger]);

  const earnSchedule = useMemo(
    () => [
      {
        id: "earn-kyc",
        title: "Verify Identity (KYC + Liveness)",
        pointsLabel: "+200 pts",
        status: store.kyc.status === "verified" ? "Completed" : "Available",
        completed: store.kyc.status === "verified",
        href: "/verification",
        cta: store.kyc.status === "verified" ? "Verified" : "Verify Now",
        icon: ShieldCheck,
      },
      {
        id: "earn-eval",
        title: "Pass Evaluation Phase",
        pointsLabel: "+400 pts",
        status: store.accounts.some((a) => a.phase === "funded") ? "Earned (Repeatable)" : "In Progress",
        completed: store.accounts.some((a) => a.phase === "funded"),
        href: "/challenges",
        cta: "View Challenges",
        icon: Trophy,
      },
      {
        id: "earn-payout",
        title: "First Funded Payout Settlement",
        pointsLabel: "+600 pts",
        status: store.payouts.some((p) => p.status === "paid") ? "Earned" : "Eligible on Funded",
        completed: store.payouts.some((p) => p.status === "paid"),
        href: "/payouts",
        cta: "Payout Center",
        icon: Wallet,
      },
      {
        id: "earn-academy",
        title: "Pass Trading Academy Quiz",
        pointsLabel: "+150 pts / module",
        status: `${store.learningCompletedIds.length} completed`,
        completed: store.learningCompletedIds.length >= 6,
        href: "/learning-center",
        cta: "Open Academy",
        icon: BookOpen,
      },
      {
        id: "earn-referral",
        title: "Refer a Funded Trader",
        pointsLabel: "+300 pts / buyer",
        status: `${store.referralStats.referredTraders} attributed`,
        completed: store.referralStats.referredTraders > 0,
        href: "/referrals",
        cta: "Partner Hub",
        icon: Users,
      },
    ],
    [
      store.kyc.status,
      store.accounts,
      store.payouts,
      store.learningCompletedIds.length,
      store.referralStats.referredTraders,
    ],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Apex Markets Loyalty Program"
        description={`Earn loyalty points for completed trading milestones, payouts, referrals, and Academy quizzes — ${store.profile.fullName}.`}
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
          hint={`${activityLedger.length} ledger events recorded`}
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

      {/* Tier Progression */}
      <Card>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base">Tier Progression &amp; Active Perks</CardTitle>
            <CardDescription>
              {nextTier
                ? `${progressPct}% progress toward ${nextTier.name} (${nextTier.minPoints.toLocaleString()} pts)`
                : "You have unlocked our highest Platinum Institutional tier."}
            </CardDescription>
          </div>
          <Button size="sm" variant="outline" asChild>
            <Link href={currentTier.actionHref}>
              {currentTier.actionLabel}
              <ArrowUpRight className="ml-1.5 h-3.5 w-3.5" />
            </Link>
          </Button>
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
                  className={`flex flex-col justify-between rounded-xl border p-4 text-xs ${
                    isCurrent
                      ? "border-primary bg-primary/5"
                      : unlocked
                        ? "border-emerald-500/35 bg-emerald-500/[0.04]"
                        : "border-border bg-muted/20"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">{tier.name}</span>
                      {isCurrent ? (
                        <Badge>Current</Badge>
                      ) : unlocked ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      ) : null}
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-muted-foreground">
                      {tier.minPoints.toLocaleString()}+ pts · Code{" "}
                      <strong className="text-foreground">{tier.code}</strong>
                    </div>
                    <p className="mt-2 leading-relaxed text-muted-foreground">{tier.perk}</p>
                  </div>
                  {unlocked ? (
                    <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-border/50 pt-2.5">
                      <Button variant="link" size="sm" className="h-auto p-0 text-xs" asChild>
                        <Link href={`/checkout?promo=${tier.code}`}>Apply {tier.code} →</Link>
                      </Button>
                      {tier.actionHref !== `/checkout?promo=${tier.code}` ? (
                        <Button variant="link" size="sm" className="h-auto p-0 text-xs text-muted-foreground" asChild>
                          <Link href={tier.actionHref}>{tier.actionLabel}</Link>
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Ways to Earn + Points Activity Ledger */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Sparkles className="h-4 w-4 text-primary" />
              Ways to Earn Points
            </CardTitle>
            <CardDescription className="text-xs">
              Complete verified desk milestones to accelerate tier status and unlock free challenges.
            </CardDescription>
          </CardHeader>
          <CardContent className="divide-y divide-border/60 p-0">
            {earnSchedule.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 px-5 py-3.5 text-xs"
                >
                  <div className="flex items-start gap-2.5">
                    <div className="mt-0.5 rounded-md bg-muted p-1.5 text-primary">
                      <Icon className="h-3.5 w-3.5" />
                    </div>
                    <div>
                      <div className="font-semibold text-foreground">{item.title}</div>
                      <div className="mt-0.5 flex items-center gap-2 text-[11px] text-muted-foreground">
                        <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                          {item.pointsLabel}
                        </span>
                        <span>·</span>
                        <span>{item.status}</span>
                      </div>
                    </div>
                  </div>
                  <Button variant="outline" size="sm" className="h-7 shrink-0 text-xs" asChild>
                    <Link href={item.href}>{item.cta}</Link>
                  </Button>
                </div>
              );
            })}
          </CardContent>
        </Card>

        <Card className="overflow-hidden lg:col-span-7">
          <CardHeader className="border-b bg-muted/20">
            <CardTitle className="flex items-center gap-2 text-base">
              <History className="h-4 w-4 text-primary" />
              Points Activity Ledger
            </CardTitle>
            <CardDescription className="text-xs">
              Audited log of every loyalty credit earned and reward voucher redeemed.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/30">
                  <TableHead className="pl-5 text-[11px]">Date</TableHead>
                  <TableHead className="text-[11px]">Activity</TableHead>
                  <TableHead className="text-[11px]">Reference</TableHead>
                  <TableHead className="pr-5 text-right text-[11px]">Points</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {activityLedger.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell className="pl-5 font-mono text-xs text-muted-foreground tabular-nums">
                      {entry.at}
                    </TableCell>
                    <TableCell className="text-xs font-medium text-foreground">
                      {entry.reason}
                    </TableCell>
                    <TableCell className="font-mono text-[11px] text-muted-foreground">
                      {entry.refCode ?? "—"}
                    </TableCell>
                    <TableCell
                      className={`pr-5 text-right font-mono text-xs font-semibold tabular-nums ${
                        entry.delta >= 0
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "text-amber-700 dark:text-amber-400"
                      }`}
                    >
                      {entry.delta >= 0 ? "+" : ""}
                      {entry.delta.toLocaleString()} pts
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
