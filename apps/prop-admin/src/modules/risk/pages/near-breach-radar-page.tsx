"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRightLeft,
  BellRing,
  ShieldAlert,
  ShieldOff,
} from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { usePlatform } from "@/lib/platform/platform-context";
import { rankNearBreachAccounts } from "@/lib/platform/trader-desk-logic";
import {
  sendNearBreachPing,
  toggleNearBreachFlattenOnly,
  toggleNearBreachRouting,
  useTraderDeskStore,
} from "@/lib/platform/trader-desk-store";

export function NearBreachRadarPage() {
  const { tenant } = usePlatform();
  const store = useTraderDeskStore();
  const [urgencyFilter, setUrgencyFilter] = useState<"all" | "critical" | "warning" | "watch">("all");
  const [pingChannel, setPingChannel] = useState<"Telegram + Push" | "Email + Push" | "SMS Urgent">("Telegram + Push");

  const ranked = useMemo(() => {
    const list = rankNearBreachAccounts(store.nearBreachWatchlist);
    return urgencyFilter === "all" ? list : list.filter((c) => c.urgency === urgencyFilter);
  }, [store.nearBreachWatchlist, urgencyFilter]);

  const criticalCount = store.nearBreachWatchlist.filter(
    (c) => Math.min(c.dailyLossLimitPct - c.dailyLossUsedPct, c.maxDdLimitPct - c.maxDdUsedPct) <= 0.6,
  ).length;
  const flattenArmedCount = store.nearBreachWatchlist.filter((c) => c.flattenOnly).length;
  const totalAtRiskCapital = store.nearBreachWatchlist.reduce((s, c) => s + c.accountSizeUsd, 0);

  return (
    <Page>
      <PageHeader
        title="Live Near-Breach Watchlist & Intervention Radar"
        description="Real-time watchlist ranking active accounts within 0.5%–1.5% of Daily Loss Limit or Max Drawdown, sorted by tightest headroom and account size."
        icon={Activity}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select value={pingChannel} onValueChange={(v) => setPingChannel(v as typeof pingChannel)}>
              <SelectTrigger className="h-8 w-40 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Telegram + Push">Telegram + Push</SelectItem>
                <SelectItem value="Email + Push">Email + Push</SelectItem>
                <SelectItem value="SMS Urgent">SMS Urgent</SelectItem>
              </SelectContent>
            </Select>
            <Select value={urgencyFilter} onValueChange={(v) => setUrgencyFilter(v as typeof urgencyFilter)}>
              <SelectTrigger className="h-8 w-36 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Urgencies</SelectItem>
                <SelectItem value="critical">Critical (&le;0.6%)</SelectItem>
                <SelectItem value="warning">Warning (&le;1.2%)</SelectItem>
                <SelectItem value="watch">Watch (&gt;1.2%)</SelectItem>
              </SelectContent>
            </Select>
          </div>
        }
      />
      <PageContent className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Critical Near-Breach (&le;0.6%)"
            value={criticalCount}
            deltaLabel="Immediate intervention zone"
            tone={criticalCount > 0 ? "negative" : "positive"}
            icon={ShieldAlert}
          />
          <MetricCard
            label="Monitored Accounts"
            value={store.nearBreachWatchlist.length}
            deltaLabel="Within 1.5% of hard stop"
            tone="warning"
            icon={AlertTriangle}
          />
          <MetricCard
            label="Flatten-Only Armed"
            value={flattenArmedCount}
            deltaLabel="New entries blocked"
            tone="default"
            icon={ShieldOff}
          />
          <MetricCard
            label="At-Risk Funded Capital"
            value={formatCurrency(totalAtRiskCapital, tenant.currency)}
            deltaLabel="Combined watchlist allocation"
            tone="default"
            icon={Activity}
          />
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Active Drawdown Headroom Watchlist</CardTitle>
            <CardDescription className="text-xs">
              Execute 1-click preventative trader pings, arm Flatten-Only mode, or shift live order routing to A-Book hedging.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-y border-border bg-muted/40 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Trader &amp; Account</th>
                    <th className="px-4 py-2.5 text-right">Size &amp; Floating P&amp;L</th>
                    <th className="px-4 py-2.5 text-right">Daily Loss Headroom</th>
                    <th className="px-4 py-2.5 text-right">Max DD Headroom</th>
                    <th className="px-4 py-2.5">Book &amp; State</th>
                    <th className="px-4 py-2.5 text-right">1-Click Interventions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {ranked.map((row) => {
                    const lastPing = store.nearBreachPingsSent[row.accountId];
                    return (
                      <tr key={row.accountId} className="hover:bg-muted/20">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-foreground">{row.traderName}</span>
                            <Badge
                              variant="outline"
                              className={
                                row.urgency === "critical"
                                  ? "border-rose-500/40 text-rose-700 dark:text-rose-400 text-[10px] uppercase"
                                  : row.urgency === "warning"
                                    ? "border-amber-500/40 text-amber-700 dark:text-amber-400 text-[10px] uppercase"
                                    : "text-[10px] uppercase"
                              }
                            >
                              {row.urgency}
                            </Badge>
                          </div>
                          <div className="font-mono text-[10.5px] text-muted-foreground">
                            {row.accountId}
                            {lastPing ? ` · Pinged (${lastPing.split(" @ ")[0]})` : ""}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          <div className="font-semibold">{formatCurrency(row.accountSizeUsd, tenant.currency)}</div>
                          <div className="text-rose-600 dark:text-rose-400">
                            {formatCurrency(row.floatingPnlUsd, tenant.currency)}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          <div className={row.dailyHeadroomPct <= 0.6 ? "font-bold text-rose-600" : "font-semibold"}>
                            {row.dailyHeadroomPct.toFixed(2)}% left
                          </div>
                          <div className="text-[10.5px] text-muted-foreground">
                            {row.dailyLossUsedPct.toFixed(2)}% / {row.dailyLossLimitPct.toFixed(1)}%
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          <div className={row.maxDdHeadroomPct <= 0.6 ? "font-bold text-rose-600" : "font-semibold"}>
                            {row.maxDdHeadroomPct.toFixed(2)}% left
                          </div>
                          <div className="text-[10.5px] text-muted-foreground">
                            {row.maxDdUsedPct.toFixed(2)}% / {row.maxDdLimitPct.toFixed(1)}%
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1">
                            <Badge variant={row.routingMode === "A-Book" ? "default" : "secondary"} className="text-[10px]">
                              {row.routingMode}
                            </Badge>
                            {row.flattenOnly ? (
                              <Badge variant="destructive" className="text-[10px]">
                                Flatten-Only
                              </Badge>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex flex-wrap justify-end gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 gap-1 px-2 text-[11px]"
                              onClick={() => {
                                sendNearBreachPing(row.accountId, pingChannel);
                                toast({
                                  title: `Drawdown Alert Sent (${row.traderName})`,
                                  description: `Dispatched urgent ${row.tightestHeadroomPct.toFixed(2)}% headroom ping via ${pingChannel}.`,
                                });
                              }}
                            >
                              <BellRing className="h-3 w-3" />
                              Ping Trader
                            </Button>
                            <Button
                              size="sm"
                              variant={row.flattenOnly ? "destructive" : "outline"}
                              className="h-7 gap-1 px-2 text-[11px]"
                              onClick={() => {
                                toggleNearBreachFlattenOnly(row.accountId);
                                toast({
                                  title: row.flattenOnly ? "Flatten-Only Cleared" : "Flatten-Only Armed",
                                  description: `${row.accountId} (${row.traderName}) updated on bridge risk gate.`,
                                });
                              }}
                            >
                              <ShieldOff className="h-3 w-3" />
                              {row.flattenOnly ? "Unlock" : "Flatten-Only"}
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              className="h-7 gap-1 px-2 text-[11px]"
                              onClick={() => {
                                toggleNearBreachRouting(row.accountId);
                                toast({
                                  title: `Routing Swapped (${row.accountId})`,
                                  description: `Account shifted to ${row.routingMode === "A-Book" ? "B-Book" : "A-Book"} execution.`,
                                });
                              }}
                            >
                              <ArrowRightLeft className="h-3 w-3" />
                              {row.routingMode === "A-Book" ? "To B-Book" : "Hedge A-Book"}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </PageContent>
    </Page>
  );
}
