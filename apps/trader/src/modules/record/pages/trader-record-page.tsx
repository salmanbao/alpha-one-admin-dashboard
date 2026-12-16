"use client";

import Link from "next/link";
import {
  ArrowUpRight,
  Award,
  CheckCircle2,
  Copy,
  ShieldCheck,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { summarizeTradePerformance } from "@pfaas/platform-core";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { useTraderStore } from "@/lib/trader-store";
import { KpiMetricCard, formatUsd } from "@/components/trader/shared";

export function TraderRecordPage({ handle }: { handle: string }) {
  const store = useTraderStore();
  const { toast } = useToast();

  const fundedAccount =
    store.accounts.find((a) => a.phase === "funded") ?? store.accounts[0];
  const perf = summarizeTradePerformance(store.closedTrades);
  const totalWithdrawn = store.accounts.reduce(
    (sum, a) => sum + a.totalWithdrawnUsd,
    0,
  );
  const certs = store.documents.filter((d) => d.kind === "certificate");
  const displayHandle = handle || store.profile.fullName.toLowerCase().replace(/\s+/g, "-");
  const initials = store.profile.fullName
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const copyShareUrl = () => {
    const url =
      typeof window !== "undefined"
        ? window.location.href
        : `https://portal.apexmarkets.io/trader-record/${displayHandle}`;
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(url).catch(() => {});
    }
    toast({ title: "Public Track Record link copied", description: url });
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border/80 bg-card/80 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3.5 md:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary font-serif text-sm font-bold text-primary-foreground">
              A
            </div>
            <div>
              <div className="font-serif text-sm font-semibold">
                {store.profile.tenantName}
              </div>
              <div className="text-[11px] text-muted-foreground">
                Verified Public Trader Track Record
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={copyShareUrl}>
              <Copy className="mr-1.5 h-3.5 w-3.5" />
              Share Record
            </Button>
            <Button size="sm" asChild>
              <Link href="/dashboard">
                Trader Portal
                <ArrowUpRight className="ml-1 h-3.5 w-3.5" />
              </Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 md:px-6">
        <Card className="border-primary/30 bg-gradient-to-br from-card via-card to-primary/5">
          <CardContent className="flex flex-col gap-5 pt-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              <Avatar className="h-16 w-16 border-2 border-primary/30">
                {store.profile.avatarUrl ? (
                  <AvatarImage src={store.profile.avatarUrl} alt={store.profile.fullName} />
                ) : null}
                <AvatarFallback className="bg-primary/10 text-lg font-bold text-primary">
                  {initials}
                </AvatarFallback>
              </Avatar>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-serif text-2xl font-bold">{store.profile.fullName}</h1>
                  <Badge className="bg-emerald-600 text-white">
                    <ShieldCheck className="mr-1 h-3 w-3" />
                    Verified Funded Trader
                  </Badge>
                </div>
                <p className="font-mono text-xs text-muted-foreground">
                  @{displayHandle} · Trader ID {store.profile.traderId} · {store.profile.country}
                </p>
                {store.profile.bio ? (
                  <p className="max-w-xl text-xs text-muted-foreground">{store.profile.bio}</p>
                ) : null}
              </div>
            </div>
            <div className="rounded-xl border border-border bg-background/80 p-3.5 text-right">
              <div className="text-[11px] text-muted-foreground">Flagship Funded Equity</div>
              <div className="font-serif text-2xl font-bold tabular-nums text-primary">
                {formatUsd(fundedAccount.equity)}
              </div>
              <div className="font-mono text-[11px] text-muted-foreground">
                {fundedAccount.programName} ({fundedAccount.profitSplitPct}% split)
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <KpiMetricCard
            label="Verified Win Rate"
            value={`${perf.winRatePct}%`}
            hint={`${perf.wins}W / ${perf.losses}L (${perf.totalTrades} closed)`}
            tone="positive"
            icon={<TrendingUp className="h-4 w-4" />}
          />
          <KpiMetricCard
            label="Profit Factor"
            value={perf.profitFactor.toFixed(2)}
            hint={`Avg R-Multiple: ${perf.avgRMultiple}R`}
          />
          <KpiMetricCard
            label="Total Payouts Settled"
            value={formatUsd(totalWithdrawn)}
            hint={`${store.payouts.filter((p) => p.status === "paid").length} verified settlements`}
            tone="positive"
            icon={<Wallet className="h-4 w-4" />}
          />
          <KpiMetricCard
            label="Issued Certificates"
            value={String(certs.length)}
            hint="Cryptographically logged"
            icon={<Award className="h-4 w-4" />}
          />
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Verified Payout Ledger</CardTitle>
              <CardDescription>Audited profit-split distributions settled by {store.profile.tenantName}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {store.payouts.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded-lg border border-border/80 bg-muted/20 px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <div className="font-mono font-semibold text-foreground">{p.id} · {p.accountId}</div>
                    <div className="text-[11px] text-muted-foreground">
                      {p.methodLabel} · {p.requestedAt.slice(0, 10)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-sm font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {formatUsd(p.netPayoutUsd)}
                    </div>
                    <Badge variant="outline" className="text-[10px] uppercase">
                      {p.status}
                    </Badge>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Official Milestone Certificates</CardTitle>
              <CardDescription>Signed verification seals archived on the Apex Markets ledger</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {certs.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border/80 bg-muted/20 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-semibold text-foreground">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      <span className="truncate">{c.title}</span>
                    </div>
                    <div className="font-mono text-[11px] text-muted-foreground">
                      Ref {c.refCode} · Issued {c.issuedAt}
                    </div>
                  </div>
                  {c.amountLabel ? (
                    <Badge variant="secondary" className="shrink-0 font-mono">
                      {c.amountLabel}
                    </Badge>
                  ) : null}
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}
