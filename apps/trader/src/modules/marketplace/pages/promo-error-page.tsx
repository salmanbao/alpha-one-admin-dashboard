"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  SearchCheck,
  Sparkles,
  Tag,
} from "lucide-react";
import {
  findSharedPromoCoupon,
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
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/trader/shared";
import { useTraderStore } from "@/lib/trader-store";

type PromoErrorReason =
  | "expired"
  | "usage_cap_reached"
  | "plan_ineligible"
  | "first_order_only"
  | "min_spend_not_met"
  | "invalid";

const REASON_DETAILS: Record<
  PromoErrorReason,
  { badge: string; headline: string; explanation: string; guidance: string }
> = {
  expired: {
    badge: "Campaign Expired",
    headline: "This promotional window has closed",
    explanation:
      "The promo code you entered belonged to a time-limited campaign whose validity window has ended.",
    guidance:
      "Select one of the verified active offers below or test another partner code.",
  },
  usage_cap_reached: {
    badge: "Redemption Limit Reached",
    headline: "Maximum redemptions exhausted",
    explanation:
      "This promotion had a fixed allocation cap and all available redemptions have already been claimed.",
    guidance:
      "Use an active firm-wide or VIP loyalty code below to receive an immediate discount.",
  },
  plan_ineligible: {
    badge: "Program Ineligible",
    headline: "Not valid for the selected challenge tier",
    explanation:
      "This code is restricted to specific evaluation models (e.g., 2-Step Evaluation or Breached Account Resets) and cannot be applied to your current plan selection.",
    guidance:
      "Return to checkout to switch your tier or choose a universal discount code below.",
  },
  first_order_only: {
    badge: "New Traders Only",
    headline: "Restricted to first-time challenge enrollments",
    explanation:
      "Welcome campaign codes can only be redeemed on a trader profile's initial order. Your account already has prior enrollment history.",
    guidance:
      "Apply a returning trader loyalty code (such as VIP15 or APEX10) instead.",
  },
  min_spend_not_met: {
    badge: "Minimum Spend Required",
    headline: "Order subtotal below promo threshold",
    explanation:
      "This discount requires a higher minimum checkout value before add-ons and payment surcharges.",
    guidance:
      "Upgrade to a higher capital tier at checkout or pick a no-minimum code below.",
  },
  invalid: {
    badge: "Code Not Found",
    headline: "Code not recognized in active campaign catalog",
    explanation:
      "We could not match this code to an active firm promotion or verified IB/affiliate partner coupon.",
    guidance:
      "Double-check the spelling (codes are case-insensitive) or choose an active offer below.",
  },
};

function resolveReason(raw: string | null): PromoErrorReason {
  switch (raw) {
    case "expired":
    case "usage_cap_reached":
    case "plan_ineligible":
    case "first_order_only":
    case "min_spend_not_met":
      return raw;
    default:
      return "invalid";
  }
}

function buildCheckoutHref(opts: {
  plan?: string | null;
  ref?: string | null;
  promo?: string | null;
}): string {
  const qs = new URLSearchParams();
  if (opts.plan) qs.set("plan", opts.plan);
  if (opts.promo) qs.set("promo", opts.promo);
  if (opts.ref) qs.set("ref", opts.ref);
  const str = qs.toString();
  return str ? `/checkout?${str}` : "/checkout";
}

export function PromoErrorPage() {
  const store = useTraderStore();
  const params = useSearchParams();
  const attemptedCode = params.get("code") || "EXPIRED50";
  const reasonKey = resolveReason(params.get("reason"));
  const preservedPlan = params.get("plan");
  const preservedRef = params.get("ref");
  const reasonInfo = REASON_DETAILS[reasonKey];

  const [testCode, setTestCode] = useState("");
  const [testResult, setTestResult] = useState<
    | null
    | { ok: true; code: string; discountPct: number; description: string }
    | { ok: false; code: string; message: string }
  >(null);

  const version = useSyncExternalStore(
    subscribeSharedPromos,
    getSharedPromosVersion,
    () => 0,
  );
  const allCoupons = version >= 0 ? listSharedPromoCoupons() : [];
  const validCodes = allCoupons.filter((c) => c.active).slice(0, 6);

  const returnCheckoutHref = buildCheckoutHref({
    plan: preservedPlan,
    ref: preservedRef,
  });

  const handleTestPromo = (e: React.FormEvent) => {
    e.preventDefault();
    const norm = testCode.trim().toUpperCase();
    if (!norm) {
      setTestResult({
        ok: false,
        code: "",
        message: "Enter a promo or partner code to validate.",
      });
      return;
    }
    const activeShared = findSharedPromoCoupon(norm);
    if (activeShared) {
      if (
        typeof activeShared.maxRedemptions === "number" &&
        activeShared.redemptions >= activeShared.maxRedemptions
      ) {
        setTestResult({
          ok: false,
          code: norm,
          message: `Code "${norm}" has reached its redemption cap (${activeShared.redemptions}/${activeShared.maxRedemptions}).`,
        });
        return;
      }
      setTestResult({
        ok: true,
        code: activeShared.code,
        discountPct: activeShared.discountPct,
        description: activeShared.description,
      });
      return;
    }

    const inactiveShared = allCoupons.find(
      (c) => c.code.toUpperCase() === norm && !c.active,
    );
    if (inactiveShared) {
      setTestResult({
        ok: false,
        code: norm,
        message: `Code "${norm}" is currently paused or expired in the ${store.profile.tenantName} campaign catalog.`,
      });
      return;
    }

    const matchedAffiliate = store.affiliateCoupons.find(
      (c) => c.active && c.code.toUpperCase() === norm,
    );
    if (matchedAffiliate) {
      setTestResult({
        ok: true,
        code: matchedAffiliate.code,
        discountPct: matchedAffiliate.discountPct,
        description: "Verified affiliate partner discount code",
      });
      return;
    }

    setTestResult({
      ok: false,
      code: norm,
      message: `Code "${norm}" was not found among active ${store.profile.tenantName} promotions.`,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Promo Code Not Eligible"
        description={`The promotion code entered could not be applied. Review the eligibility details or select a verified ${store.profile.tenantName} offer below.`}
      />

      <Card className="border-destructive/40 bg-destructive/5">
        <CardHeader className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="destructive" className="text-[10px] uppercase">
              {reasonInfo.badge}
            </Badge>
            <span className="font-mono text-xs text-muted-foreground">
              Attempted: {attemptedCode}
            </span>
            {preservedPlan ? (
              <Badge variant="outline" className="font-mono text-[10px]">
                Plan: {preservedPlan}
              </Badge>
            ) : null}
          </div>
          <CardTitle className="flex items-center gap-2 text-base text-destructive">
            <AlertCircle className="h-5 w-5 shrink-0" />
            Code &ldquo;{attemptedCode}&rdquo; — {reasonInfo.headline}
          </CardTitle>
          <CardDescription className="text-foreground/80">
            {reasonInfo.explanation} {reasonInfo.guidance}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button asChild>
            <Link href={returnCheckoutHref}>Return to Checkout</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/promos">Browse Promo Wallet</Link>
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <SearchCheck className="h-4 w-4 text-primary" />
            Test Another Promo Code
          </CardTitle>
          <CardDescription>
            Validate any {store.profile.tenantName} campaign or IB partner code live before returning to checkout.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <form onSubmit={handleTestPromo} className="flex flex-col gap-2 sm:flex-row">
            <Input
              value={testCode}
              onChange={(e) => {
                setTestCode(e.target.value);
                if (testResult) setTestResult(null);
              }}
              placeholder="Enter promo code (e.g. APEX10, VIP15, WELCOME25)"
              className="font-mono uppercase sm:max-w-sm"
            />
            <Button type="submit" variant="secondary">
              <Tag className="me-1.5 h-3.5 w-3.5" />
              Validate Code
            </Button>
          </form>

          {testResult ? (
            testResult.ok ? (
              <div className="flex flex-col gap-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-xs sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-2 text-emerald-800 dark:text-emerald-300">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <div className="font-semibold">
                      Code <span className="font-mono">{testResult.code}</span> is valid ({testResult.discountPct}% OFF)
                    </div>
                    <div className="text-muted-foreground">{testResult.description}</div>
                  </div>
                </div>
                <Button size="sm" asChild>
                  <Link
                    href={buildCheckoutHref({
                      plan: preservedPlan,
                      ref: preservedRef,
                      promo: testResult.code,
                    })}
                  >
                    Apply at Checkout
                    <ArrowRight className="ms-1.5 h-3.5 w-3.5" />
                  </Link>
                </Button>
              </div>
            ) : (
              <div className="flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{testResult.message}</span>
              </div>
            )
          ) : null}
        </CardContent>
      </Card>

      <div className="space-y-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <Sparkles className="h-4 w-4 text-primary" />
          Verified Active {store.profile.tenantName} Offers Ready to Apply
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {validCodes.map((c) => (
            <Card key={c.code}>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-base font-bold">{c.code}</span>
                  <Badge>{c.discountPct}% OFF</Badge>
                </div>
                <CardDescription>{c.description}</CardDescription>
              </CardHeader>
              <CardContent className="flex items-center justify-between gap-2">
                <span className="text-[11px] capitalize text-muted-foreground">
                  {c.source.replace("-", " ")} offer
                </span>
                <Button size="sm" asChild>
                  <Link
                    href={buildCheckoutHref({
                      plan: preservedPlan,
                      ref: preservedRef,
                      promo: c.code,
                    })}
                  >
                    Apply {c.code}
                    <ArrowRight className="ms-1.5 h-3.5 w-3.5" />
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
