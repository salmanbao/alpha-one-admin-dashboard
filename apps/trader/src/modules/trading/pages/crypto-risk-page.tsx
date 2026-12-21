"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { evaluateUtc24hCryptoDrawdown, getUtcDailyResetCountdown } from "@pfaas/lifecycle";
import { Activity, ArrowRight, Clock, Gauge, ShieldAlert } from "lucide-react";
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

const CRYPTO_POSITIONS = [
  { contract: "BTCUSDT-PERP", venue: "Bybit", units: 0.45, markPrice: 96420, lastPrice: 96485, pnlUsd: 1120 },
  { contract: "ETHUSDT-PERP", venue: "Binance", units: 6.2, markPrice: 3420, lastPrice: 3412, pnlUsd: -310 },
  { contract: "SOLUSDT-PERP", venue: "Hyperliquid", units: 85, markPrice: 214.5, lastPrice: 215.1, pnlUsd: 495 },
];

export function CryptoRiskPage() {
  const { ops } = useTenantArchetype();
  const [countdown, setCountdown] = useState("--:--:--");
  const [inspectedContract, setInspectedContract] = useState<(typeof CRYPTO_POSITIONS)[number] | null>(null);

  useEffect(() => {
    const tick = () => {
      setCountdown(getUtcDailyResetCountdown().formatted);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);

  const balance00Utc = 100000;
  const equity00Utc = 100350;
  const dailyLossLimitUsd = 5000;
  const currentLastEquity = 101655;
  const currentMarkEquity = 101705;

  const evalResult = useMemo(
    () =>
      evaluateUtc24hCryptoDrawdown({
        balanceAt00Utc: balance00Utc,
        equityAt00Utc: equity00Utc,
        dailyLossLimitUsd,
        currentEquity: currentLastEquity,
        currentMarkEquity,
        basis: ops.cryptoRiskConfig.drawdownBasis,
      }),
    [ops.cryptoRiskConfig.drawdownBasis],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="24/7 Crypto UTC Risk & Mark-Price Engine"
        description="Continuous 24/7 crypto perpetuals drawdown tracking with 00:00:00 UTC snapshot resets, mark-price vs. last-price protection, and weekend leverage caps."
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "24/7 Crypto Risk" }]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/crypto-funding">
                Funding-Rate Ledger <ArrowRight className="ms-1.5 h-3.5 w-3.5" />
              </Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/crypto-wallets">
                Whitelisted Wallets <ArrowRight className="ms-1.5 h-3.5 w-3.5" />
              </Link>
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiMetricCard
          label="Next 00:00 UTC Reset"
          value={countdown}
          hint="Zero market-close pause (365 days)"
          icon={<Clock className="h-4 w-4 text-primary" />}
        />
        <KpiMetricCard
          label="00:00 UTC Snapshot Floor"
          value={formatUsd(evalResult.breachFloorUsd)}
          hint={`Base max(bal, eq): ${formatUsd(evalResult.highWaterMarkUsd)}`}
          icon={<ShieldAlert className="h-4 w-4 text-amber-500" />}
        />
        <KpiMetricCard
          label="Drawdown Basis"
          value={ops.cryptoRiskConfig.drawdownBasis === "mark_price" ? "Mark Price" : "Last Price"}
          hint={`Headroom remaining: ${formatUsd(evalResult.headroomUsd)}`}
          tone={evalResult.breached ? "danger" : "positive"}
          icon={<Gauge className="h-4 w-4 text-emerald-500" />}
        />
        <KpiMetricCard
          label="Spread Breaker & Weekend Cap"
          value={`${ops.cryptoRiskConfig.spreadCircuitBreakerBps} bps / ${ops.cryptoRiskConfig.weekendLeverageCap}x`}
          hint="Auto-halts fills during liquidity vacuum"
          icon={<Activity className="h-4 w-4 text-primary" />}
        />
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">Daily UTC Drawdown Utilization</CardTitle>
              <CardDescription>
                Evaluated continuously using {ops.cryptoRiskConfig.drawdownBasis === "mark_price" ? "fair index mark price" : "exchange last trade"} to prevent thin-book wick liquidations.
              </CardDescription>
            </div>
            <Badge variant={evalResult.breached ? "destructive" : "secondary"} className="font-mono text-xs">
              {evalResult.utilizationPct}% Daily Limit Used
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-2">
          <Progress value={evalResult.utilizationPct} className="h-2.5" />
          <div className="flex justify-between font-mono text-[11px] text-muted-foreground">
            <span>Floor: {formatUsd(evalResult.breachFloorUsd)}</span>
            <span>00:00 UTC High Base: {formatUsd(evalResult.highWaterMarkUsd)}</span>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Open 24/7 Perpetual Positions</CardTitle>
          <CardDescription>Live Mark vs. Last divergence per connected exchange venue.</CardDescription>
        </CardHeader>
        <CardContent>
          {CRYPTO_POSITIONS.length === 0 ? (
            <TraderEmptyState
              icon={Activity}
              title="No open crypto perpetuals"
              description="Open a 24/7 perpetual contract in the Web Terminal to monitor live mark vs. last divergence."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs">Contract</TableHead>
                  <TableHead className="text-xs">Venue</TableHead>
                  <TableHead className="text-end text-xs">Size (Units)</TableHead>
                  <TableHead className="text-end text-xs">Mark Price</TableHead>
                  <TableHead className="text-end text-xs">Last Price</TableHead>
                  <TableHead className="text-end text-xs">Unrealized P&amp;L</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {CRYPTO_POSITIONS.map((pos) => (
                  <TableRow
                    key={pos.contract}
                    className="cursor-pointer hover:bg-muted/40"
                    onClick={() => setInspectedContract(pos)}
                  >
                    <TableCell className="font-mono text-xs font-semibold">{pos.contract}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{pos.venue}</TableCell>
                    <TableCell className="text-end font-mono text-xs tabular-nums">{pos.units}</TableCell>
                    <TableCell className="text-end font-mono text-xs tabular-nums">
                      ${pos.markPrice.toLocaleString()}
                    </TableCell>
                    <TableCell className="text-end font-mono text-xs tabular-nums">
                      ${pos.lastPrice.toLocaleString()}
                    </TableCell>
                    <TableCell
                      className={`text-end font-mono text-xs font-semibold tabular-nums ${
                        pos.pnlUsd >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"
                      }`}
                    >
                      {pos.pnlUsd >= 0 ? `+${formatUsd(pos.pnlUsd)}` : formatUsd(pos.pnlUsd)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <TraderDetailDrawer
        open={Boolean(inspectedContract)}
        onClose={() => setInspectedContract(null)}
        title={inspectedContract ? `${inspectedContract.contract} · Mark-Price Audit` : "Contract Audit"}
        subtitle={inspectedContract ? `Venue: ${inspectedContract.venue}` : undefined}
      >
        {inspectedContract ? (
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg border p-3">
              <div className="text-muted-foreground">Index Mark Price</div>
              <div className="mt-1 font-mono font-semibold tabular-nums">${inspectedContract.markPrice.toLocaleString()}</div>
            </div>
            <div className="rounded-lg border p-3">
              <div className="text-muted-foreground">Last Trade Price</div>
              <div className="mt-1 font-mono font-semibold tabular-nums">${inspectedContract.lastPrice.toLocaleString()}</div>
            </div>
            <div className="rounded-lg border p-3">
              <div className="text-muted-foreground">Mark/Last Spread</div>
              <div className="mt-1 font-mono font-semibold tabular-nums">
                {Math.abs(((inspectedContract.lastPrice - inspectedContract.markPrice) / inspectedContract.markPrice) * 10000).toFixed(1)} bps
              </div>
            </div>
            <div className="rounded-lg border p-3">
              <div className="text-muted-foreground">Unrealized P&amp;L</div>
              <div className={`mt-1 font-mono font-semibold tabular-nums ${inspectedContract.pnlUsd >= 0 ? "text-emerald-600" : "text-destructive"}`}>
                {formatUsd(inspectedContract.pnlUsd, true)}
              </div>
            </div>
          </div>
        ) : null}
      </TraderDetailDrawer>
    </div>
  );
}
