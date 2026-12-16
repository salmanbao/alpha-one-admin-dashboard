"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertCircle, ArrowRight, Sparkles } from "lucide-react";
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
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PageHeader } from "@/components/trader/shared";

export function PromoErrorPage() {
  const params = useSearchParams();
  const attemptedCode = params.get("code") || "EXPIRED50";

  const version = useSyncExternalStore(
    subscribeSharedPromos,
    getSharedPromosVersion,
    () => 0,
  );
  const validCodes = (version >= 0 ? listSharedPromoCoupons() : [])
    .filter((c) => c.active)
    .slice(0, 4);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Promo Code Not Eligible"
        description="The promotion code entered could not be applied. Choose one of the verified active Apex Markets offers below."
      />

      <Card className="border-destructive/40 bg-destructive/5">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base text-destructive">
            <AlertCircle className="h-5 w-5" />
            Code &ldquo;{attemptedCode}&rdquo; Is Invalid or Expired
          </CardTitle>
          <CardDescription>
            Codes are verified live against the Apex Markets shared campaign catalog.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button asChild>
            <Link href="/checkout">Return to Checkout</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/promos">Browse Promo Wallet</Link>
          </Button>
        </CardContent>
      </Card>

      <div className="space-y-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <Sparkles className="h-4 w-4 text-primary" />
          Verified Active Offers Ready to Apply
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {validCodes.map((c) => (
            <Card key={c.code}>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-base font-bold">{c.code}</span>
                  <Badge>{c.discountPct}% OFF</Badge>
                </div>
                <CardDescription>{c.description}</CardDescription>
              </CardHeader>
              <CardContent>
                <Button size="sm" asChild>
                  <Link href={`/checkout?promo=${encodeURIComponent(c.code)}`}>
                    Apply {c.code} at Checkout
                    <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                  </Link>
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
