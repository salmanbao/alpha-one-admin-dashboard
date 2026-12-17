"use client";

/**
 * Daily Highlights Page (spec §4 — Analytics as Investigation workspace)
 *
 * Answers: "What happened on the selected UTC day, hour by hour, and where?"
 *
 * Layered:
 *   1. KPI strip (5 metrics) — date-reactive daily revenue / payouts / net / avg order / latest hour
 *   2. Hourly charts (4 AreaSeries) — revenue, orders, payouts, orders-by-PSP
 *   3. Breakdown tables (6 small HTML tables) — countries, PSPs, platforms,
 *      coupons, account sizes, recent orders
 *
 * Data: getDailyHighlights(tid) + hashStr from @/lib/platform/mock-data,
 * deterministically recomputed whenever the UTC date picker changes.
 */

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import { resolveTermsInString } from "@/lib/platform/terminology";
import { getDailyHighlights, hashStr } from "@/lib/platform/mock-data";
import { exportToCsv } from "@/lib/platform/export-utils";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { AreaSeries } from "@/components/platform/charts";
import { formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Calendar,
  Download,
  DollarSign,
  TrendingDown,
  TrendingUp,
  ShoppingCart,
  Clock,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";
import { TERRA } from "@/lib/chart-palette";

const HOURLY_CHART_COLORS = [TERRA.emerald, TERRA.forest, TERRA.warning, TERRA.teal];

export function DailyHighlightsPage() {
  const { runtime, tenant } = usePlatform();
  const tid = runtime.tenant?.id ?? "platform";
  const currency = runtime.tenant?.currency ?? "USD";
  const today = new Date().toISOString().slice(0, 10);
  const [date, setDate] = useState(today);

  const { data, loading, error, retry } = useAsyncMock(
    () => mockAsync(() => getDailyHighlights(tid), { delayMs: 550 }),
    [tid],
  );
  const baseH = data ?? getDailyHighlights(tid);
  const fmt = (v: number) => formatCurrency(v, currency);
  const isToday = date === today;

  // Deterministically recompute every KPI, hourly curve, and breakdown table
  // when the operator selects a different UTC date.
  const h = useMemo(() => {
    const activeDate = date || today;
    const daySeed = hashStr(`${tid}:${activeDate}`);
    const dayMultiplier =
      activeDate === today ? 1 : 0.72 + ((daySeed % 58) / 100); // 0.72x – 1.29x
    const payoutMultiplier =
      activeDate === today ? 1 : 0.65 + (((daySeed >>> 3) % 72) / 100);

    const hourlyRevenue = baseH.hourlyRevenue.map((pt, i) => {
      const hourJitter =
        activeDate === today ? 1 : 0.8 + (((daySeed + i * 29) % 42) / 100);
      return {
        hour: pt.hour,
        value: Math.max(5, Math.round(pt.value * dayMultiplier * hourJitter)),
      };
    });

    const hourlyOrders = baseH.hourlyOrders.map((pt, i) => {
      const hourJitter =
        activeDate === today ? 1 : 0.75 + (((daySeed + i * 17) % 50) / 100);
      return {
        hour: pt.hour,
        value: Math.max(1, Math.round(pt.value * dayMultiplier * hourJitter)),
      };
    });

    const hourlyPayouts = baseH.hourlyPayouts.map((pt, i) => {
      const hourJitter =
        activeDate === today ? 1 : 0.7 + (((daySeed + i * 23) % 60) / 100);
      return {
        hour: pt.hour,
        value: Math.max(0, Math.round(pt.value * payoutMultiplier * hourJitter)),
      };
    });

    const dailyRevenue =
      activeDate === today
        ? baseH.dailyRevenue
        : Math.round(hourlyRevenue.reduce((s, p) => s + p.value, 0) * 1.15 * 100) / 100;
    const dailyPayouts =
      activeDate === today
        ? baseH.dailyPayouts
        : Math.round(hourlyPayouts.reduce((s, p) => s + p.value, 0) * 1.12 * 100) / 100;
    const dailyNetRevenue = Math.round((dailyRevenue - dailyPayouts) * 100) / 100;
    const totalHourlyOrders = Math.max(1, hourlyOrders.reduce((s, p) => s + p.value, 0));
    const avgOrderValue =
      activeDate === today
        ? baseH.avgOrderValue
        : Math.round((dailyRevenue / totalHourlyOrders) * 100) / 100;
    const latestHourRevenue =
      activeDate === today
        ? baseH.latestHourRevenue
        : hourlyRevenue[hourlyRevenue.length - 1]?.value ?? baseH.latestHourRevenue;

    const topCountries = baseH.topCountries.map((c, i) => {
      const m = activeDate === today ? 1 : dayMultiplier * (0.85 + (((daySeed + i * 13) % 30) / 100));
      const orders = Math.max(1, Math.round(c.orders * m));
      return { country: c.country, orders, revenue: Math.round(orders * Math.max(25, avgOrderValue)) };
    });

    const topPSPs = baseH.topPSPs.map((p, i) => {
      const m = activeDate === today ? 1 : dayMultiplier * (0.88 + (((daySeed + i * 11) % 25) / 100));
      const orders = Math.max(1, Math.round(p.orders * m));
      return { psp: p.psp, orders, revenue: Math.round(orders * Math.max(25, avgOrderValue)) };
    });

    const topCoupons = baseH.topCoupons.map((c, i) => {
      const m = activeDate === today ? 1 : dayMultiplier * (0.8 + (((daySeed + i * 19) % 40) / 100));
      const redemptions = Math.max(1, Math.round(c.redemptions * m));
      const unitSaving = Math.round(c.savings / Math.max(1, c.redemptions));
      return { code: c.code, redemptions, savings: redemptions * unitSaving };
    });

    const purchasesByAccountSize = baseH.purchasesByAccountSize.map((p, i) => {
      const m = activeDate === today ? 1 : dayMultiplier * (0.84 + (((daySeed + i * 7) % 32) / 100));
      const count = Math.max(1, Math.round(p.count * m));
      const unitPrice = Math.round(p.revenue / Math.max(1, p.count));
      return { size: p.size, count, revenue: count * unitPrice };
    });

    const recentOrders = baseH.recentOrders.map((o, i) => {
      if (activeDate === today) return o;
      const offset = (daySeed + i * 41) % 900;
      const hr = String(23 - i * 2).padStart(2, "0");
      return {
        ...o,
        id: `ORD-${10000 + offset}`,
        amount: Math.max(25, Math.round(o.amount * (0.82 + (((daySeed + i * 17) % 35) / 100)))),
        time: `${activeDate.slice(5)} ${hr}:15 UTC`,
      };
    });

    const revDelta = activeDate === today ? 6 : ((daySeed % 21) - 8);
    const payDelta = activeDate === today ? -2 : (((daySeed >>> 2) % 19) - 9);
    const netDelta = activeDate === today ? 7 : (((daySeed >>> 4) % 23) - 8);
    const aovDelta = activeDate === today ? 3 : (((daySeed >>> 5) % 13) - 5);

    const totalPspOrders = topPSPs.reduce((s, p) => s + p.orders, 0) || 1;
    const hourlyOrdersByPSP = hourlyOrders.map((point, i) => {
      const psp = topPSPs[i % topPSPs.length];
      const share = psp.orders / totalPspOrders;
      return {
        hour: point.hour,
        value: Math.max(1, Math.round(point.value * share)),
      };
    });

    return {
      dailyRevenue,
      dailyPayouts,
      dailyNetRevenue,
      avgOrderValue,
      latestHourRevenue,
      hourlyRevenue,
      hourlyOrders,
      hourlyPayouts,
      hourlyOrdersByPSP,
      topCountries,
      topPSPs,
      topPlatforms: baseH.topPlatforms,
      topCoupons,
      purchasesByAccountSize,
      recentOrders,
      deltas: { revDelta, payDelta, netDelta, aovDelta },
    };
  }, [baseH, date, tid, today]);

  const handleExportCsv = () => {
    const activeDate = date || today;
    const rows = h.hourlyRevenue.map((revPt, i) => {
      const orders = h.hourlyOrders[i]?.value ?? 0;
      const payouts = h.hourlyPayouts[i]?.value ?? 0;
      const pspOrders = h.hourlyOrdersByPSP[i]?.value ?? 0;
      return {
        date: activeDate,
        hour: revPt.hour,
        revenue: revPt.value,
        orders,
        payouts,
        netRevenue: revPt.value - payouts,
        topPspOrders: pspOrders,
      };
    });
    exportToCsv(
      rows,
      [
        { key: "date", header: "UTC Date", value: (r) => r.date },
        { key: "hour", header: "Hour (UTC)", value: (r) => r.hour },
        { key: "revenue", header: `Revenue (${currency})`, value: (r) => r.revenue },
        { key: "orders", header: "Orders", value: (r) => r.orders },
        { key: "payouts", header: resolveTermsInString(`Payouts (${currency})`, tenant), value: (r) => r.payouts },
        { key: "netRevenue", header: `Net Revenue (${currency})`, value: (r) => r.netRevenue },
        { key: "topPspOrders", header: "Top PSP Orders", value: (r) => r.topPspOrders },
      ],
      `daily-highlights-${activeDate}.csv`,
    );
  };

  return (
    <Page>
      <PageHeader
        title="Daily Highlights (UTC)"
        description={resolveTermsInString("Hourly revenue, payouts, and operational breakdowns for the selected UTC day.", tenant)}
        icon={TrendingUp}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {!isToday && (
              <Button size="sm" variant="ghost" className="h-8 text-xs" onClick={() => setDate(today)}>
                Back to Today
              </Button>
            )}
            <div className="flex items-center gap-1.5 rounded-md border bg-card px-2 py-1 text-xs">
              <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
              <input
                type="date"
                value={date}
                max={today}
                onChange={(e) => setDate(e.target.value || today)}
                aria-label="Select date"
                className="bg-transparent text-xs font-medium outline-none"
              />
            </div>
            <Button size="sm" variant="outline" onClick={handleExportCsv}>
              <Download className="mr-1 h-4 w-4" /> Export CSV
            </Button>
          </div>
        }
      />
      <PageContent>
        <PageAsyncBoundary loading={loading} error={error} onRetry={retry} hasData={data !== undefined} loadingLabel="Loading daily highlights…">
          {!isToday && (
            <div className="flex items-center justify-between rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs">
              <span className="text-foreground">
                Viewing historical UTC snapshot for <strong className="font-mono">{date}</strong>. All KPIs, hourly curves, and breakdown tables are scoped to this date.
              </span>
              <Badge variant="outline" className="text-[10px]">Historical UTC</Badge>
            </div>
          )}

          {/* 1. KPI strip */}
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-5">
            <MetricCard label="Daily Revenue" value={fmt(h.dailyRevenue)} delta={h.deltas.revDelta} deltaLabel="vs prior day" icon={DollarSign} tone="positive" />
            <MetricCard label={resolveTermsInString("Daily Payouts", tenant)} value={fmt(h.dailyPayouts)} delta={h.deltas.payDelta} deltaLabel="vs prior day" icon={TrendingDown} tone="warning" />
            <MetricCard label="Daily Net Revenue" value={fmt(h.dailyNetRevenue)} delta={h.deltas.netDelta} deltaLabel="vs prior day" icon={TrendingUp} tone={h.dailyNetRevenue >= 0 ? "positive" : "negative"} />
            <MetricCard label="Avg Order Value" value={fmt(h.avgOrderValue)} delta={h.deltas.aovDelta} deltaLabel="vs prior day" icon={ShoppingCart} />
            <MetricCard label={isToday ? "Latest Hour Revenue" : "Final Hour (23:00 UTC)"} value={fmt(h.latestHourRevenue)} icon={Clock} tone="positive" />
          </div>

          {/* 2. Hourly charts */}
          <div className="grid gap-4 lg:grid-cols-2">
            <ChartCard title="Hourly Revenue" subtitle={`Total revenue per hour on ${date} — ${currency}`}>
              <AreaSeries data={h.hourlyRevenue} xKey="hour" yKey="value" color={HOURLY_CHART_COLORS[0]} height={220} formatValue={(v) => fmt(v)} />
            </ChartCard>
            <ChartCard title="Hourly Orders" subtitle={`Order count per hour on ${date}`}>
              <AreaSeries data={h.hourlyOrders} xKey="hour" yKey="value" color={HOURLY_CHART_COLORS[1]} height={220} formatValue={(v) => String(v)} />
            </ChartCard>
            <ChartCard title={resolveTermsInString("Hourly Payouts", tenant)} subtitle={resolveTermsInString(`Payout amount per hour on ${date} — ${currency}`, tenant)}>
              <AreaSeries data={h.hourlyPayouts} xKey="hour" yKey="value" color={HOURLY_CHART_COLORS[2]} height={220} formatValue={(v) => fmt(v)} />
            </ChartCard>
            <ChartCard title="Hourly Orders by PSP" subtitle="Top PSP share per hour">
              <AreaSeries data={h.hourlyOrdersByPSP} xKey="hour" yKey="value" color={HOURLY_CHART_COLORS[3]} height={220} formatValue={(v) => String(v)} />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {h.topPSPs.map((p, i) => (
                  <span key={p.psp} className="inline-flex items-center gap-1.5 text-[10px] text-muted-foreground">
                    <span className="h-2 w-2 rounded-sm" style={{ background: HOURLY_CHART_COLORS[i % HOURLY_CHART_COLORS.length] }} />
                    {p.psp}
                  </span>
                ))}
              </div>
            </ChartCard>
          </div>

          {/* 3. Breakdown tables — small HTML tables */}
          <div className="grid gap-4 lg:grid-cols-2">
            <SimpleTable title="Top Countries" headers={["Country", "Orders", "Revenue"]}>
              {h.topCountries.map((c) => (
                <tr key={c.country}>
                  <td className="px-3 py-2 text-sm text-foreground">{c.country}</td>
                  <td className="px-3 py-2 text-right text-sm tabular-nums text-foreground">{c.orders}</td>
                  <td className="px-3 py-2 text-right text-sm tabular-nums text-foreground">{fmt(c.revenue)}</td>
                </tr>
              ))}
            </SimpleTable>

            <SimpleTable title="Top PSPs" headers={["PSP", "Orders", "Revenue"]}>
              {h.topPSPs.map((p) => (
                <tr key={p.psp}>
                  <td className="px-3 py-2 text-sm text-foreground">{p.psp}</td>
                  <td className="px-3 py-2 text-right text-sm tabular-nums text-foreground">{p.orders}</td>
                  <td className="px-3 py-2 text-right text-sm tabular-nums text-foreground">{fmt(p.revenue)}</td>
                </tr>
              ))}
            </SimpleTable>

            <SimpleTable title="Top Platforms" headers={["Platform", "Accounts", "Share"]}>
              {h.topPlatforms.map((p) => (
                <tr key={p.platform}>
                  <td className="px-3 py-2 text-sm text-foreground">{p.platform}</td>
                  <td className="px-3 py-2 text-right text-sm tabular-nums text-foreground">{p.accounts}</td>
                  <td className="px-3 py-2 text-right text-sm tabular-nums text-foreground">{p.pct}%</td>
                </tr>
              ))}
            </SimpleTable>

            <SimpleTable title="Top Coupons" headers={["Code", "Redemptions", "Savings"]}>
              {h.topCoupons.map((c) => (
                <tr key={c.code}>
                  <td className="px-3 py-2 text-sm text-foreground">
                    <Badge variant="outline" className="text-[10px]">{c.code}</Badge>
                  </td>
                  <td className="px-3 py-2 text-right text-sm tabular-nums text-foreground">{c.redemptions}</td>
                  <td className="px-3 py-2 text-right text-sm tabular-nums text-emerald-600">−{fmt(c.savings)}</td>
                </tr>
              ))}
            </SimpleTable>

            <SimpleTable title="Purchases by Account Size" headers={["Size", "Count", "Revenue"]}>
              {h.purchasesByAccountSize.map((p) => (
                <tr key={p.size}>
                  <td className="px-3 py-2 text-sm text-foreground">{p.size}</td>
                  <td className="px-3 py-2 text-right text-sm tabular-nums text-foreground">{p.count}</td>
                  <td className="px-3 py-2 text-right text-sm tabular-nums text-foreground">{fmt(p.revenue)}</td>
                </tr>
              ))}
            </SimpleTable>

            <SimpleTable title="Recent Orders" headers={["Order", "Customer", "Challenge", "Amount", "PSP", "Time"].map((hdr) => resolveTermsInString(hdr, tenant))}>
              {h.recentOrders.map((o) => (
                <tr key={o.id}>
                  <td className="px-3 py-2 text-xs font-medium text-foreground">{o.id}</td>
                  <td className="px-3 py-2 text-xs text-foreground">{o.customer}</td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">{resolveTermsInString(o.challenge, tenant)}</td>
                  <td className="px-3 py-2 text-right text-xs tabular-nums text-foreground">{fmt(o.amount)}</td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">{o.psp}</td>
                  <td className="px-3 py-2 text-right text-xs text-muted-foreground">{o.time}</td>
                </tr>
              ))}
            </SimpleTable>
          </div>

          <p className="text-xs text-muted-foreground">
            All times are in UTC. Values shown for {date || today}.
          </p>
        </PageAsyncBoundary>
      </PageContent>
    </Page>
  );
}

/* ---------- Local helpers ---------- */

function ChartCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border bg-card p-4">
      <div className="mb-2">
        <p className="text-sm font-medium text-foreground">{title}</p>
        <p className="text-xs text-muted-foreground">{subtitle}</p>
      </div>
      {children}
    </div>
  );
}

function SimpleTable({
  title,
  headers,
  children,
  className,
}: {
  title: string;
  headers: string[];
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("rounded-lg border bg-card", className)}>
      <div className="border-b px-3 py-2">
        <p className="text-sm font-medium text-foreground">{title}</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="bg-muted/40">
              {headers.map((header) => (
                <th
                  key={header}
                  className="px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
                >
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">{children}</tbody>
        </table>
      </div>
    </div>
  );
}
