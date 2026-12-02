"use client";

import Link from "next/link";
import { AlertTriangle, CheckCircle2, Clock3, Lock, Rocket } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getActiveAccount, setActiveAccountId, useTraderStore } from "@/lib/trader-store";
import { AccountPhaseBadge, PageHeader, formatUsd } from "@/components/trader/shared";

export function StateAdaptiveDashboardPage() {
  const store = useTraderStore();
  const active = getActiveAccount(store);

  const stateBanner =
    active.status === "breached"
      ? {
          icon: AlertTriangle,
          title: "Breached Account Recovery Mode",
          desc: active.breachReason ?? "Drawdown limit exceeded.",
          ctaHref: "/marketplace",
          ctaLabel: "Purchase Reset / New Evaluation",
        }
      : active.status === "locked"
        ? {
            icon: Lock,
            title: "Compliance Hold Active",
            desc: "Review open KYC or risk desk alerts before resuming executions.",
            ctaHref: "/verification",
            ctaLabel: "Complete Verification",
          }
        : active.phase === "funded"
          ? {
              icon: CheckCircle2,
              title: "Funded Capital Mode — Payouts Unlocked",
              desc: "Withdraw realized profits or scale capital up to 2.0x.",
              ctaHref: "/payout-request",
              ctaLabel: "Request Profit Split",
            }
          : active.phase === "provisioning"
            ? {
                icon: Clock3,
                title: "Broker Bridge Provisioning",
                desc: "Credentials are syncing to your MT5 / cTrader / TradeLocker server.",
                ctaHref: "/trading-credentials",
                ctaLabel: "View Credentials",
              }
            : {
                icon: Rocket,
                title: "Evaluation Progression Mode",
                desc: `Target ${active.profitTargetPct}% return with strict ${active.maxDailyLossPct}% daily drawdown discipline.`,
                ctaHref: "/objectives",
                ctaLabel: "Inspect Objectives",
              };

  const Icon = stateBanner.icon;

  return (
    <div className="space-y-6">
      <PageHeader
        title="State-Adaptive Workspace"
        description="Dynamic workspace recommendations tailored to your selected account lifecycle stage."
        badge={<AccountPhaseBadge phase={active.phase} />}
      />

      <Card className="border-primary/30 bg-primary/5">
        <CardContent className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <Icon className="mt-0.5 h-6 w-6 text-primary" />
            <div>
              <h2 className="text-base font-semibold">{stateBanner.title}</h2>
              <p className="text-sm text-muted-foreground">{stateBanner.desc}</p>
            </div>
          </div>
          <Button asChild>
            <Link href={stateBanner.ctaHref}>{stateBanner.ctaLabel}</Link>
          </Button>
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        {store.accounts.map((acc) => (
          <Card key={acc.id} className={acc.id === active.id ? "ring-2 ring-primary" : ""}>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <div>
                <CardTitle className="text-base">{acc.label}</CardTitle>
                <CardDescription className="font-mono text-xs">{acc.id} · {acc.platform}</CardDescription>
              </div>
              <AccountPhaseBadge phase={acc.phase} />
            </CardHeader>
            <CardContent className="flex items-center justify-between">
              <div>
                <div className="text-xs text-muted-foreground">Current Equity</div>
                <div className="font-serif text-xl font-semibold tabular-nums">{formatUsd(acc.equity)}</div>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => setActiveAccountId(acc.id)}>
                  {acc.id === active.id ? "Selected" : "Switch"}
                </Button>
                <Button variant="ghost" size="sm" asChild>
                  <Link href={`/account-detail?id=${acc.id}`}>Details</Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
