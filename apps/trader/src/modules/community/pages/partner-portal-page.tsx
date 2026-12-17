"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  FileCheck2,
  GitBranch,
  Globe,
  Link2,
  MousePointerClick,
  Plus,
  Send,
  Tag,
  TrendingUp,
  Wallet,
  Webhook,
} from "lucide-react";
import { emitLifecycle } from "@pfaas/lifecycle";
import {
  listSharedPromoCoupons,
  publishCrossAppEvent,
  upsertSharedPromoCoupon,
  type SharedPromoCoupon,
} from "@pfaas/platform-core";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { formatUsd } from "@/components/trader/shared";
import { useTraderStore } from "@/lib/trader-store";

interface PostbackLogEntry {
  id: string;
  at: string;
  endpoint: string;
  httpStatus: number;
  latencyMs: number;
  payloadSummary: string;
}

const SUB_AFFILIATES = [
  {
    id: "SUB-IB-401",
    name: "London FX Academy",
    handle: "@londonfx",
    tier: "Tier 1 · 15%",
    overridePct: 5,
    referredTraders: 84,
    fundedCount: 29,
    monthlyVolumeUsd: 68_400,
    overrideEarnedUsd: 3_420,
    status: "active",
  },
  {
    id: "SUB-IB-409",
    name: "Nordic Futures Lab",
    handle: "@nordicfutures",
    tier: "Tier 1 · 12%",
    overridePct: 5,
    referredTraders: 51,
    fundedCount: 16,
    monthlyVolumeUsd: 42_150,
    overrideEarnedUsd: 2_107.5,
    status: "active",
  },
  {
    id: "SUB-IB-418",
    name: "Alpha Tape Collective",
    handle: "@alphatape",
    tier: "Tier 1 · 10%",
    overridePct: 4,
    referredTraders: 32,
    fundedCount: 11,
    monthlyVolumeUsd: 27_900,
    overrideEarnedUsd: 1_116,
    status: "active",
  },
];

const FUNNEL_STAGES = [
  { label: "Tracked Clicks", count: 14_820, rate: "100%", barPct: 100 },
  { label: "Portal Signups", count: 2_371, rate: "16.0%", barPct: 68 },
  { label: "Challenge Checkouts", count: 684, rate: "28.8%", barPct: 42 },
  { label: "Verified Funded Traders", count: 142, rate: "20.8%", barPct: 22 },
];

