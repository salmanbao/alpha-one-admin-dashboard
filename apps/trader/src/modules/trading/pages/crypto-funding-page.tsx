"use client";

import Link from "next/link";
import { ArrowLeft, Coins, Layers, Percent, TrendingUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { KpiMetricCard, PageHeader, formatUsd } from "@/components/trader/shared";
import { useTenantArchetype } from "@/lib/use-tenant-archetype";

const FUNDING_EVENTS = [
  { id: "f-1", symbol: "BTCUSDT-PERP", venue: "Bybit", interval: "8h", rateBps: "+1.42 bps", amountUsd: -61.8, timestamp: "2026-12-20 08:00 UTC" },
  { id: "f-2", symbol: "SOLUSDT-PERP", venue: "Hyperliquid", interval: "1h", rateBps: "+0.38 bps", amountUsd: -14.25, timestamp: "2026-12-20 09:00 UTC" },
  { id: "f-3", symbol: "ETHUSDT-PERP", venue: "Binance", interval: "8h", rateBps: "-0.85 bps", amountUsd: 18.4, timestamp: "2026-12-20 08:00 UTC" },
  { id: "f-4", symbol: "BTCUSDT-PERP", venue: "Bybit", interval: "8h", rateBps: "+1.18 bps", amountUsd: -51.1, timestamp: "2026-12-20 00:00 UTC" },
];

export function CryptoFundingPage() {
  const { ops } = useTenantArchetype();

  const grossTradePnl = 2840;
  const netFundingUsd = FUNDING_EVENTS.reduce((s, e) => s + e.amountUsd, 0);
  const netAccountPnl = grossTradePnl + netFundingUsd;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Perpetual Funding-Rate P&L Attribution"
        description="Hourly and 8-hour funding fee breakdown separating gross trading alpha from perpetual carry costs."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/crypto-risk">
              <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
              Back to Crypto Risk
            </Link>
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiMetricCard
          label="Gross Trading P&L"
          value={formatUsd(grossTradePnl)}
          hint="Realized price movement before funding"
          tone="positive"
          icon={<TrendingUp className="h-4 w-4 text-emerald-500" />}
        />
        <KpiMetricCard
          label="Net Funding Accrual"
          value={`${netFundingUsd >= 0 ? "+" : ""}${formatUsd(netFundingUsd)}`}
          hint="Cumulative 24h perpetual carry"
          tone={netFundingUsd >= 0 ? "positive" : "warning"}
          icon={<Percent className="h-4 w-4 text-amber-500" />}
        />
        <KpiMetricCard
          label="Net Attributed P&L"
          value={formatUsd(netAccountPnl)}
          hint="Profit-split eligible balance delta"
          tone="positive"
          icon={<Coins className="h-4 w-4 text-primary" />}
        />
        <KpiMetricCard
          label="Attribution Mode"
          value={ops.cryptoRiskConfig.fundingAttributionMode === "gross_and_net" ? "Gross + Net" : "Net Only"}
          hint="Configured by Prop Risk Desk"
          icon={<Layers className="h-4 w-4 text-primary" />}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recent Perpetual Funding Settlements</CardTitle>
          <CardDescription>
            Each interval reflects exact exchange funding prints from Bybit, Binance, OKX, Bitget, and Hyperliquid.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-xs">Contract</TableHead>
                <TableHead className="text-xs">Venue</TableHead>
                <TableHead className="text-xs">Cadence</TableHead>
                <TableHead className="text-xs">Timestamp</TableHead>
                <TableHead className="text-right text-xs">Funding Rate</TableHead>
                <TableHead className="text-right text-xs">Net Cashflow</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {FUNDING_EVENTS.map((ev) => (
                <TableRow key={ev.id}>
                  <TableCell className="font-mono text-xs font-semibold">{ev.symbol}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{ev.venue}</TableCell>
                  <TableCell>
                    <Badge variant="outline" className="font-mono text-[10px]">{ev.interval}</Badge>
                  </TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">{ev.timestamp}</TableCell>
                  <TableCell className="text-right font-mono text-xs tabular-nums">{ev.rateBps}</TableCell>
                  <TableCell
                    className={`text-right font-mono text-xs font-semibold tabular-nums ${
                      ev.amountUsd >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"
                    }`}
                  >
                    {ev.amountUsd >= 0 ? `+${formatUsd(ev.amountUsd)}` : formatUsd(ev.amountUsd)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
