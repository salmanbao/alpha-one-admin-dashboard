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
import { TraderSignedBarChart } from "@/components/charts/trader-analytics-charts";
import { TraderDetailDrawer, TraderEmptyState } from "@/components/trader/page-micro-states";
import { useTenantArchetype } from "@/lib/use-tenant-archetype";

interface OptionLeg {
  contract: string;
  dte: string;
  qty: number;
  delta: number;
  gamma: number;
  theta: number;
  vega: number;
}

const OPTION_LEGS: OptionLeg[] = [
  { contract: "SPY 261220C00605000", dte: "0DTE", qty: 4, delta: 0.42, gamma: 0.08, theta: -0.65, vega: 0.14 },
  { contract: "AAPL 270115C00250000", dte: "26DTE", qty: 2, delta: 0.56, gamma: 0.03, theta: -0.18, vega: 0.31 },
  { contract: "NVDA 261220P00135000", dte: "0DTE", qty: -3, delta: -0.29, gamma: -0.05, theta: 0.44, vega: -0.11 },
];

export function OptionsGreeksPage() {
  const { ops } = useTenantArchetype();
  const [etTime, setEtTime] = useState("15:18");
  const [expiryFilter, setExpiryFilter] = useState<"ALL" | "0DTE" | "MULTI">("ALL");
  const [selectedLeg, setSelectedLeg] = useState<OptionLeg | null>(null);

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

  const visibleLegs = useMemo(
    () =>
      OPTION_LEGS.filter((leg) =>
        expiryFilter === "ALL"
          ? true
          : expiryFilter === "0DTE"
            ? leg.dte === "0DTE"
            : leg.dte !== "0DTE",
      ),
    [expiryFilter],
  );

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

  const portfolioDelta = visibleLegs.reduce((s, l) => s + l.qty * l.delta * 100, 0);
  const portfolioGamma = visibleLegs.reduce((s, l) => s + l.qty * l.gamma * 100, 0);
  const portfolioTheta = visibleLegs.reduce((s, l) => s + l.qty * l.theta * 100, 0);
  const portfolioVega = visibleLegs.reduce((s, l) => s + l.qty * l.vega * 100, 0);

  const greeksChartData = useMemo(
    () =>
      visibleLegs.map((l) => ({
        contract: l.contract.split(" ")[0],
        netDelta: Number((l.qty * l.delta * 100).toFixed(1)),
        dailyTheta: Number((l.qty * l.theta * 100).toFixed(1)),
      })),
    [visibleLegs],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Options Greeks Monitor & 0DTE Auto-Close Guard"
        description="Real-time OPRA portfolio Delta, Gamma, Theta, and Vega exposure with automated 0DTE liquidation cutoffs prior to 16:00 ET settlement."
        breadcrumbs={[
          { label: "Dashboard", href: "/" },
          { label: "Options Greeks Monitor & 0DTE Auto-Close Guard" },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {(["ALL", "0DTE", "MULTI"] as const).map((tab) => (
              <Button
                key={tab}
                type="button"
                variant={expiryFilter === tab ? "default" : "outline"}
                size="sm"
                className="h-8 text-xs"
                onClick={() => setExpiryFilter(tab)}
              >
                {tab === "ALL" ? "All Expiries" : tab === "0DTE" ? "0DTE Only" : "Multi-Day"}
              </Button>
            ))}
            <Button variant="outline" size="sm" asChild>
              <Link href="/equities-margin">
                <ArrowLeft className="me-1.5 h-3.5 w-3.5 rtl:rotate-180" />
                Back to Buying-Power
              </Link>
            </Button>
          </div>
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

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Net Delta Exposure by Underlying (Shares Eq.)</CardTitle>
            <CardDescription>Interactive hover breakdown of directional Greek exposure</CardDescription>
          </CardHeader>
          <CardContent>
            {greeksChartData.length === 0 ? (
              <TraderEmptyState
                title="No active option contracts"
                description="Switch the expiry filter to inspect multi-day or 0DTE OPRA legs."
              />
            ) : (
              <TraderSignedBarChart
                data={greeksChartData}
                xKey="contract"
                yKey="netDelta"
                unit=" Δ"
                testId="recharts-options-delta"
              />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Daily Theta Decay Impact ($/Day)</CardTitle>
            <CardDescription>Net time-decay bleed vs positive short-premium carry</CardDescription>
          </CardHeader>
          <CardContent>
            {greeksChartData.length === 0 ? (
              <TraderEmptyState
                title="No Theta decay exposure"
                description="Open an OPRA contract to visualize daily time-decay attribution."
              />
            ) : (
              <TraderSignedBarChart
                data={greeksChartData}
                xKey="contract"
                yKey="dailyTheta"
                unit=" USD"
                testId="recharts-options-theta"
              />
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Active OPRA Option Legs &amp; Greeks Breakdown</CardTitle>
          <CardDescription>
            Current NY ET time: {etTime} · 0DTE positions auto-close {ops.equityMarginPolicy.enforce0DteCutoffMinutes} minutes before 16:00 ET close ({cutoff.cutoffEtTime} ET). Click any row to inspect leg risk.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {visibleLegs.length === 0 ? (
            <TraderEmptyState
              title="No matching option legs"
              description="Reset the expiry filter to see all active OPRA positions."
              action={
                <Button size="sm" variant="outline" onClick={() => setExpiryFilter("ALL")}>
                  Show all expiries
                </Button>
              }
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs">Contract (OPRA)</TableHead>
                  <TableHead className="text-xs">Expiry</TableHead>
                  <TableHead className="text-end text-xs">Qty</TableHead>
                  <TableHead className="text-end text-xs">Delta</TableHead>
                  <TableHead className="text-end text-xs">Theta</TableHead>
                  <TableHead className="text-end text-xs">Vega</TableHead>
                  <TableHead className="text-end text-xs">Inspect</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleLegs.map((leg) => (
                  <TableRow
                    key={leg.contract}
                    className="cursor-pointer hover:bg-muted/40"
                    onClick={() => setSelectedLeg(leg)}
                  >
                    <TableCell className="font-mono text-xs font-semibold">{leg.contract}</TableCell>
                    <TableCell>
                      <Badge variant={leg.dte === "0DTE" ? "destructive" : "secondary"} className="text-[10px]">
                        {leg.dte}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-end font-mono text-xs tabular-nums">{leg.qty}</TableCell>
                    <TableCell className="text-end font-mono text-xs tabular-nums">{leg.delta.toFixed(2)}</TableCell>
                    <TableCell className="text-end font-mono text-xs tabular-nums">{leg.theta.toFixed(2)}</TableCell>
                    <TableCell className="text-end font-mono text-xs tabular-nums">{leg.vega.toFixed(2)}</TableCell>
                    <TableCell className="text-end">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedLeg(leg);
                        }}
                      >
                        Details
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <TraderDetailDrawer
        open={Boolean(selectedLeg)}
        onOpenChange={(open) => !open && setSelectedLeg(null)}
        title={selectedLeg ? `OPRA Leg · ${selectedLeg.contract}` : "Contract Details"}
        subtitle={
          selectedLeg
            ? `${selectedLeg.dte} · ${selectedLeg.qty > 0 ? "Long" : "Short"} ${Math.abs(selectedLeg.qty)} contracts`
            : undefined
        }
        footer={
          <Button size="sm" variant="outline" onClick={() => setSelectedLeg(null)}>
            Close
          </Button>
        }
      >
        {selectedLeg ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-lg border p-3">
                <div className="text-[11px] text-muted-foreground">Share-Eq. Delta</div>
                <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                  {(selectedLeg.qty * selectedLeg.delta * 100).toFixed(1)}
                </div>
              </div>
              <div className="rounded-lg border p-3">
                <div className="text-[11px] text-muted-foreground">Gamma Exposure</div>
                <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                  {(selectedLeg.qty * selectedLeg.gamma * 100).toFixed(1)}
                </div>
              </div>
              <div className="rounded-lg border p-3">
                <div className="text-[11px] text-muted-foreground">Daily Theta ($)</div>
                <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                  ${(selectedLeg.qty * selectedLeg.theta * 100).toFixed(0)}/day
                </div>
              </div>
              <div className="rounded-lg border p-3">
                <div className="text-[11px] text-muted-foreground">Vega ($ / 1% IV)</div>
                <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                  ${(selectedLeg.qty * selectedLeg.vega * 100).toFixed(0)}
                </div>
              </div>
            </div>
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs leading-relaxed">
              <strong>0DTE Cutoff Policy:</strong> Contracts expiring today are auto-flattened{" "}
              {ops.equityMarginPolicy.enforce0DteCutoffMinutes} minutes prior to 16:00 ET ({cutoff.cutoffEtTime} ET)
              to avoid exercise/assignment risk.
            </div>
          </div>
        ) : null}
      </TraderDetailDrawer>
    </div>
  );
}
