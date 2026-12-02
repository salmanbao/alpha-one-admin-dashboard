"use client";

import { useMemo, useState } from "react";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  formatPercentValue,
  formatSignedCurrencyValue,
  summarizeTradePerformance,
  type TraderTradeRecord,
} from "@pfaas/platform-core";
import {
  getFirstFundedTrader,
  getTraderAccounts,
  getTraderForUser,
  hashStr,
} from "@/lib/platform/mock-data";
import { Page, PageHeader, PageContent, MetricCard } from "@/components/platform/page";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { AreaSeries, BarSeries } from "@/components/platform/charts";
import { TERRA } from "@/lib/chart-palette";
import { formatCurrency } from "@/components/platform/status";
import { PageAsyncBoundary } from "@/components/platform/guards";
import { TrendingUp, Target, Activity, Percent, Download } from "lucide-react";
import { useAsyncMock, mockAsync } from "@/lib/platform/async-mock";

const SYMBOLS = ["EURUSD", "XAUUSD", "NAS100", "GBPUSD", "USDJPY"] as const;
const SESSIONS: TraderTradeRecord["session"][] = ["London", "New York", "Overlap", "Asian"];

function buildAccountTrades(accountId: string, balance: number): TraderTradeRecord[] {
  const seed = hashStr(accountId);
  const scale = Math.max(0.4, balance / 100_000);
  return Array.from({ length: 18 }, (_, i) => {
    const raw = Math.sin((seed + i * 7) * 0.85) + 0.25;
    const isWin = raw >= 0;
    const netPnl = Number(((isWin ? 420 + (i % 4) * 140 : -(240 + (i % 3) * 85)) * scale).toFixed(2));
    return {
      id: `${accountId}-T${i + 1}`,
      symbol: SYMBOLS[(seed + i) % SYMBOLS.length],
      side: (seed + i) % 2 === 0 ? "BUY" : "SELL",
      netPnl,
      rMultiple: isWin ? Number((1.4 + (i % 3) * 0.45).toFixed(2)) : -1,
      durationMins: 45 + ((seed + i * 19) % 180),
      session: SESSIONS[(seed + i) % SESSIONS.length],
      closedAt: new Date(Date.UTC(2026, 10, 1 + i, 13, 30)).toISOString(),
    };
  });
}

