"use client";

import { useMemo, useSyncExternalStore } from "react";
import {
  formatDisplayCurrency,
  getPredictionMarketsVersion,
  getUiPreferencesVersion,
  readPredictionMarketsState,
  readUiPreferences,
  resetPredictionMarkets,
  subscribePredictionMarkets,
  subscribeUiPreferences,
  updatePredictionEventStatus,
  type PredictionEventStatus,
} from "@pfaas/platform-core";
import { Activity, PauseCircle, PlayCircle, RotateCcw, ShieldAlert, TrendingUp, Zap } from "lucide-react";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";

export function PredictionMarketsDeskPage() {
  const version = useSyncExternalStore(
    subscribePredictionMarkets,
    getPredictionMarketsVersion,
    () => 0,
  );
  const uiVersion = useSyncExternalStore(
    subscribeUiPreferences,
    getUiPreferencesVersion,
    () => 0,
  );

  const state = useMemo(() => {
    void version;
    return readPredictionMarketsState();
  }, [version]);

  const currency = useMemo(() => {
    void uiVersion;
    return readUiPreferences().currency;
  }, [uiVersion]);

  const openEvents = state.events.filter((e) => e.status === "open").length;
  const totalVolume = state.events.reduce((s, e) => s + e.volumeUsd, 0);
  const totalExposure = state.events.reduce((s, e) => s + e.firmExposureUsd, 0);
  const totalCap = state.events.reduce((s, e) => s + e.maxExposureUsd, 0);
  const utilizationPct = totalCap > 0 ? Math.round((totalExposure / totalCap) * 100) : 0;

  const setStatus = (eventId: string, ticker: string, status: PredictionEventStatus) => {
    updatePredictionEventStatus(eventId, { status });
    toast({
      title: `${ticker} set to ${status.toUpperCase()}`,
      description:
        status === "paused"
          ? "Trader order tickets are immediately halted for this event contract."
          : status === "settled"
            ? "Contract marked settled and closed for new positions."
            : "Live YES/NO order entry resumed in Trader Portal.",
    });
  };

  return (
    <Page>
      <PageHeader
        title="Prediction Markets Risk Desk"
        description="Monitor binary event-contract open interest, net firm exposure limits, and live trader ticket status synced to the Trader Portal."
        icon={Zap}
        actions={
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              resetPredictionMarkets();
              toast({
                title: "Event contracts reset",
                description: "Restored default prediction market liquidity and open status.",
              });
            }}
            className="gap-1.5 whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Markets
          </Button>
        }
      />

      <PageContent>
        <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Active Event Contracts"
            value={`${openEvents} / ${state.events.length}`}
            deltaLabel="Live in Trader Portal"
            icon={Zap}
            tone="positive"
          />
          <MetricCard
            label="Cumulative Event Volume"
            value={formatDisplayCurrency(totalVolume, currency, { compact: true })}
            deltaLabel={`${state.positions.length} active trader tickets`}
            icon={TrendingUp}
          />
          <MetricCard
            label="Net Firm Exposure"
            value={formatDisplayCurrency(totalExposure, currency, { compact: true })}
            deltaLabel={`Cap ${formatDisplayCurrency(totalCap, currency, { compact: true })}`}
            icon={Activity}
          />
          <MetricCard
            label="Exposure Utilization"
            value={`${utilizationPct}%`}
            deltaLabel={utilizationPct > 70 ? "Elevated risk" : "Within risk budget"}
            tone={utilizationPct > 70 ? "warning" : "positive"}
            icon={ShieldAlert}
          />
        </div>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Listed Binary Event Contracts</CardTitle>
            <CardDescription className="text-xs">
              Halting or resuming a contract immediately enforces ticket availability on Trader Portal &ldquo;/prediction-markets&rdquo;.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {state.events.map((ev) => {
              const expPct =
                ev.maxExposureUsd > 0
                  ? Math.min(100, Math.round((ev.firmExposureUsd / ev.maxExposureUsd) * 100))
                  : 0;
              return (
                <div
                  key={ev.id}
                  data-testid={`pm-desk-event-${ev.id}`}
                  className="flex flex-col gap-3 rounded-lg border bg-card p-4 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] font-semibold">
                        {ev.ticker}
                      </span>
                      <span className="text-[11px] font-medium text-muted-foreground">
                        {ev.category}
                      </span>
                      <span
                        className={cn(
                          "rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase",
                          ev.status === "open"
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : ev.status === "paused"
                              ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                              : "bg-muted text-muted-foreground",
                        )}
                      >
                        {ev.status}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-foreground">{ev.question}</p>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground tabular-nums">
                      <span>
                        YES <strong className="text-emerald-600 dark:text-emerald-400">{ev.yesPriceCents}¢</strong> / NO{" "}
                        <strong className="text-rose-600 dark:text-rose-400">{100 - ev.yesPriceCents}¢</strong>
                      </span>
                      <span>
                        Volume{" "}
                        <strong className="text-foreground">
                          {formatDisplayCurrency(ev.volumeUsd, currency, { compact: true })}
                        </strong>
                      </span>
                      <span>
                        Exposure{" "}
                        <strong className="text-foreground">
                          {formatDisplayCurrency(ev.firmExposureUsd, currency, { decimals: 0 })} /{" "}
                          {formatDisplayCurrency(ev.maxExposureUsd, currency, { decimals: 0 })}
                        </strong>{" "}
                        ({expPct}%)
                      </span>
                      <span className="truncate">Oracle: {ev.resolutionSource}</span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {ev.status === "open" ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1.5 whitespace-nowrap text-amber-700 hover:text-amber-800 dark:text-amber-300"
                        onClick={() => setStatus(ev.id, ev.ticker, "paused")}
                      >
                        <PauseCircle className="h-3.5 w-3.5" />
                        Halt Trading
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="default"
                        className="gap-1.5 whitespace-nowrap"
                        onClick={() => setStatus(ev.id, ev.ticker, "open")}
                      >
                        <PlayCircle className="h-3.5 w-3.5" />
                        Resume Market
                      </Button>
                    )}
                    {ev.status !== "settled" ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="whitespace-nowrap text-xs"
                        onClick={() => setStatus(ev.id, ev.ticker, "settled")}
                      >
                        Mark Settled
                      </Button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </PageContent>
    </Page>
  );
}
