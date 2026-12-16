"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowRight, Copy, Sparkles, Tag, Ticket } from "lucide-react";
import {
  getSharedPromosVersion,
  listSharedPromoCoupons,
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
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { useTraderStore } from "@/lib/trader-store";
import { KpiMetricCard, PageHeader } from "@/components/trader/shared";

export function PromoWalletPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const [query, setQuery] = useState("");
  const [sourceFilter, setSourceFilter] = useState<string>("ALL");

  const promosVersion = useSyncExternalStore(
    subscribeSharedPromos,
    getSharedPromosVersion,
    () => 0,
  );
  const sharedCoupons = promosVersion >= 0 ? listSharedPromoCoupons() : [];

  const activeCoupons = sharedCoupons.filter((c) => {
    if (!c.active) return false;
    if (sourceFilter !== "ALL" && c.source !== sourceFilter) return false;
    const q = query.trim().toLowerCase();
    if (q && !`${c.code} ${c.description} ${c.source}`.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });

  const bestDiscount = sharedCoupons
    .filter((c) => c.active)
    .reduce((max, c) => Math.max(max, c.discountPct), 0);

  const copyCode = (code: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(code).catch(() => {});
    }
    toast({ title: `Copied ${code}`, description: "Ready to paste at checkout." });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Promo Wallet & Active Coupons"
        description="Every campaign, reset, and partner coupon synced live with Apex Markets checkout."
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
          hint="Synced with Prop Admin & Checkout"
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
          hint="Redeemable for bonus discount codes"
          icon={<Tag className="h-4 w-4" />}
        />
      </div>

      <Card>
        <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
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
          <Input
            placeholder="Search promo code..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="sm:w-64"
          />
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {activeCoupons.map((c) => (
          <Card key={c.code} className="flex flex-col justify-between">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-2">
                <Badge variant="default" className="font-mono text-xs">
                  {c.discountPct}% OFF
                </Badge>
                <Badge variant="outline" className="text-[10px] uppercase">
                  {c.source}
                </Badge>
              </div>
              <CardTitle className="mt-2 font-mono text-lg tracking-wide">
                {c.code}
              </CardTitle>
              <CardDescription>{c.description}</CardDescription>
            </CardHeader>
            <CardContent className="text-xs text-muted-foreground">
              Redeemed {c.redemptions} times across Apex Markets evaluations.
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
        ))}
      </div>
    </div>
  );
}
