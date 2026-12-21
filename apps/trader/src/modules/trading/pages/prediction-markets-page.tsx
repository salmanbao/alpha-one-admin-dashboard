"use client";

import { useEffect, useMemo, useState } from "react";
import {
  computePredictionPayoff,
  formatDisplayCurrency,
  placePredictionOrder,
  readPredictionMarketsState,
  subscribePredictionMarkets,
  type PredictionMarketsState,
} from "@pfaas/platform-core";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { PageHeader } from "@/components/trader/shared";
import { getActiveAccount, useTraderStore } from "@/lib/trader-store";
import { useAccountPayoutLock, useUiPreferences } from "@/lib/use-ui-preferences";
import {
  CheckCircle2,
  Clock,
  Compass,
  Lock,
  ShieldAlert,
  TrendingUp,
} from "lucide-react";

const CATEGORIES = ["All", "Macro & Rates", "Crypto", "Commodities", "FX & Indices"] as const;

export function PredictionMarketsPage() {
  const store = useTraderStore();
  const activeAccount = getActiveAccount(store);
  const { prefs } = useUiPreferences();
  const payoutLock = useAccountPayoutLock(activeAccount.id);
  const { toast } = useToast();

  const [marketState, setMarketState] = useState<PredictionMarketsState>(() =>
    readPredictionMarketsState(),
  );
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("All");
  const [selectedEventId, setSelectedEventId] = useState<string>(
    () => marketState.events[0]?.id ?? "pm-fed-cut",
  );
  const [side, setSide] = useState<"YES" | "NO">("YES");
  const [stakeInput, setStakeInput] = useState<string>("250");

  useEffect(() => {
    return subscribePredictionMarkets(() => {
      setMarketState(readPredictionMarketsState());
    });
  }, []);

  const filteredEvents = useMemo(
    () =>
      category === "All"
        ? marketState.events
        : marketState.events.filter((e) => e.category === category),
    [marketState.events, category],
  );

  const selectedEvent =
    marketState.events.find((e) => e.id === selectedEventId) ?? marketState.events[0];

  const stakeUsd = Math.max(0, Number(stakeInput) || 0);
  const payoff = useMemo(
    () =>
      selectedEvent
        ? computePredictionPayoff(side, stakeUsd, selectedEvent.yesPriceCents)
        : null,
    [selectedEvent, side, stakeUsd],
  );

  const handlePlaceOrder = () => {
    if (payoutLock) {
      toast({
        title: "Account locked for pending payout",
        description: `Trading is paused on ${activeAccount.id} until payout ${payoutLock.payoutId} completes.`,
        variant: "destructive",
      });
      return;
    }
    if (!selectedEvent) return;
    const res = placePredictionOrder({
      eventId: selectedEvent.id,
      side,
      stakeUsd,
    });
    if (!res.ok) {
      toast({
        title: "Order rejected",
        description: res.error ?? "Unable to place event contract order.",
        variant: "destructive",
      });
      return;
    }
    setMarketState(res.state);
    toast({
      title: `Placed ${side} on ${selectedEvent.ticker}`,
      description: `Staked ${formatDisplayCurrency(stakeUsd, prefs.currency)} for up to ${formatDisplayCurrency(res.position?.maxPayoutUsd ?? 0, prefs.currency)} payout.`,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Event Contracts & Prediction Markets"
        description="Trade regulated binary macro, FX, commodities, and crypto event contracts directly from your funded account headroom."
      />

      {payoutLock ? (
        <div
          className="flex items-center gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-950 dark:text-amber-100"
          data-testid="prediction-payout-lock-notice"
        >
          <Lock className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>
            <strong>Close-Only Protection Active:</strong> {activeAccount.id} has pending payout{" "}
            <span className="font-mono">{payoutLock.payoutId}</span>. New event tickets are temporarily blocked.
          </span>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-1.5">
        {CATEGORIES.map((cat) => (
          <Button
            key={cat}
            type="button"
            size="sm"
            variant={category === cat ? "default" : "outline"}
            className="h-8 whitespace-nowrap text-xs"
            onClick={() => setCategory(cat)}
          >
            {cat}
          </Button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-7" data-testid="prediction-event-cards">
          {filteredEvents.map((ev) => {
            const noCents = 100 - ev.yesPriceCents;
            const isSelected = selectedEvent?.id === ev.id;
            return (
              <Card
                key={ev.id}
                onClick={() => setSelectedEventId(ev.id)}
                className={`cursor-pointer transition-all hover:border-primary/50 ${
                  isSelected ? "border-primary ring-1 ring-primary/30" : ""
                }`}
              >
                <CardContent className="p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-primary">
                        {ev.ticker}
                      </span>
                      <Badge variant="outline" className="text-[10px]">
                        {ev.category}
                      </Badge>
                      {ev.status !== "open" ? (
                        <Badge variant="destructive" className="text-[10px] uppercase">
                          {ev.status}
                        </Badge>
                      ) : null}
                    </div>
                    <span className="flex items-center gap-1 text-[11px] text-muted-foreground tabular-nums">
                      <Clock className="h-3 w-3" />
                      Resolves {new Date(ev.resolvesAtIso).toLocaleDateString("en-US")}
                    </span>
                  </div>

                  <h3 className="mt-2 text-sm font-semibold text-foreground">{ev.question}</h3>

                  {/* Implied probability bar */}
                  <div className="mt-3 space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-semibold tabular-nums">
                      <span className="text-emerald-600 dark:text-emerald-400">
                        YES {ev.yesPriceCents}% ({ev.yesPriceCents}¢)
                      </span>
                      <span className="text-rose-600 dark:text-rose-400">
                        NO {noCents}% ({noCents}¢)
                      </span>
                    </div>
                    <div className="flex h-2 w-full overflow-hidden rounded-full bg-rose-500/25">
                      <div
                        className="h-full bg-emerald-500 transition-all"
                        style={{ width: `${ev.yesPriceCents}%` }}
                      />
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                    <span className="tabular-nums">
                      Vol:{" "}
                      <strong className="text-foreground">
                        {formatDisplayCurrency(ev.volumeUsd, prefs.currency, { compact: true })}
                      </strong>{" "}
                      · Liquidity:{" "}
                      <strong className="text-foreground">
                        {formatDisplayCurrency(ev.liquidityUsd, prefs.currency, { compact: true })}
                      </strong>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant={isSelected && side === "YES" ? "default" : "outline"}
                        className="h-7 whitespace-nowrap px-2.5 text-xs"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedEventId(ev.id);
                          setSide("YES");
                        }}
                      >
                        Buy YES {ev.yesPriceCents}¢
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={isSelected && side === "NO" ? "destructive" : "outline"}
                        className="h-7 whitespace-nowrap px-2.5 text-xs"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedEventId(ev.id);
                          setSide("NO");
                        }}
                      >
                        Buy NO {noCents}¢
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>

        {/* Binary Order Ticket */}
        <div className="space-y-4 lg:col-span-5">
          {selectedEvent && payoff ? (
            <Card data-testid="prediction-order-ticket">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Compass className="h-4 w-4 text-primary" />
                  Event Order Ticket · {selectedEvent.ticker}
                </CardTitle>
                <CardDescription className="text-xs">{selectedEvent.question}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant={side === "YES" ? "default" : "outline"}
                    className="h-10 font-semibold"
                    onClick={() => setSide("YES")}
                  >
                    YES · {selectedEvent.yesPriceCents}¢
                  </Button>
                  <Button
                    type="button"
                    variant={side === "NO" ? "destructive" : "outline"}
                    className="h-10 font-semibold"
                    onClick={() => setSide("NO")}
                  >
                    NO · {100 - selectedEvent.yesPriceCents}¢
                  </Button>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-foreground">Stake Amount (USD)</span>
                    <div className="flex gap-1">
                      {[100, 250, 500, 1000].map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => setStakeInput(String(amt))}
                          className="rounded border border-border bg-muted/50 px-1.5 py-0.5 font-mono text-[10px] hover:bg-muted"
                        >
                          ${amt}
                        </button>
                      ))}
                    </div>
                  </div>
                  <Input
                    type="number"
                    min={10}
                    step={25}
                    value={stakeInput}
                    onChange={(e) => setStakeInput(e.target.value)}
                    className="font-mono tabular-nums"
                    data-testid="prediction-stake-input"
                  />
                </div>

                <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Contract Price</span>
                    <span className="font-mono font-semibold tabular-nums">
                      {payoff.contractPriceCents}¢ ({payoff.impliedProbabilityPct}% implied)
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Est. Contracts</span>
                    <span className="font-mono font-semibold tabular-nums">
                      {payoff.contractsCount.toLocaleString()}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Max Payout if {side}</span>
                    <span className="font-mono font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatDisplayCurrency(payoff.maxPayoutUsd, prefs.currency)} (
                      {payoff.returnMultiple}x)
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-t border-border/60 pt-2">
                    <span className="text-muted-foreground">Projected Net Profit</span>
                    <span className="font-mono font-semibold tabular-nums text-foreground">
                      {formatDisplayCurrency(payoff.netProfitUsd, prefs.currency, { signed: true })}
                    </span>
                  </div>
                </div>

                {selectedEvent.status !== "open" ? (
                  <div className="flex items-center gap-2 rounded-md border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-700 dark:text-rose-300">
                    <ShieldAlert className="h-4 w-4 shrink-0" />
                    <span>Paused by Prop Risk Desk — new entries temporarily suspended.</span>
                  </div>
                ) : null}

                <Button
                  type="button"
                  className="w-full whitespace-nowrap font-semibold"
                  disabled={selectedEvent.status !== "open" || Boolean(payoutLock)}
                  onClick={handlePlaceOrder}
                  data-testid="prediction-submit-order"
                >
                  <CheckCircle2 className="me-1.5 h-4 w-4" />
                  Submit {side} Ticket ({formatDisplayCurrency(stakeUsd, prefs.currency)})
                </Button>

                <p className="text-[11px] text-muted-foreground">
                  Oracle source: {selectedEvent.resolutionSource}. Settlement pays $1.00 per winning contract.
                </p>
              </CardContent>
            </Card>
          ) : null}

          <Card data-testid="prediction-open-positions">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm">
                <TrendingUp className="h-4 w-4 text-primary" />
                Open Event Positions ({marketState.positions.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {marketState.positions.map((pos) => (
                <div
                  key={pos.id}
                  className="flex items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-semibold text-foreground">{pos.ticker}</span>
                      <Badge
                        variant={pos.side === "YES" ? "default" : "destructive"}
                        className="h-4 px-1.5 text-[10px]"
                      >
                        {pos.side} @ {pos.entryPriceCents}¢
                      </Badge>
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                      Stake {formatDisplayCurrency(pos.stakeUsd, prefs.currency)}
                    </p>
                  </div>
                  <div className="shrink-0 text-end">
                    <p className="font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                      Max {formatDisplayCurrency(pos.maxPayoutUsd, prefs.currency)}
                    </p>
                    <p className="text-[10px] text-muted-foreground tabular-nums">
                      {pos.contractsCount} contracts
                    </p>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