export function PartnerPortalPage() {
  const store = useTraderStore();
  const { toast } = useToast();

  const partnerId = "IB-APEX-774";
  const baseDomain = "https://apexmarkets.io/ref/alex-ib";

  // UTM Link Generator
  const [utmSource, setUtmSource] = useState("youtube");
  const [utmMedium, setUtmMedium] = useState("video");
  const [utmCampaign, setUtmCampaign] = useState("q4-futures-launch");
  const [landingPath, setLandingPath] = useState("/checkout");

  // Vanity Promo Code Builder
  const [coupons, setCoupons] = useState<SharedPromoCoupon[]>(() =>
    listSharedPromoCoupons().filter((c) => c.source === "affiliate" || c.code.startsWith("APEX")),
  );
  const [newCode, setNewCode] = useState("ALEX15");
  const [newDiscountPct, setNewDiscountPct] = useState("15");

  // S2S Postback Webhook
  const [postbackUrl, setPostbackUrl] = useState(
    "https://track.partner-desk.io/postback?cid={click_id}&order={order_id}&payout={commission}&status={event}",
  );
  const [postbackEvent, setPostbackEvent] = useState<"conversion" | "funded" | "rebill">(
    "conversion",
  );
  const [postbackLogs, setPostbackLogs] = useState<PostbackLogEntry[]>([
    {
      id: "PB-9912",
      at: "2026-12-16 14:22:18 UTC",
      endpoint: "https://track.partner-desk.io/postback?cid=clk_8f2a&order=ORD-4491&payout=89.85&status=conversion",
      httpStatus: 200,
      latencyMs: 114,
      payloadSummary: "cid=clk_8f2a · $599 2-Step 100K · 15% rev-share",
    },
  ]);

  // Tax & Commission Withdrawal
  const [taxFormStatus, setTaxFormStatus] = useState<"W-8BEN-E Verified" | "W-9 Pending Review">(
    "W-8BEN-E Verified",
  );
  const [pendingCommissionUsd, setPendingCommissionUsd] = useState(11_840.5);
  const [lifetimePaidUsd, setLifetimePaidUsd] = useState(64_920);
  const [withdrawAmount, setWithdrawAmount] = useState("5000");
  const [withdrawRail, setWithdrawRail] = useState("Riseworks (IB Wire)");

  const generatedUtmUrl = useMemo(() => {
    const params = new URLSearchParams({
      ref: partnerId,
      utm_source: utmSource.trim() || "direct",
      utm_medium: utmMedium.trim() || "referral",
      utm_campaign: utmCampaign.trim() || "evergreen",
      to: landingPath,
    });
    return `${baseDomain}?${params.toString()}`;
  }, [landingPath, utmCampaign, utmMedium, utmSource]);

  const copyText = (label: string, val: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(val).catch(() => {});
    }
    toast({ title: `${label} copied`, description: val });
  };

  const handleCreateVanityCoupon = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
    const pct = Math.min(25, Math.max(5, Number(newDiscountPct) || 10));
    if (clean.length < 4) {
      toast({
        title: "Code too short",
        description: "Vanity promo codes must be at least 4 alphanumeric characters.",
        variant: "destructive",
      });
      return;
    }
    const saved = upsertSharedPromoCoupon({
      code: clean,
      discountPct: pct,
      source: "affiliate",
      description: `${pct}% Partner IB vanity code (${partnerId})`,
      affiliateCode: partnerId,
      active: true,
      maxRedemptions: 500,
    });
    setCoupons((prev) => [saved, ...prev.filter((c) => c.code !== saved.code)]);
    emitLifecycle({
      entity: { kind: "coupon", id: saved.code },
      name: "coupon.redeemed",
      actor: "trader",
      payload: {
        partnerId,
        code: saved.code,
        discountPct: saved.discountPct,
        action: "vanity-published",
      },
      key: `vanity:${saved.code}`,
    });
    toast({
      title: `Vanity Code ${saved.code} Live`,
      description: `${saved.discountPct}% off now active on /checkout and synced to Prop Firm Admin.`,
    });
  };

  const handleTestFirePostback = () => {
    const sampleClick = `clk_${Math.random().toString(36).slice(2, 8)}`;
    const sampleOrder = `ORD-${Math.floor(1000 + Math.random() * 9000)}`;
    const resolved = postbackUrl
      .replace("{click_id}", sampleClick)
      .replace("{order_id}", sampleOrder)
      .replace("{commission}", "89.85")
      .replace("{event}", postbackEvent);
    const entry: PostbackLogEntry = {
      id: `PB-${Date.now().toString(36).toUpperCase().slice(-4)}`,
      at: new Date().toISOString().replace("T", " ").slice(0, 19) + " UTC",
      endpoint: resolved,
      httpStatus: 200,
      latencyMs: 92 + Math.floor(Math.random() * 55),
      payloadSummary: `Simulated ${postbackEvent} · ${sampleOrder} · $89.85 commission`,
    };
    setPostbackLogs((prev) => [entry, ...prev].slice(0, 8));
    toast({
      title: "S2S Postback Delivered (HTTP 200)",
      description: `Test payload fired for ${sampleOrder} in ${entry.latencyMs}ms.`,
    });
  };

  const handleRequestCommissionPayout = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(withdrawAmount);
    if (!Number.isFinite(amt) || amt < 100 || amt > pendingCommissionUsd) {
      toast({
        title: "Invalid withdrawal amount",
        description: `Enter an amount between $100 and ${formatUsd(pendingCommissionUsd)}.`,
        variant: "destructive",
      });
      return;
    }
    setPendingCommissionUsd((v) => Number((v - amt).toFixed(2)));
    setLifetimePaidUsd((v) => Number((v + amt).toFixed(2)));
    const payoutId = `IB-PAY-${Date.now().toString(36).toUpperCase().slice(-4)}`;
    emitLifecycle({
      entity: { kind: "payout", id: payoutId },
      name: "payout.requested",
      actor: "trader",
      payload: {
        partnerId,
        amountUsd: amt,
        rail: withdrawRail,
        actorName: store.profile.fullName,
      },
      key: payoutId,
    });
    publishCrossAppEvent({
      type: "payout.requested",
      source: "trader",
      tenantId: "tenant-alpha",
      actor: store.profile.fullName,
      severity: "info",
      title: `IB Commission Payout · ${formatUsd(amt)}`,
      detail: `${partnerId} requested settlement via ${withdrawRail} (${taxFormStatus}).`,
      targetView: "affiliate-payouts",
    });
    toast({
      title: "IB Commission Withdrawal Submitted",
      description: `${formatUsd(amt)} queued via ${withdrawRail}. Synced to Prop Firm Admin Affiliate Desk.`,
    });
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Dedicated External Partner / IB Header Bar (Zero Trading Terminal Clutter) */}
      <header className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground font-mono text-sm font-bold">
              IB
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold tracking-tight">
                  Apex Markets · Partner &amp; IB Desk
                </span>
                <Badge variant="secondary" className="font-mono text-[10px]">
                  Platinum Tier · 15% + 5% Sub-IB
                </Badge>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Standalone Affiliate Portal · Partner ID{" "}
                <span className="font-mono font-medium text-foreground">{partnerId}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Badge variant="outline" className="hidden sm:inline-flex gap-1 text-[11px]">
              <FileCheck2 className="h-3 w-3 text-emerald-600" />
              {taxFormStatus}
            </Badge>
            <Button variant="outline" size="sm" asChild>
              <Link href="/referrals">
                <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
                Back to Trader Portal
              </Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {/* Partner Performance KPI Strip */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="border-border/80">
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Available Commission</span>
                <Wallet className="h-4 w-4 text-emerald-600" />
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {formatUsd(pendingCommissionUsd)}
              </div>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Cleared 14-day chargeback hold
              </p>
            </CardContent>
          </Card>

          <Card className="border-border/80">
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Lifetime Settled</span>
                <TrendingUp className="h-4 w-4 text-primary" />
              </div>
              <div className="mt-1 font-mono text-2xl font-bold tabular-nums">
                {formatUsd(lifetimePaidUsd)}
              </div>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Direct rev-share + Tier-2 overrides
              </p>
            </CardContent>
          </Card>

          <Card className="border-border/80">
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>30d Tracked Clicks</span>
                <MousePointerClick className="h-4 w-4 text-primary" />
              </div>
              <div className="mt-1 font-mono text-2xl font-bold tabular-nums">14,820</div>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                4.6% click-to-checkout conversion
              </p>
            </CardContent>
          </Card>

          <Card className="border-border/80">
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Active Sub-Affiliates</span>
                <GitBranch className="h-4 w-4 text-primary" />
              </div>
              <div className="mt-1 font-mono text-2xl font-bold tabular-nums">
                {SUB_AFFILIATES.length} IBs
              </div>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                $6,643.50/mo Tier-2 override yield
              </p>
            </CardContent>
          </Card>
        </div>

        <Tabs defaultValue="campaigns" className="space-y-4">
          <TabsList className="flex flex-wrap h-auto justify-start">
            <TabsTrigger value="campaigns">UTM &amp; Vanity Codes</TabsTrigger>
            <TabsTrigger value="funnel">Conversion Funnel &amp; Sub-IB Tree</TabsTrigger>
            <TabsTrigger value="postbacks">S2S Postback Webhooks</TabsTrigger>
            <TabsTrigger value="payouts">IB Payouts &amp; Tax Forms</TabsTrigger>
          </TabsList>

          {/* TAB 1: UTM LINK GENERATOR & VANITY PROMO CODES */}
          <TabsContent value="campaigns" className="grid gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-7">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Link2 className="h-4 w-4 text-primary" />
                  UTM Campaign Link Generator
                </CardTitle>
                <CardDescription>
                  Build attributed deep links with 60-day first-party cookie persistence across evaluation checkouts.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="utm-source" className="text-xs">utm_source</Label>
                    <Input
                      id="utm-source"
                      value={utmSource}
                      onChange={(e) => setUtmSource(e.target.value)}
                      className="h-9 font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="utm-medium" className="text-xs">utm_medium</Label>
                    <Input
                      id="utm-medium"
                      value={utmMedium}
                      onChange={(e) => setUtmMedium(e.target.value)}
                      className="h-9 font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="utm-campaign" className="text-xs">utm_campaign</Label>
                    <Input
                      id="utm-campaign"
                      value={utmCampaign}
                      onChange={(e) => setUtmCampaign(e.target.value)}
                      className="h-9 font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Landing Destination</Label>
                    <Select value={landingPath} onValueChange={setLandingPath}>
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="/checkout">Challenge Checkout (/checkout)</SelectItem>
                        <SelectItem value="/futures-hub">Futures Prop Hub (/futures-hub)</SelectItem>
                        <SelectItem value="/signup">Trader Registration (/signup)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="rounded-lg border border-border bg-muted/30 p-3">
                  <div className="text-[11px] font-medium text-muted-foreground">
                    Generated Attributed Partner URL
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <code className="flex-1 break-all rounded bg-background px-2.5 py-2 font-mono text-[11px] text-foreground border border-border/70">
                      {generatedUtmUrl}
                    </code>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => copyText("Partner UTM Link", generatedUtmUrl)}
                    >
                      <Copy className="mr-1.5 h-3.5 w-3.5" />
                      Copy
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Tag className="h-4 w-4 text-primary" />
                  Vanity Promo Code Builder
                </CardTitle>
                <CardDescription>
                  Publish custom checkout coupon codes linked to your IB attribution wallet.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <form onSubmit={handleCreateVanityCoupon} className="space-y-3">
                  <div className="grid grid-cols-3 gap-2">
                    <div className="col-span-2 space-y-1">
                      <Label htmlFor="vanity-code" className="text-xs">Vanity Code</Label>
                      <Input
                        id="vanity-code"
                        value={newCode}
                        onChange={(e) => setNewCode(e.target.value.toUpperCase())}
                        placeholder="e.g. MACRO15"
                        className="h-9 font-mono text-xs uppercase"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="vanity-pct" className="text-xs">Discount %</Label>
                      <Input
                        id="vanity-pct"
                        type="number"
                        min={5}
                        max={25}
                        value={newDiscountPct}
                        onChange={(e) => setNewDiscountPct(e.target.value)}
                        className="h-9 font-mono text-xs"
                      />
                    </div>
                  </div>
                  <Button type="submit" size="sm" className="w-full">
                    <Plus className="mr-1.5 h-3.5 w-3.5" />
                    Publish Live Vanity Code
                  </Button>
                </form>

                <div className="space-y-2 border-t border-border pt-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Active Partner Coupons ({coupons.length})
                  </div>
                  <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                    {coupons.map((c) => (
                      <div
                        key={c.code}
                        className="flex items-center justify-between rounded-md border border-border/80 bg-muted/20 px-2.5 py-2 text-xs"
                      >
                        <div>
                          <span className="font-mono font-bold text-foreground">{c.code}</span>
                          <span className="ml-2 text-[11px] text-muted-foreground">
                            {c.discountPct}% off · {c.redemptions} uses
                          </span>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-[11px]"
                          onClick={() => copyText(`Coupon ${c.code}`, c.code)}
                        >
                          <Copy className="h-3 w-3" />
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 2: CONVERSION FUNNEL & MULTI-TIER SUB-AFFILIATE TREE */}
          <TabsContent value="funnel" className="grid gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle className="text-base">Click → Funded Conversion Funnel</CardTitle>
                <CardDescription>Last 30 days attributed across all active UTM links &amp; vanity codes.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {FUNNEL_STAGES.map((stage) => (
                  <div key={stage.label} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-foreground">{stage.label}</span>
                      <span className="font-mono font-semibold tabular-nums">
                        {stage.count.toLocaleString()}{" "}
                        <span className="text-muted-foreground">({stage.rate})</span>
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-primary transition-all"
                        style={{ width: `${stage.barPct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card className="lg:col-span-7">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <GitBranch className="h-4 w-4 text-primary" />
                  Multi-Tier Sub-Affiliate Override Tree
                </CardTitle>
                <CardDescription>
                  Earn automatic 4%–5% Tier-2 overrides on challenge volume brought in by partners you recruit.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-y border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="px-4 py-2.5">Sub-Partner</th>
                        <th className="px-4 py-2.5">Direct Tier</th>
                        <th className="px-4 py-2.5 text-right">Referred / Funded</th>
                        <th className="px-4 py-2.5 text-right">30d Volume</th>
                        <th className="px-4 py-2.5 text-right">Your Override</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {SUB_AFFILIATES.map((sub) => (
                        <tr key={sub.id} className="hover:bg-muted/20">
                          <td className="px-4 py-3">
                            <div className="font-semibold text-foreground">{sub.name}</div>
                            <div className="font-mono text-[10.5px] text-muted-foreground">
                              {sub.id} · {sub.handle}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant="outline" className="font-mono text-[10px]">
                              {sub.tier}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums">
                            {sub.referredTraders} /{" "}
                            <span className="text-emerald-600 dark:text-emerald-400">
                              {sub.fundedCount}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums">
                            {formatUsd(sub.monthlyVolumeUsd)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                            +{formatUsd(sub.overrideEarnedUsd)} ({sub.overridePct}%)
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 3: S2S POSTBACK WEBHOOKS */}
          <TabsContent value="postbacks" className="grid gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-6">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Webhook className="h-4 w-4 text-primary" />
                  Server-to-Server (S2S) Conversion Postback
                </CardTitle>
                <CardDescription>
                  Fire real-time HTTP GET callbacks to Voluum, RedTrack, Everflow, or custom attribution servers.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="postback-url" className="text-xs">Postback Endpoint Template</Label>
                  <Input
                    id="postback-url"
                    value={postbackUrl}
                    onChange={(e) => setPostbackUrl(e.target.value)}
                    className="h-9 font-mono text-xs"
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Macros: <code>{"{click_id}"}</code>, <code>{"{order_id}"}</code>,{" "}
                    <code>{"{commission}"}</code>, <code>{"{event}"}</code>
                  </p>
                </div>

                <div className="flex flex-wrap items-end gap-2">
                  <div className="flex-1 min-w-[160px] space-y-1">
                    <Label className="text-xs">Trigger Event</Label>
                    <Select
                      value={postbackEvent}
                      onValueChange={(v) => setPostbackEvent(v as "conversion" | "funded" | "rebill")}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="conversion">Challenge Purchase (conversion)</SelectItem>
                        <SelectItem value="funded">Trader Funded Milestone (funded)</SelectItem>
                        <SelectItem value="rebill">Futures Monthly Renewal (rebill)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <Button type="button" onClick={handleTestFirePostback}>
                    <Send className="mr-1.5 h-3.5 w-3.5" />
                    Test Fire Postback
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card className="lg:col-span-6">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Globe className="h-4 w-4 text-primary" />
                  Recent Postback Delivery Log
                </CardTitle>
                <CardDescription>Live HTTP receipts from partner attribution callbacks.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {postbackLogs.map((log) => (
                  <div
                    key={log.id}
                    className="rounded-lg border border-border/80 bg-muted/20 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-foreground">{log.id}</span>
                      <div className="flex items-center gap-2">
                        <Badge variant="default" className="bg-emerald-600 text-[10px] font-mono">
                          HTTP {log.httpStatus}
                        </Badge>
                        <span className="font-mono text-[10.5px] text-muted-foreground">
                          {log.latencyMs}ms · {log.at}
                        </span>
                      </div>
                    </div>
                    <div className="mt-1 break-all font-mono text-[10.5px] text-muted-foreground">
                      {log.endpoint}
                    </div>
                    <div className="mt-1 text-[11px] text-foreground">{log.payloadSummary}</div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 4: IB COMMISSION PAYOUTS & TAX COMPLIANCE */}
          <TabsContent value="payouts" className="grid gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-6">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Wallet className="h-4 w-4 text-primary" />
                  Withdraw Cleared IB Commissions
                </CardTitle>
                <CardDescription>
                  Cleared commissions settle independently of trading payouts with zero trading-day restrictions.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleRequestCommissionPayout} className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label htmlFor="ib-withdraw-amt" className="text-xs">Amount (USD)</Label>
                      <Input
                        id="ib-withdraw-amt"
                        type="number"
                        min={100}
                        max={pendingCommissionUsd}
                        step="0.01"
                        value={withdrawAmount}
                        onChange={(e) => setWithdrawAmount(e.target.value)}
                        className="h-9 font-mono text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Settlement Rail</Label>
                      <Select value={withdrawRail} onValueChange={setWithdrawRail}>
                        <SelectTrigger className="h-9 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Riseworks (IB Wire)">Riseworks (IB Wire)</SelectItem>
                          <SelectItem value="USDC (ERC-20 Treasury)">USDC (ERC-20 Treasury)</SelectItem>
                          <SelectItem value="SEPA Corporate Transfer">SEPA Corporate Transfer</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <Button type="submit" className="w-full">
                    Submit IB Commission Withdrawal
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card className="lg:col-span-6">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <FileCheck2 className="h-4 w-4 text-emerald-600" />
                  Partner Tax &amp; Entity Compliance
                </CardTitle>
                <CardDescription>
                  Required corporate W-8BEN-E or US W-9 documentation for commercial IB invoices.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <div className="flex items-center justify-between rounded-lg border border-emerald-500/35 bg-emerald-500/5 p-3">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    <div>
                      <div className="font-semibold text-foreground">{taxFormStatus}</div>
                      <div className="text-[11px] text-muted-foreground">
                        Entity: Rivera Capital Media Ltd · Zero backup withholding applied
                      </div>
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const next =
                        taxFormStatus === "W-8BEN-E Verified"
                          ? "W-9 Pending Review"
                          : "W-8BEN-E Verified";
                      setTaxFormStatus(next);
                      toast({ title: "Partner tax profile updated", description: next });
                    }}
                  >
                    Switch Form
                  </Button>
                </div>
                <p className="text-muted-foreground">
                  Monthly self-billed VAT/commission statements are archived automatically on the 1st of every month for accounting reconciliation.
                </p>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
