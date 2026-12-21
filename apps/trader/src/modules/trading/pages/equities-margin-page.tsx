"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, Gauge, Layers, ShieldAlert, TrendingUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { TraderDetailDrawer, TraderEmptyState } from "@/components/trader/page-micro-states";
import { useTenantArchetype } from "@/lib/use-tenant-archetype";

const EQUITY_POSITIONS = [
  { symbol: "NVDA", venue: "NASDAQ", shares: -500, price: 138.2, notional: 69100, borrow: "HTB" as const },
  { symbol: "AAPL", venue: "NASDAQ", shares: 400, price: 248.4, notional: 99360, borrow: "ETB" as const },
  { symbol: "SPY", venue: "ARCA", shares: 250, price: 601.5, notional: 150375, borrow: "ETB" as const },
];

export function EquitiesMarginPage() {
  const { ops } = useTenantArchetype();
  const [inspectedEquity, setInspectedEquity] = useState<(typeof EQUITY_POSITIONS)[number] | null>(null);
  const equityCapital = 100000;
  const intradayBp = equityCapital * ops.equityMarginPolicy.intradayBuyingPowerMultiplier;
  const overnightBp = equityCapital * ops.equityMarginPolicy.overnightBuyingPowerMultiplier;
  const grossExposure = EQUITY_POSITIONS.reduce((sum, p) => sum + p.notional, 0);
  const intradayPct = Math.min(100, Math.round((grossExposure / Math.max(1, intradayBp)) * 100));
  const overnightPct = Math.min(100, Math.round((grossExposure / Math.max(1, overnightBp)) * 100));
  const overnightExcess = Math.max(0, grossExposure - overnightBp);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Equities Buying-Power & Reg-T Margin Console"
        description="Monitor intraday vs. overnight buying power across DAS Trader, Sterling, IBKR, and Alpaca accounts before the 15:55 ET overnight carry cut."
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Equities Buying-Power" }]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/short-locates">
                Short Locates (HTB) <ArrowRight className="ms-1.5 h-3.5 w-3.5" />
              </Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/options-greeks">
                Options Greeks &amp; 0DTE <ArrowRight className="ms-1.5 h-3.5 w-3.5" />
              </Link>
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiMetricCard
          label={`Intraday BP (${ops.equityMarginPolicy.intradayBuyingPowerMultiplier}:1)`}
          value={formatUsd(intradayBp)}
          hint={`${intradayPct}% utilized (${formatUsd(grossExposure)})`}
          icon={<TrendingUp className="h-4 w-4 text-primary" />}
        />
        <KpiMetricCard
          label={`Overnight BP (${ops.equityMarginPolicy.overnightBuyingPowerMultiplier}:1)`}
          value={formatUsd(overnightBp)}
          hint={overnightExcess > 0 ? `${formatUsd(overnightExcess)} over carry cap` : "Within Reg-T carry limit"}
          tone={overnightExcess > 0 ? "warning" : "positive"}
          icon={<Gauge className="h-4 w-4 text-amber-500" />}
        />
        <KpiMetricCard
          label="Gross Stock Exposure"
          value={formatUsd(grossExposure)}
          hint={`${EQUITY_POSITIONS.length} active equity legs`}
          icon={<Layers className="h-4 w-4 text-primary" />}
        />
        <KpiMetricCard
          label="Overnight Auto-Cut"
          value={ops.equityMarginPolicy.autoCutPreMarket ? "15:55 ET Active" : "Manual"}
          hint="Auto-reduces positions above overnight BP"
          tone={overnightExcess > 0 ? "danger" : "positive"}
          icon={<ShieldAlert className="h-4 w-4 text-destructive" />}
        />
      </div>

      {overnightExcess > 0 ? (
        <Card className="border-amber-500/40 bg-amber-500/[0.06]">
          <CardContent className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5 text-xs">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div>
                <div className="font-semibold text-foreground">
                  Overnight Buying-Power Carry Warning ({formatUsd(overnightExcess)} over {ops.equityMarginPolicy.overnightBuyingPowerMultiplier}:1 Reg-T limit)
                </div>
                <p className="text-muted-foreground">
                  Reduce gross exposure by {formatUsd(overnightExcess)} prior to 15:55 ET to prevent automated overnight risk trim.
                </p>
              </div>
            </div>
            <Badge variant="outline" className="font-mono text-[10px]">
              {overnightPct}% Overnight Utilized
            </Badge>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Intraday Buying-Power Gauge ({ops.equityMarginPolicy.intradayBuyingPowerMultiplier}:1)</CardTitle>
            <CardDescription>{formatUsd(grossExposure)} used of {formatUsd(intradayBp)}</CardDescription>
          </CardHeader>
          <CardContent>
            <Progress value={intradayPct} className="h-2.5" />
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Overnight Reg-T Buying-Power Gauge ({ops.equityMarginPolicy.overnightBuyingPowerMultiplier}:1)</CardTitle>
            <CardDescription>{formatUsd(grossExposure)} used of {formatUsd(overnightBp)}</CardDescription>
          </CardHeader>
          <CardContent>
            <Progress value={overnightPct} className="h-2.5" />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Open Equity Positions &amp; Borrow Classification</CardTitle>
        </CardHeader>
        <CardContent>
          {EQUITY_POSITIONS.length === 0 ? (
            <TraderEmptyState
              icon={Layers}
              title="No open equity positions"
              description="Your intraday and overnight Reg-T buying power is 100% available."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs">Symbol</TableHead>
                  <TableHead className="text-xs">Venue</TableHead>
                  <TableHead className="text-end text-xs">Shares</TableHead>
                  <TableHead className="text-end text-xs">Mark Price</TableHead>
                  <TableHead className="text-end text-xs">Notional</TableHead>
                  <TableHead className="text-xs">Borrow Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {EQUITY_POSITIONS.map((pos) => (
                  <TableRow
                    key={pos.symbol}
                    className="cursor-pointer hover:bg-muted/40"
                    onClick={() => setInspectedEquity(pos)}
                  >
                    <TableCell className="font-mono text-xs font-semibold">{pos.symbol}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{pos.venue}</TableCell>
                    <TableCell className="text-end font-mono text-xs tabular-nums">
                      {pos.shares > 0 ? `+${pos.shares}` : pos.shares}
                    </TableCell>
                    <TableCell className="text-end font-mono text-xs tabular-nums">
                      ${pos.price.toFixed(2)}
                    </TableCell>
                    <TableCell className="text-end font-mono text-xs font-semibold tabular-nums">
                      {formatUsd(pos.notional)}
                    </TableCell>
                    <TableCell>
                      <Badge variant={pos.borrow === "HTB" ? "destructive" : "secondary"} className="text-[10px]">
                        {pos.borrow}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <TraderDetailDrawer
        open={Boolean(inspectedEquity)}
        onClose={() => setInspectedEquity(null)}
        title={inspectedEquity ? `${inspectedEquity.symbol} · Reg-T Margin Detail` : "Equity Detail"}
        subtitle={inspectedEquity ? `Primary Venue: ${inspectedEquity.venue} · ${inspectedEquity.borrow}` : undefined}
      >
        {inspectedEquity ? (
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg border p-3">
              <div className="text-muted-foreground">Share Position</div>
              <div className="mt-1 font-mono font-semibold tabular-nums">
                {inspectedEquity.shares > 0 ? `+${inspectedEquity.shares}` : inspectedEquity.shares} sh
              </div>
            </div>
            <div className="rounded-lg border p-3">
              <div className="text-muted-foreground">Gross Notional</div>
              <div className="mt-1 font-mono font-semibold tabular-nums">{formatUsd(inspectedEquity.notional)}</div>
            </div>
            <div className="rounded-lg border p-3">
              <div className="text-muted-foreground">Intraday Margin Req.</div>
              <div className="mt-1 font-mono font-semibold tabular-nums">
                {formatUsd(inspectedEquity.notional / Math.max(1, ops.equityMarginPolicy.intradayBuyingPowerMultiplier))}
              </div>
            </div>
            <div className="rounded-lg border p-3">
              <div className="text-muted-foreground">Overnight Reg-T Req.</div>
              <div className="mt-1 font-mono font-semibold tabular-nums">
                {formatUsd(inspectedEquity.notional / Math.max(1, ops.equityMarginPolicy.overnightBuyingPowerMultiplier))}
              </div>
            </div>
          </div>
        ) : null}
      </TraderDetailDrawer>
    </div>
  );
}
