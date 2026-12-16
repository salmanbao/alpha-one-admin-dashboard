"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowUpRight,
  Award,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Gift,
  Lock,
  Package,
  Sparkles,
  Trophy,
  Users,
} from "lucide-react";
import { PARTNER_TIERS, resolvePartnerTier } from "@pfaas/platform-core";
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
import { KpiMetricCard, PageHeader, formatUsd } from "@/components/trader/shared";
import { useToast } from "@/hooks/use-toast";
import { useTraderStore } from "@/lib/trader-store";

interface PartnerMilestone {
  id: string;
  threshold: number;
  title: string;
  rewardValueLabel: string;
  description: string;
  voucherPrefix: string;
  checkoutPlan?: string;
  perks: string[];
}

const PARTNER_MILESTONES: PartnerMilestone[] = [
  {
    id: "ms-10",
    threshold: 10,
    title: "Free $25K 2-Step Evaluation Voucher",
    rewardValueLabel: "$199 Value",
    description:
      "Awarded when 10 attributed traders complete their first challenge enrollment or funding.",
    voucherPrefix: "PARTNER-25K",
    checkoutPlan: "eval-2step-25k",
    perks: [
      "100% fee waiver on $25K 2-Step Classic",
      "Transferable to your community as a giveaway",
      "Unlocks 12% Silver Partner commission tier",
    ],
  },
  {
    id: "ms-25",
    threshold: 25,
    title: "Free $100K 2-Step Pro Account + VIP Merch Box",
    rewardValueLabel: "$529 + Merch",
    description:
      "Hit 25 attributed referrals to unlock a complimentary $100K Pro evaluation plus the Apex Markets VIP Founder Box.",
    voucherPrefix: "PARTNER-100K",
    checkoutPlan: "eval-2step-100k",
    perks: [
      "Complimentary $100K 2-Step Pro evaluation",
      "Apex Markets matte desk mat, hoodie & titanium water bottle",
      "Custom co-branded landing page & 15% recurring share",
    ],
  },
  {
    id: "ms-50",
    threshold: 50,
    title: "Free $200K Prime Institutional + $1,000 Cash Bonus",
    rewardValueLabel: "$1,979 Value",
    description:
      "Institutional Partner milestone: complimentary $200K Prime account, $1,000 cash bonus, and dedicated partner manager.",
    voucherPrefix: "PARTNER-200K",
    checkoutPlan: "eval-2step-200k",
    perks: [
      "Complimentary $200K Prime Institutional challenge",
      "$1,000 direct cash bonus credited to your payout wallet",
      "20% lifetime recurring commission + weekly payouts",
    ],
  },
];

const MEDIA_KIT_ASSETS = [
  {
    id: "asset-logos",
    title: "Official Logo Suite (SVG & PNG)",
    format: "SVG / Transparent PNG · Dark & Light",
    size: "2.4 MB",
    fileName: "apex-markets-partner-logos.txt",
    summary: "Horizontal wordmarks, monogram badges, and dark-surface lockups with clear-space guidelines.",
  },
  {
    id: "asset-banners",
    title: "YouTube, X & Discord Promo Banners",
    format: "1920x1080 · 1500x500 · 1080x1080",
    size: "8.1 MB",
    fileName: "apex-markets-social-banners.txt",
    summary: "High-converting payout proof templates, competition announcement cards, and thumbnail overlays.",
  },
  {
    id: "asset-deck",
    title: "Partner Commission & Rules Fact Sheet",
    format: "PDF Summary · Q4 2026 Edition",
    size: "1.2 MB",
    fileName: "apex-markets-partner-factsheet.txt",
    summary: "Verified spreads, drawdown rules, scaling plan numbers, and FTC affiliate disclosure copy.",
  },
];

