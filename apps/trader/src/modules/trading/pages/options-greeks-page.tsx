"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { evaluate0DteOptionsCutoff } from "@pfaas/lifecycle";
import { Activity, ArrowLeft, CalendarClock, ShieldAlert, TrendingUp } from "lucide-react";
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
import { KpiMetricCard, PageHeader } from "@/components/trader/shared";
import { useTenantArchetype } from "@/lib/use-tenant-archetype";

const OPTION_LEGS = [
  { contract: "SPY 261220C00605000", dte: "0DTE", qty: 4, delta: 0.42, gamma: 0.08, theta: -0.65, vega: 0.14 },
  { contract: "AAPL 270115C00250000", dte: "26DTE", qty: 2, delta: 0.56, gamma: 0.03, theta: -0.18, vega: 0.31 },
  { contract: "NVDA 261220P00135000", dte: "0DTE", qty: -3, delta: -0.29, gamma: -0.05, theta: 0.44, vega: -0.11 },
];

export function OptionsGreeksPage() {
  const { ops } = useTenantArchetype();
  const [etTime, setEtTime] = useState("15:18");

  useEffect(() => {
    const refresh = () => {
      try {
        const formatted = new Intl.DateTimeFormat("en-GB", {
          timeZone: "America/New_York",
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        }).format(new Date());
        setEtTime(formatted);
      } catch {
        setEtTime("15:18");
      }
    };
    refresh();
    const id = window.setInterval(refresh, 15000);
    return () => window.clearInterval(id);
  }, []);

  const zeroDteContracts = OPTION_LEGS.filter((l) => l.dte === "0DTE").reduce((s, l) => s + Math.abs(l.qty), 0);
  const cutoff = useMemo(
    () =>
      evaluate0DteOptionsCutoff({
        currentEtTime: etTime,
        cutoffMinutesBeforeClose: ops.equityMarginPolicy.enforce0DteCutoffMinutes,
        open0DteContracts: zeroDteContracts,
      }),
    [etTime, ops.equityMarginPolicy.enforce0DteCutoffMinutes, zeroDteContracts],
  );

  const portfolioDelta = OPTION_LEGS.reduce((s, l) => s + l.qty * l.delta * 100, 0);
  const portfolioGamma = OPTION_LEGS.reduce((s, l) => s + l.qty * l.gamma * 100, 0);
  const portfolioTheta = OPTION_LEGS.reduce((s, l) => s + l.qty * l.theta * 100, 0);
  const portfolioVega = OPTION_LEGS.reduce((s, l) => s + l.qty * l.vega * 100, 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Options Greeks Monitor & 0DTE Auto-Close Guard"
        description="Real-time OPRA portfolio Delta, Gamma, Theta, and Vega exposure with automated 0DTE liquidation cutoffs prior to 16:00 ET settlement."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/equities-margin">
              <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
              Back to Buying-Power
            </Link>
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiMetricCard
          label="Net Portfolio Delta"
          value={`${portfolioDelta >= 0 ? "+" : ""}${portfolioDelta.toFixed(1)}`}
          hint={`Cap ±${ops.equityMarginPolicy.maxDeltaExposure.toLocaleString()} shares eq.`}
          icon={<TrendingUp className="h-4 w-4 text-primary" />}
        />
        <KpiMetricCard
          label="Gamma / Vega"
          value={`${portfolioGamma.toFixed(1)} / ${portfolioVega.toFixed(1)}`}
          hint="Convexity & implied vol sensitivity"
          icon={<Activity className="h-4 w-4 text-primary" />}
        />
        <KpiMetricCard
          label="Daily Theta Decay"
          value={`$${portfolioTheta.toFixed(0)}/day`}
          hint="Aggregate option time decay"
          tone={portfolioTheta >= 0 ? "positive" : "warning"}
          icon={<CalendarClock className="h-4 w-4 text-amber-500" />}
        />
        <KpiMetricCard
          label="0DTE Auto-Close Cutoff"
          value={`${cutoff.cutoffEtTime} ET`}
          hint={cutoff.actionRequired}
          tone={cutoff.cutoffTriggered ? "danger" : "warning"}
          icon={<ShieldAlert className="h-4 w-4 text-destructive" />}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Active OPRA Option Legs &amp; Greeks Breakdown</CardTitle>
          <CardDescription>
            Current NY ET time: {etTime} · 0DTE positions auto-close {ops.equityMarginPolicy.enforce0DteCutoffMinutes} minutes before 16:00 ET close ({cutoff.cutoffEtTime} ET).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-xs">Contract (OPRA)</TableHead>
                <TableHead className="text-xs">Expiry</TableHead>
                <TableHead className="text-right text-xs">Qty</TableHead>
                <TableHead className="text-right text-xs">Delta</TableHead>
                <TableHead className="text-right text-xs">Theta</TableHead>
                <TableHead className="text-right text-xs">Vega</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {OPTION_LEGS.map((leg) => (
                <TableRow key={leg.contract}>
                  <TableCell className="font-mono text-xs font-semibold">{leg.contract}</TableCell>
                  <TableCell>
                    <Badge variant={leg.dte === "0DTE" ? "destructive" : "secondary"} className="text-[10px]">
                      {leg.dte}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs tabular-nums">{leg.qty}</TableCell>
                  <TableCell className="text-right font-mono text-xs tabular-nums">{leg.delta.toFixed(2)}</TableCell>
                  <TableCell className="text-right font-mono text-xs tabular-nums">{leg.theta.toFixed(2)}</TableCell>
                  <TableCell className="text-right font-mono text-xs tabular-nums">{leg.vega.toFixed(2)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
