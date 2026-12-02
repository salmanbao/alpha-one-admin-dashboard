"use client";

import { useState } from "react";
import { resolveScalingMilestone } from "@pfaas/platform-core";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  getTraderForUser,
  getFirstFundedTrader,
  getTraderAccounts,
  getTraderPayouts,
  getTraderBreaches,
  getTraderKyc,
} from "@/lib/platform/mock-data";
import { computePayoutQuote } from "@/lib/payout-math";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { StatusBadge } from "@/components/platform/status";
import { formatCurrency } from "@/components/platform/status";
import { Eye, TrendingUp, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";

export function PayoutEligibilityPage() {
  const { runtime, user, navigate, router } = usePlatform();
  const currency = runtime.tenant?.currency ?? "USD";

  const linkedTrader = getTraderForUser(user);
  const previewTrader = linkedTrader
    ? null
    : getFirstFundedTrader(runtime.tenant?.id ?? "tenant-alpha");
  const trader =
    linkedTrader ??
    (router.params.traderId
      ? (getTraderForUser({ traderId: router.params.traderId }) ?? previewTrader)
      : previewTrader);
  const isPreview = trader !== null && trader !== linkedTrader;

  const accounts = trader ? getTraderAccounts(trader.id) : [];
  const payouts = trader ? getTraderPayouts(trader.id) : [];
  const breaches = trader ? getTraderBreaches(trader.id) : [];
  const kyc = trader ? getTraderKyc(trader.id) : null;
  const defaultAcc = accounts.find((a) => a.phase === "funded") ?? accounts[0];
  const [selectedAccountId, setSelectedAccountId] = useState(defaultAcc?.id ?? "");
  const account = accounts.find((a) => a.id === selectedAccountId) ?? defaultAcc;

  const openBreaches = breaches.filter((b) => b.status === "open").length;
  const quote = account
    ? computePayoutQuote(account, payouts, openBreaches, kyc?.status === "approved")
    : null;
  const allPassed = quote?.canRequestPayout ?? false;

  const completedPayoutCount = payouts.filter((p) => p.status === "paid").length;
  const cumulativeReturnPct = quote
    ? Number(
        (
          ((quote.balance - quote.startingBalance +
            payouts.filter((p) => p.status === "paid").reduce((s, p) => s + p.amount, 0)) /
            Math.max(1, quote.startingBalance)) *
          100
        ).toFixed(1),
      )
    : 0;
  const scaling = quote
    ? resolveScalingMilestone({
        baseCapitalUsd: quote.startingBalance,
        cumulativeReturnPct: Math.max(0, cumulativeReturnPct),
        completedPayouts: completedPayoutCount,
      })
    : null;

  return (
    <Page>
      <PageHeader
        title="Payout Eligibility"
        description="Check profit split readiness, compliance gates, and capital scaling progress."
        icon={Wallet}
        actions={
          accounts.length > 1 ? (
            <select
              aria-label="Select trading account"
              value={account?.id ?? ""}
              onChange={(e) => setSelectedAccountId(e.target.value)}
              className="h-9 rounded-lg border bg-background px-3 text-xs font-medium"
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  #{a.login} · {a.platform} ({a.phase})
                </option>
              ))}
            </select>
          ) : undefined
        }
      />
      <PageContent>
        {isPreview && (
          <Card className="mb-4 border-dashed">
            <CardContent className="flex items-center gap-2 py-3 text-sm text-muted-foreground">
              <Eye className="h-4 w-4" />
              Preview — viewing the payout position of{" "}
              <span className="font-medium text-foreground">{trader?.name}</span> (demo data, no
              real trader is logged in).
            </CardContent>
          </Card>
        )}

        {!quote || !account ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              No trading account found — payouts become available once an account is funded.
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
              <MetricCard
                label="Eligible profit (above starting balance)"
                value={formatCurrency(quote.eligibleProfit, currency)}
                deltaLabel={`Balance ${formatCurrency(quote.balance, currency)} − starting ${formatCurrency(quote.startingBalance, currency)}`}
              />
              <MetricCard
                label={`Your share (${quote.traderSplitPct}%)`}
                value={formatCurrency(quote.traderShare, currency)}
                deltaLabel={`Plan split — firm retains ${formatCurrency(quote.firmShare, currency)}`}
              />
              <MetricCard
                label="Floating P&L (excluded)"
                value={formatCurrency(quote.floatingPnl, currency)}
                deltaLabel="Unrealised — not withdrawable until positions close"
              />
            </div>

            {scaling ? (
              <Card className="mt-4">
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-sm font-medium">
                      <TrendingUp className="h-4 w-4 text-primary" />
                      Scaling Plan Milestone — {scaling.currentTier.name} ({scaling.currentTier.profitSplitPct}% split)
                    </span>
                    <span className="font-mono text-xs text-muted-foreground">
                      {scaling.nextTier
                        ? `Next: ${scaling.nextTier.name} (${formatCurrency(scaling.nextCapitalUsd ?? 0, currency)})`
                        : "Max Tier Reached"}
                    </span>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2">
                  <Progress value={scaling.progressPct} className="h-2" />
                  <p className="text-xs text-muted-foreground">
                    {scaling.nextTier
                      ? `${scaling.returnGapPct}% cumulative gain & ${scaling.payoutsGap} completed payout(s) remaining to scale from ${formatCurrency(scaling.currentCapitalUsd, currency)} to ${formatCurrency(scaling.nextCapitalUsd ?? 0, currency)}.`
                      : "All scaling capital milestones unlocked."}
                  </p>
                </CardContent>
              </Card>
            ) : null}

            <Card className="mt-4">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">Eligibility checklist</span>
                  <StatusBadge tone={allPassed ? "success" : "danger"}>
                    {allPassed ? "Eligible" : "Not yet eligible"}
                  </StatusBadge>
                </div>
              </CardHeader>
              <CardContent>
                <ul className="divide-y">
                  {quote.checks.map((c) => (
                    <li key={c.label} className="flex items-start justify-between gap-4 py-2">
                      <div>
                        <div className="text-sm font-medium">{c.label}</div>
                        <div className="text-xs text-muted-foreground">{c.detail}</div>
                      </div>
                      <StatusBadge
                        tone={c.status === "passed" ? "success" : c.status === "warning" ? "warning" : "danger"}
                        className={cn("shrink-0")}
                      >
                        {c.status === "passed" ? "Pass" : c.status === "warning" ? "Note" : "Blocked"}
                      </StatusBadge>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>

            <div className="mt-4 flex justify-end">
              <Button disabled={!allPassed} onClick={() => navigate("payout-request")}>
                Request payout
              </Button>
            </div>
          </>
        )}
      </PageContent>
    </Page>
  );
}