export function ReferralRewardsPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const referred = store.referralStats.referredTraders;
  const tierStatus = useMemo(() => resolvePartnerTier(referred), [referred]);

  const [claimedVouchers, setClaimedVouchers] = useState<Record<string, string>>({});
  const [merchRequested, setMerchRequested] = useState(false);

  const unlockedCount = PARTNER_MILESTONES.filter((m) => referred >= m.threshold).length;
  const nextMilestone = PARTNER_MILESTONES.find((m) => referred < m.threshold) ?? null;

  const handleClaimMilestone = (milestone: PartnerMilestone) => {
    const code = `${milestone.voucherPrefix}-${store.profile.traderId.slice(-4)}`;
    setClaimedVouchers((prev) => ({ ...prev, [milestone.id]: code }));
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(code).catch(() => {});
    }
    toast({
      title: `Milestone voucher issued: ${code}`,
      description: `${milestone.title} unlocked and copied to clipboard.`,
    });
  };

  const handleCopyCode = (code: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(code).catch(() => {});
    }
    toast({ title: "Voucher code copied", description: code });
  };

  const handleDownloadAsset = (asset: (typeof MEDIA_KIT_ASSETS)[number]) => {
    const content = `Apex Markets Partner Media Kit — ${asset.title}\nPartner: ${store.profile.fullName} (${store.profile.referralCode})\nAttribution URL: https://trader.apexmarkets.io/?ref=${store.profile.referralCode}\nFormat: ${asset.format}\n\n${asset.summary}\n`;
    const blob = new Blob([content], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = asset.fileName;
    a.click();
    URL.revokeObjectURL(url);
    toast({
      title: `Downloaded ${asset.title}`,
      description: `Partner bundle saved (${asset.fileName}).`,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Affiliate Milestone Rewards & Partner Perks"
        description="Unlock complimentary funded evaluation vouchers, VIP desk merch, brand media assets, and institutional commission upgrades."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/referrals" className="whitespace-nowrap">
                <ArrowLeft className="mr-1.5 h-4 w-4" />
                Referral Dashboard
              </Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/checkout" className="whitespace-nowrap">
                Redeem at Checkout
                <ArrowUpRight className="ml-1.5 h-4 w-4" />
              </Link>
            </Button>
          </div>
        }
      />

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <KpiMetricCard
          label="Attributed Referrals"
          value={String(referred)}
          hint="Verified challenge buyers"
          icon={<Users className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Milestones Unlocked"
          value={`${unlockedCount} / ${PARTNER_MILESTONES.length}`}
          hint={
            nextMilestone
              ? `${nextMilestone.threshold - referred} more to ${nextMilestone.title.split(" ")[1]} tier`
              : "All partner milestones achieved"
          }
          tone="positive"
          icon={<Trophy className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Active Commission Rate"
          value={`${tierStatus.currentTier.ratePct}%`}
          hint={`${tierStatus.currentTier.label} · ${tierStatus.currentTier.payoutSla}`}
          tone="positive"
          icon={<Award className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Lifetime Partner Yield"
          value={formatUsd(store.referralStats.earnedCommissionUsd)}
          hint={`Code ${store.profile.referralCode}`}
          icon={<Gift className="h-4 w-4" />}
        />
      </div>

      {/* Evaluation Voucher Milestones (10 / 25 / 50) */}
      <div className="grid gap-4 lg:grid-cols-3">
        {PARTNER_MILESTONES.map((ms) => {
          const unlocked = referred >= ms.threshold;
          const pct = Math.min(100, Math.round((referred / ms.threshold) * 100));
          const claimedCode = claimedVouchers[ms.id];

          return (
            <Card
              key={ms.id}
              className={`flex flex-col justify-between ${
                unlocked ? "border-emerald-500/40 bg-emerald-500/[0.03]" : "border-border/85"
              }`}
            >
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <Badge
                    variant={unlocked ? "secondary" : "outline"}
                    className={
                      unlocked
                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                        : ""
                    }
                  >
                    {ms.threshold} Referrals Milestone
                  </Badge>
                  <span className="font-mono text-xs font-semibold text-primary">
                    {ms.rewardValueLabel}
                  </span>
                </div>
                <CardTitle className="mt-2 text-base leading-snug">{ms.title}</CardTitle>
                <CardDescription className="text-xs">{ms.description}</CardDescription>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">Progress</span>
                    <span className="font-mono font-semibold tabular-nums">
                      {Math.min(referred, ms.threshold)} / {ms.threshold} ({pct}%)
                    </span>
                  </div>
                  <Progress value={pct} className="h-2" />
                </div>

                <ul className="space-y-1.5 text-xs text-muted-foreground">
                  {ms.perks.map((perk) => (
                    <li key={perk} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span>{perk}</span>
                    </li>
                  ))}
                </ul>

                {claimedCode ? (
                  <div className="space-y-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                        Voucher Issued
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyCode(claimedCode)}
                        className="inline-flex items-center gap-1 font-mono font-bold text-foreground hover:text-primary"
                      >
                        {claimedCode}
                        <Copy className="h-3 w-3" />
                      </button>
                    </div>
                    {ms.checkoutPlan ? (
                      <Button size="sm" variant="outline" asChild className="h-7 w-full text-xs">
                        <Link href={`/checkout?plan=${ms.checkoutPlan}&promo=${claimedCode}`}>
                          Apply Voucher at Checkout
                        </Link>
                      </Button>
                    ) : null}
                  </div>
                ) : unlocked ? (
                  <Button size="sm" className="w-full" onClick={() => handleClaimMilestone(ms)}>
                    <Sparkles className="mr-1.5 h-3.5 w-3.5" />
                    Claim Free Account Voucher
                  </Button>
                ) : (
                  <Button size="sm" variant="outline" disabled className="w-full">
                    <Lock className="mr-1.5 h-3.5 w-3.5" />
                    {ms.threshold - referred} More Referrals Needed
                  </Button>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* VIP Merch & Brand Media Kit Split */}
      <div className="grid gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Package className="h-4 w-4 text-primary" />
              VIP Partner Merch &amp; Desk Swag
            </CardTitle>
            <CardDescription className="text-xs">
              Physical institutional welcome kit shipped worldwide upon reaching 25 funded referrals.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="rounded-xl border border-border/80 bg-muted/25 p-4 space-y-2">
              <div className="font-semibold text-foreground">Apex Markets Founder Box Contents</div>
              <ul className="space-y-1.5 text-muted-foreground">
                <li>• Heavyweight Embroidered Prop Desk Hoodie (S–XXL)</li>
                <li>• Stitched 900x400mm Matte Black Trading Desk Mat</li>
                <li>• Laser-Engraved Partner Trophy Plaque (50+ Referrals)</li>
                <li>• Insulated Matte Titanium Desk Tumbler</li>
              </ul>
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">Eligibility (25 referrals)</span>
              <span className="font-mono font-semibold tabular-nums">
                {referred} / 25
              </span>
            </div>
            <Progress value={Math.min(100, (referred / 25) * 100)} className="h-2" />

            <Button
              size="sm"
              variant={referred >= 25 ? "default" : "outline"}
              disabled={referred < 25 || merchRequested}
              className="w-full"
              onClick={() => {
                setMerchRequested(true);
                toast({
                  title: "VIP Merch Pack requested",
                  description: `Shipping confirmation sent to ${store.profile.email}.`,
                });
              }}
            >
              {merchRequested
                ? "Merch Shipment Queued"
                : referred >= 25
                  ? "Request VIP Merch Box"
                  : `Unlock at 25 Referrals (${25 - referred} remaining)`}
            </Button>
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileText className="h-4 w-4 text-primary" />
              Downloadable Partner Media Kit
            </CardTitle>
            <CardDescription className="text-xs">
              Pre-approved logos, payout graphic templates, and compliance copy for YouTube, X, and Discord.
            </CardDescription>
          </CardHeader>
          <CardContent className="divide-y divide-border/70 p-0">
            {MEDIA_KIT_ASSETS.map((asset) => (
              <div
                key={asset.id}
                className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-foreground">{asset.title}</span>
                    <Badge variant="outline" className="font-mono text-[10px]">
                      {asset.size}
                    </Badge>
                  </div>
                  <div className="text-[11px] font-mono text-muted-foreground">{asset.format}</div>
                  <p className="text-xs text-muted-foreground">{asset.summary}</p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="shrink-0 whitespace-nowrap"
                  onClick={() => handleDownloadAsset(asset)}
                >
                  <Download className="mr-1.5 h-3.5 w-3.5" />
                  Download
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Partner Commission & Bonus Schedule */}
      <Card className="overflow-hidden">
        <CardHeader className="border-b bg-muted/20">
          <CardTitle className="text-base">Official Partner Commission &amp; Bonus Schedule</CardTitle>
          <CardDescription className="text-xs">
            Recurring commission applies to first challenge purchases and subsequent evaluation resets (14-day refund hold applies).
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/30">
                <TableHead className="pl-6 text-[11px]">Partner Tier</TableHead>
                <TableHead className="text-[11px]">Qualification</TableHead>
                <TableHead className="text-[11px]">Recurring Rate</TableHead>
                <TableHead className="text-[11px]">Payout SLA</TableHead>
                <TableHead className="pr-6 text-right text-[11px]">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {PARTNER_TIERS.map((tier) => {
                const isCurrent = tier.id === tierStatus.currentTier.id;
                const isUnlocked = referred >= tier.minReferrals;
                return (
                  <TableRow
                    key={tier.id}
                    className={isCurrent ? "bg-emerald-500/[0.05] font-medium" : ""}
                  >
                    <TableCell className="pl-6 text-xs font-semibold text-foreground">
                      {tier.label}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {tier.minReferrals}+ attributed traders
                    </TableCell>
                    <TableCell className="font-mono text-sm font-bold text-emerald-700 dark:text-emerald-400">
                      {tier.ratePct}%
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{tier.payoutSla}</TableCell>
                    <TableCell className="pr-6 text-right">
                      {isCurrent ? (
                        <Badge variant="secondary" className="text-[10px] text-primary">
                          Current Tier
                        </Badge>
                      ) : isUnlocked ? (
                        <Badge variant="outline" className="text-[10px] text-emerald-700 dark:text-emerald-400">
                          Cleared
                        </Badge>
                      ) : (
                        <span className="font-mono text-[11px] text-muted-foreground">
                          {tier.minReferrals - referred} more
                        </span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
