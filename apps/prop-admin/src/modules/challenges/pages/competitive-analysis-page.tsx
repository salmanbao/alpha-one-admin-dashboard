"use client";

import { useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { Page, PageHeader, PageContent } from "@/components/platform/page";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Target, Shield, Calendar, Clock, Zap, ArrowRight } from "lucide-react";

interface CompetitiveAnalysisCard {
  id: string;
  name: string;
  accountSize: number;
  price: number;
  ourPrice: number;
  profitTarget: string;
  ourProfitTarget: string;
  dailyLoss: string;
  maxDrawdown: string;
  minTradingDays: number;
  maxDuration: number;
  platform: string;
  phases: number;
  payoutSplit: string;
  popular?: boolean;
}

const competitorCards: CompetitiveAnalysisCard[] = [
  { id: "ct1", name: "2-Step Standard", accountSize: 100000, price: 990, ourPrice: 549, profitTarget: "10%", ourProfitTarget: "8% / 5%", dailyLoss: "5%", maxDrawdown: "10%", minTradingDays: 7, maxDuration: 30, platform: "MT5", phases: 2, payoutSplit: "80% → 90%", popular: true },
  { id: "ct2", name: "1-Step Turbo", accountSize: 50000, price: 490, ourPrice: 299, profitTarget: "10%", ourProfitTarget: "10%", dailyLoss: "5%", maxDrawdown: "10%", minTradingDays: 5, maxDuration: 30, platform: "MT5", phases: 1, payoutSplit: "85%", popular: true },
  { id: "ct3", name: "2-Step Gen Z", accountSize: 25000, price: 199, ourPrice: 179, profitTarget: "8%", ourProfitTarget: "8% / 5%", dailyLoss: "4%", maxDrawdown: "8%", minTradingDays: 5, maxDuration: 30, platform: "MT5", phases: 2, payoutSplit: "80%", popular: true },
  { id: "ct4", name: "Instant Funded", accountSize: 100000, price: 4990, ourPrice: 3890, profitTarget: "—", ourProfitTarget: "—", dailyLoss: "5%", maxDrawdown: "10%", minTradingDays: 0, maxDuration: 0, platform: "MT5", phases: 0, payoutSplit: "75% → 85%", popular: true },
  { id: "ct5", name: "3-Step Elite", accountSize: 200000, price: 1990, ourPrice: 1099, profitTarget: "12%", ourProfitTarget: "6% / 6% / 6%", dailyLoss: "3%", maxDrawdown: "7%", minTradingDays: 10, maxDuration: 60, platform: "MT5", phases: 3, payoutSplit: "90%", popular: true },
];

export function CompetitiveAnalysisPage() {
  const { runtime, navigate } = usePlatform();
  const currency = runtime.tenant?.currency ?? "USD";
  const [selected, setSelected] = useState<CompetitiveAnalysisCard | null>(null);

  return (
    <Page>
      <PageHeader
        title="Competitive Analysis"
        description="Compare our challenges against industry benchmarks."
        icon={Zap}
        actions={
          <Button size="sm" onClick={() => navigate("challenge-create")}>
            New Challenge
            <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
          </Button>
        }
      />
      <PageContent>
        <Card>
          <CardHeader className="font-semibold">Competitive Landscape</CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {competitorCards.map((c) => (
                <div key={c.id} className="rounded-md border bg-card p-4 text-sm space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">{c.name}</span>
                      {c.popular && (
                        <Badge variant="secondary" className="text-[10px]">
                          Popular
                        </Badge>
                      )}
                    </div>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      ${c.accountSize.toLocaleString()} account
                    </span>
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-base font-bold tabular-nums">
                      {c.price.toLocaleString()} {currency}
                    </span>
                    <span className="text-xs text-emerald-600 dark:text-emerald-400">
                      Our price: {c.ourPrice.toLocaleString()} {currency}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-xs text-muted-foreground">
                    <span>Profit target: <strong className="text-foreground">{c.profitTarget}</strong></span>
                    <span>Daily loss: <strong className="text-foreground">{c.dailyLoss}</strong></span>
                    <span>Max drawdown: <strong className="text-foreground">{c.maxDrawdown}</strong></span>
                    <span>Min days: <strong className="text-foreground">{c.minTradingDays}d</strong></span>
                  </div>
                  <div className="pt-1">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setSelected(c)}
                    >
                      View details
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </PageContent>

      <Dialog open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="sm:max-w-lg">
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle>{selected.name} — Benchmark Breakdown</DialogTitle>
                <DialogDescription>
                  Side-by-side comparison for ${selected.accountSize.toLocaleString()} {selected.platform} accounts ({selected.phases === 0 ? "Instant Funding" : `${selected.phases}-Phase Evaluation`}).
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 py-1 text-sm">
                <div className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/30 p-3">
                  <div>
                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Market Benchmark Fee</p>
                    <p className="text-lg font-semibold tabular-nums">{selected.price.toLocaleString()} {currency}</p>
                    <p className="text-xs text-muted-foreground">
                      {((selected.price / selected.accountSize) * 100).toFixed(2)}% of capital
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Our Recommended Fee</p>
                    <p className="text-lg font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                      {selected.ourPrice.toLocaleString()} {currency}
                    </p>
                    <p className="text-xs text-emerald-600 dark:text-emerald-400">
                      Save {(selected.price - selected.ourPrice).toLocaleString()} {currency} vs market
                    </p>
                  </div>
                </div>

                <div className="divide-y rounded-lg border text-xs">
                  <div className="flex items-center justify-between px-3 py-2">
                    <span className="flex items-center gap-1.5 text-muted-foreground"><Target className="h-3.5 w-3.5" /> Profit Target (Market vs Ours)</span>
                    <span className="font-medium">{selected.profitTarget} vs {selected.ourProfitTarget}</span>
                  </div>
                  <div className="flex items-center justify-between px-3 py-2">
                    <span className="flex items-center gap-1.5 text-muted-foreground"><Shield className="h-3.5 w-3.5" /> Risk Limits (Daily / Max DD)</span>
                    <span className="font-medium">{selected.dailyLoss} / {selected.maxDrawdown}</span>
                  </div>
                  <div className="flex items-center justify-between px-3 py-2">
                    <span className="flex items-center gap-1.5 text-muted-foreground"><Calendar className="h-3.5 w-3.5" /> Min Trading Days / Max Duration</span>
                    <span className="font-medium">
                      {selected.minTradingDays}d / {selected.maxDuration === 0 ? "Unlimited" : `${selected.maxDuration}d`}
                    </span>
                  </div>
                  <div className="flex items-center justify-between px-3 py-2">
                    <span className="flex items-center gap-1.5 text-muted-foreground"><Clock className="h-3.5 w-3.5" /> Profit Split &amp; Platform</span>
                    <span className="font-medium">{selected.payoutSplit} · {selected.platform}</span>
                  </div>
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setSelected(null)}>Close</Button>
                <Button
                  onClick={() => {
                    setSelected(null);
                    navigate("challenge-create");
                  }}
                >
                  Create Counter-Offer Challenge
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </Page>
  );
}