export function TraderPerformancePage() {
  const { runtime, user } = usePlatform();
  const currency = runtime.tenant?.currency ?? "USD";
  const linkedTrader = getTraderForUser(user);
  const trader = linkedTrader ?? getFirstFundedTrader(runtime.tenant?.id ?? "tenant-alpha");
  const accounts = trader ? getTraderAccounts(trader.id) : [];

  const [selectedAccountId, setSelectedAccountId] = useState<string>(accounts[0]?.id ?? "");
  const activeAccount =
    accounts.find((a) => a.id === selectedAccountId) ?? accounts[0];

  const trades = useMemo(
    () => buildAccountTrades(activeAccount?.id ?? "ACC-DEFAULT", activeAccount?.balance ?? 100_000),
    [activeAccount?.id, activeAccount?.balance],
  );
  const summary = useMemo(() => summarizeTradePerformance(trades), [trades]);

  const equitySeries = useMemo(() => {
    let running = Math.max(10_000, (activeAccount?.balance ?? 100_000) - summary.netPnlUsd);
    return trades.map((t, i) => {
      running += t.netPnl;
      return { date: `T${i + 1}`, value: Math.round(running) };
    });
  }, [activeAccount?.balance, summary.netPnlUsd, trades]);

  const { data, loading, error, retry } = useAsyncMock(
    () => mockAsync(() => ({ equity: equitySeries }), { delayMs: 250 }),
    [activeAccount?.id],
  );
  const equityCurve = data?.equity ?? equitySeries;

  const exportCsv = () => {
    const header = "TradeID,Symbol,Side,Session,NetPnL,RMultiple,ClosedAt\n";
    const rows = trades
      .map((t) => [t.id, t.symbol, t.side, t.session, t.netPnl, t.rMultiple ?? "", t.closedAt].join(","))
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeAccount?.login ?? "trader"}-performance.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Page>
      <PageHeader
        title="Performance Analytics"
        description="Statistical edge, expectancy, Long vs Short attribution, and session breakdown."
        icon={TrendingUp}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {accounts.length > 0 ? (
              <select
                aria-label="Select trading account"
                value={activeAccount?.id ?? ""}
                onChange={(e) => setSelectedAccountId(e.target.value)}
                className="h-9 rounded-lg border bg-background px-3 text-xs font-medium"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    #{a.login} · {a.platform} ({a.phase})
                  </option>
                ))}
              </select>
            ) : null}
            <Button size="sm" variant="outline" onClick={exportCsv}>
              <Download className="mr-1.5 h-4 w-4" />
              Export CSV
            </Button>
          </div>
        }
      />
      <PageContent>
        <PageAsyncBoundary
          loading={loading}
          error={error}
          onRetry={retry}
          hasData={data !== undefined}
          loadingLabel="Loading performance…"
        >
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <MetricCard
              label="Total Realized P&L"
              value={formatCurrency(summary.netPnlUsd, currency)}
              icon={TrendingUp}
              tone={summary.netPnlUsd >= 0 ? "positive" : "negative"}
            />
            <MetricCard
              label="Win Rate"
              value={formatPercentValue(summary.winRatePct, 1)}
              icon={Target}
              tone="positive"
              deltaLabel={`${summary.wins}W / ${summary.losses}L`}
            />
            <MetricCard
              label="Profit Factor"
              value={summary.profitFactor.toFixed(2)}
              icon={Percent}
              tone="positive"
              deltaLabel={`Avg ${summary.avgRMultiple}R per trade`}
            />
            <MetricCard
              label="Expectancy / Trade"
              value={formatSignedCurrencyValue(summary.expectancyUsd, currency)}
              icon={Activity}
              deltaLabel={`${summary.totalTrades} closed trades`}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Equity Curve (Account #{activeAccount?.login ?? "Demo"})</CardTitle>
              </CardHeader>
              <CardContent>
                <AreaSeries
                  data={equityCurve}
                  xKey="date"
                  yKey="value"
                  color={TERRA.forest}
                  height={230}
                  formatValue={(v) => formatCurrency(v, currency)}
                />
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Net P&L by Symbol</CardTitle>
              </CardHeader>
              <CardContent>
                <BarSeries
                  data={summary.bySymbol.map((s) => ({ symbol: s.symbol, pnl: s.netPnl }))}
                  xKey="symbol"
                  yKey="pnl"
                  color={TERRA.amber}
                  height={230}
                  formatValue={(v) => formatCurrency(v, currency)}
                />
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Direction & Streak Metrics</CardTitle>
                <CardDescription>Long vs Short win rate and excursion averages</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                  <div><p className="text-muted-foreground">Avg win</p><p className="font-medium text-emerald-600">{formatSignedCurrencyValue(summary.avgWinUsd, currency)}</p></div>
                  <div><p className="text-muted-foreground">Avg loss</p><p className="font-medium text-rose-600">{formatSignedCurrencyValue(summary.avgLossUsd, currency)}</p></div>
                  <div><p className="text-muted-foreground">Long (BUY) WR</p><p className="font-medium">{summary.longWinRatePct}%</p></div>
                  <div><p className="text-muted-foreground">Short (SELL) WR</p><p className="font-medium">{summary.shortWinRatePct}%</p></div>
                  <div><p className="text-muted-foreground">Long P&L</p><p className="font-medium text-emerald-600">{formatSignedCurrencyValue(summary.longPnlUsd, currency)}</p></div>
                  <div><p className="text-muted-foreground">Short P&L</p><p className="font-medium">{formatSignedCurrencyValue(summary.shortPnlUsd, currency)}</p></div>
                  <div><p className="text-muted-foreground">Max win streak</p><p className="font-medium text-emerald-600">{summary.maxConsecutiveWins}</p></div>
                  <div><p className="text-muted-foreground">Avg hold</p><p className="font-medium">{summary.avgDurationMins}m</p></div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">Session Attribution</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="divide-y text-xs">
                  {summary.bySession.map((sess) => (
                    <div key={sess.session} className="flex items-center justify-between py-2">
                      <span className="font-medium">{sess.session}</span>
                      <span className="text-muted-foreground">{sess.trades} trades · {sess.winRatePct}% WR</span>
                      <span className={`font-mono font-semibold ${sess.netPnl >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                        {formatSignedCurrencyValue(sess.netPnl, currency)}
                      </span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        </PageAsyncBoundary>
      </PageContent>
    </Page>
  );
}
