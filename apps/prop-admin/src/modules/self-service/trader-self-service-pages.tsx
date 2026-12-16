"use client";

import { useEffect, useMemo, useState } from "react";
import {
  calculatePositionRisk,
  computeDrawdownHeadroom,
  evaluateNewsBlackout,
  formatPercentValue,
  formatSignedCurrencyValue,
  resolveScalingMilestone,
  type EconomicEventNotice,
} from "@pfaas/platform-core";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  challengePhaseConfigs,
  getFirstFundedTrader,
  getTraderAccounts,
  getTraderForUser,
  getTraderPayouts,
  hashStr,
  type TradingAccount,
} from "@/lib/platform/mock-data";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { AreaSeries } from "@/components/platform/charts";
import { TERRA } from "@/lib/chart-palette";
import { formatCurrency, StatusBadge } from "@/components/platform/status";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import {
  AlertTriangle,
  Award,
  BookOpen,
  Calculator,
  CalendarClock,
  CheckCircle2,
  Compass,
  Download,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  TrendingUp,
  Wallet,
} from "lucide-react";

function resolveStartingBalance(account?: TradingAccount): number {
  if (!account) return 100_000;
  const fromCfg = challengePhaseConfigs.find((c) => c.id === account.phaseConfigId)?.accountSize;
  if (fromCfg) return fromCfg;
  if (account.balance >= 150_000) return 200_000;
  if (account.balance >= 75_000) return 100_000;
  if (account.balance >= 35_000) return 50_000;
  return 25_000;
}

function parseLeverage(lev?: string): number {
  const tail = Number(String(lev ?? "1:100").split(":").pop());
  return Number.isFinite(tail) && tail > 0 ? tail : 100;
}

const SELF_SERVICE_CALENDAR_EVENTS: (EconomicEventNotice & {
  timeLabel: string;
  forecast: string;
  previous: string;
  propFirmRuleNote: string;
})[] = [
  {
    id: "evt-nfp",
    title: "US Non-Farm Payrolls (NFP)",
    currency: "USD",
    impact: "high",
    minutesUntil: 4,
    timeLabel: "Today · 08:30 EST",
    forecast: "185K",
    previous: "177K",
    propFirmRuleNote: "Opening or closing positions within ±5 minutes is restricted on standard plans.",
  },
  {
    id: "evt-fomc",
    title: "FOMC Interest Rate Decision",
    currency: "USD",
    impact: "high",
    minutesUntil: 95,
    timeLabel: "Today · 14:00 EST",
    forecast: "4.50%",
    previous: "4.50%",
    propFirmRuleNote: "Spread widening expected — tighten automated EA triggers 15m prior.",
  },
  {
    id: "evt-ecb",
    title: "ECB Press Conference & Rate Guidance",
    currency: "EUR",
    impact: "high",
    minutesUntil: 280,
    timeLabel: "Tomorrow · 08:45 EST",
    forecast: "—",
    previous: "—",
    propFirmRuleNote: "EUR crosses subject to 5-minute execution buffer on Funded accounts.",
  },
  {
    id: "evt-uk-cpi",
    title: "UK CPI YoY",
    currency: "GBP",
    impact: "high",
    minutesUntil: 420,
    timeLabel: "Tomorrow · 02:00 EST",
    forecast: "2.9%",
    previous: "2.8%",
    propFirmRuleNote: "Watch GBPUSD / GBPJPY gap slippage at London open.",
  },
  {
    id: "evt-ism",
    title: "US ISM Services PMI",
    currency: "USD",
    impact: "medium",
    minutesUntil: 62,
    timeLabel: "Today · 10:00 EST",
    forecast: "52.4",
    previous: "51.9",
    propFirmRuleNote: "Medium impact — allowed on all challenge and funded accounts.",
  },
  {
    id: "evt-boj",
    title: "BoJ Core CPI Watch",
    currency: "JPY",
    impact: "low",
    minutesUntil: 510,
    timeLabel: "Tomorrow · 19:50 EST",
    forecast: "2.2%",
    previous: "2.1%",
    propFirmRuleNote: "No prop-firm execution restriction.",
  },
];

/* ------------------------------------------------------------------ */
/* 1. Trader Hub (Command Center)                                      */
/* ------------------------------------------------------------------ */

export function TraderHubPage() {
  const { runtime, user, navigate } = usePlatform();
  const currency = runtime.tenant?.currency ?? "USD";
  const linkedTrader = getTraderForUser(user);
  const trader = linkedTrader ?? getFirstFundedTrader(runtime.tenant?.id ?? "tenant-alpha");
  const accounts = trader ? getTraderAccounts(trader.id) : [];
  const payouts = trader ? getTraderPayouts(trader.id) : [];

  const [selectedId, setSelectedId] = useState(accounts[0]?.id ?? "");
  const account = accounts.find((a) => a.id === selectedId) ?? accounts[0];
  const startingBalance = resolveStartingBalance(account);
  const dailyStartEquity = account ? Number((account.balance * 1.006).toFixed(2)) : 100_000;

  const headroom = computeDrawdownHeadroom({
    startingBalance,
    balance: account?.balance ?? 100_000,
    equity: account?.equity ?? 100_000,
    dailyStartEquity,
    maxDailyLossPct: 5,
    maxDrawdownPct: 10,
    profitTargetPct: account?.phase === "phase-1" ? 8 : account?.phase === "phase-2" ? 5 : 0,
    trailingDrawdown: false,
  });

  const completedPayouts = payouts.filter((p) => p.status === "paid");
  const realizedWithdrawn = completedPayouts.reduce((sum, p) => sum + p.amount, 0);
  const totalReturnPct = Number(
    (
      (((account?.balance ?? startingBalance) - startingBalance + realizedWithdrawn) /
        Math.max(1, startingBalance)) *
      100
    ).toFixed(1),
  );
  const scaling = resolveScalingMilestone({
    baseCapitalUsd: startingBalance,
    cumulativeReturnPct: Math.max(0, totalReturnPct),
    completedPayouts: completedPayouts.length,
  });

  const newsGuard = evaluateNewsBlackout(SELF_SERVICE_CALENDAR_EVENTS, 5);

  const equityCurve = useMemo(() => {
    const seed = hashStr(account?.id ?? "hub");
    const endEquity = account?.equity ?? startingBalance;
    const step = (endEquity - startingBalance) / 10;
    return Array.from({ length: 11 }, (_, i) => {
      const wave = i === 0 || i === 10 ? 0 : Math.sin(seed + i * 1.4) * startingBalance * 0.004;
      return {
        day: `Day ${i + 1}`,
        equity: Math.round(startingBalance + step * i + wave),
      };
    });
  }, [account?.id, account?.equity, startingBalance]);

  return (
    <Page>
      <PageHeader
        title="Trader Command Center"
        description="Live account health, drawdown buffers, scaling tier progress, and quick execution tools."
        icon={Compass}
        actions={
          accounts.length > 0 ? (
            <select
              aria-label="Select trading account"
              value={account?.id ?? ""}
              onChange={(e) => setSelectedId(e.target.value)}
              className="h-9 rounded-lg border bg-background px-3 text-xs font-medium"
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  #{a.login} · {a.platform} ({a.phase})
                </option>
              ))}
            </select>
          ) : undefined
        }
      />
      <PageContent>
        {newsGuard.restrictedActive && newsGuard.activeEvent && (
          <Card className="mb-4 border-amber-500/40 bg-amber-50/70 dark:bg-amber-950/20">
            <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="flex items-center gap-2.5 text-sm">
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                <span>
                  <span className="font-semibold">News Blackout Window Active:</span>{" "}
                  {newsGuard.activeEvent.title} ({newsGuard.activeEvent.currency}) in{" "}
                  <span className="font-mono font-semibold">{newsGuard.activeEvent.minutesUntil}m</span>
                </span>
              </div>
              <Button size="sm" variant="outline" onClick={() => navigate("trader-economic-calendar")}>
                View Calendar
              </Button>
            </CardContent>
          </Card>
        )}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard
            label="Live Equity"
            value={formatCurrency(account?.equity ?? startingBalance, currency)}
            icon={TrendingUp}
            deltaLabel={`Balance ${formatCurrency(account?.balance ?? startingBalance, currency)}`}
            tone={(account?.equity ?? startingBalance) >= startingBalance ? "positive" : "warning"}
          />
          <MetricCard
            label="Daily Drawdown Buffer"
            value={formatCurrency(headroom.dailyBufferUsd, currency)}
            icon={ShieldCheck}
            deltaLabel={`Floor ${formatCurrency(headroom.dailyFloorEquity, currency)}`}
            tone={headroom.dailyUsedPct > 70 ? "negative" : "positive"}
          />
          <MetricCard
            label="Max Drawdown Buffer"
            value={formatCurrency(headroom.maxBufferUsd, currency)}
            icon={ShieldCheck}
            deltaLabel={`Floor ${formatCurrency(headroom.maxFloorEquity, currency)}`}
            tone={headroom.maxUsedPct > 70 ? "negative" : "positive"}
          />
          <MetricCard
            label="Scaling Capital Tier"
            value={scaling.currentTier.name}
            icon={Award}
            deltaLabel={`${scaling.currentTier.profitSplitPct}% split · ${formatCurrency(scaling.currentCapitalUsd, currency)}`}
            tone="positive"
          />
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">
                Account Equity Curve #{account?.login ?? "Demo"}
              </CardTitle>
              <CardDescription>
                Net cumulative progression vs {formatCurrency(startingBalance, currency)} starting capital
              </CardDescription>
            </CardHeader>
            <CardContent>
              <AreaSeries
                data={equityCurve}
                xKey="day"
                yKey="equity"
                color={TERRA.forest}
                height={230}
                formatValue={(v) => formatCurrency(v, currency)}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Drawdown & Scaling Guardrails</CardTitle>
              <CardDescription>Real-time rule headroom</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <div className="mb-1 flex justify-between text-xs">
                  <span className="text-muted-foreground">Daily loss used</span>
                  <span className="font-mono font-medium">{headroom.dailyUsedPct}% / 5.0%</span>
                </div>
                <Progress value={headroom.dailyUsedPct} className="h-2" />
              </div>
              <div>
                <div className="mb-1 flex justify-between text-xs">
                  <span className="text-muted-foreground">Max drawdown used</span>
                  <span className="font-mono font-medium">{headroom.maxUsedPct}% / 10.0%</span>
                </div>
                <Progress value={headroom.maxUsedPct} className="h-2" />
              </div>
              <div>
                <div className="mb-1 flex justify-between text-xs">
                  <span className="text-muted-foreground">
                    Next scaling tier ({scaling.nextTier?.name ?? "Max Tier"})
                  </span>
                  <span className="font-mono font-medium">{scaling.progressPct}%</span>
                </div>
                <Progress value={scaling.progressPct} className="h-2" />
              </div>
              <div className="grid grid-cols-2 gap-2 pt-2">
                <Button size="sm" variant="outline" onClick={() => navigate("trader-risk-calculator")}>
                  <Calculator className="mr-1.5 h-3.5 w-3.5" /> Position Calc
                </Button>
                <Button size="sm" variant="outline" onClick={() => navigate("trader-journal")}>
                  <BookOpen className="mr-1.5 h-3.5 w-3.5" /> Journal
                </Button>
                <Button size="sm" variant="outline" onClick={() => navigate("payout-eligibility")}>
                  <Wallet className="mr-1.5 h-3.5 w-3.5" /> Payouts
                </Button>
                <Button size="sm" variant="outline" onClick={() => navigate("challenge-marketplace")}>
                  <ShoppingBag className="mr-1.5 h-3.5 w-3.5" /> Buy Challenge
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </PageContent>
    </Page>
  );
}

/* ------------------------------------------------------------------ */
/* 2. Trader Trading Journal                                           */
/* ------------------------------------------------------------------ */

interface JournalItem {
  id: string;
  date: string;
  symbol: string;
  setup: string;
  mindset: "Calm" | "Focused" | "Anxious" | "FOMO";
  followedPlan: boolean;
  rMultiple: number;
  pnlUsd: number;
  notes: string;
}

const JOURNAL_STORAGE_KEY = "pfaas:demo:trader-journal";

const SEED_JOURNAL: JournalItem[] = [
  {
    id: "j-1",
    date: "2026-11-28",
    symbol: "XAUUSD",
    setup: "London Sweep + BOS",
    mindset: "Focused",
    followedPlan: true,
    rMultiple: 2.3,
    pnlUsd: 1150,
    notes: "Waited for 15m close below Asia low before entering long. Scaled 50% at +1.5R.",
  },
  {
    id: "j-2",
    date: "2026-11-29",
    symbol: "EURUSD",
    setup: "NY Open Retest",
    mindset: "Calm",
    followedPlan: true,
    rMultiple: -1.0,
    pnlUsd: -500,
    notes: "Clean setup, hit fixed stop cleanly. Respected daily risk limit and stepped away.",
  },
  {
    id: "j-3",
    date: "2026-12-01",
    symbol: "NAS100",
    setup: "VWAP Continuation",
    mindset: "Focused",
    followedPlan: true,
    rMultiple: 1.85,
    pnlUsd: 925,
    notes: "Entered after ISM pullback held VWAP support. Closed ahead of afternoon FOMC chatter.",
  },
];

export function TraderJournalPage() {
  const { runtime } = usePlatform();
  const currency = runtime.tenant?.currency ?? "USD";

  const [entries, setEntries] = useState<JournalItem[]>(SEED_JOURNAL);
  const [symbol, setSymbol] = useState("XAUUSD");
  const [setup, setSetup] = useState("London Liquidity Sweep");
  const [mindset, setMindset] = useState<JournalItem["mindset"]>("Focused");
  const [followedPlan, setFollowedPlan] = useState(true);
  const [rMultiple, setRMultiple] = useState("1.5");
  const [pnlUsd, setPnlUsd] = useState("650");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    try {
      const raw =
        window.localStorage.getItem(JOURNAL_STORAGE_KEY) ??
        window.localStorage.getItem("pfaas:prop-admin:trader-journal");
      if (raw) {
        const parsed = JSON.parse(raw) as JournalItem[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setEntries(parsed);
        }
      }
    } catch {
      // Ignore corrupt storage
    }
  }, []);

  const persist = (next: JournalItem[]) => {
    setEntries(next);
    try {
      window.localStorage.setItem(JOURNAL_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota error
    }
  };

  const addEntry = () => {
    if (!symbol.trim() || !setup.trim()) return;
    const item: JournalItem = {
      id: `j-${Date.now().toString(36)}`,
      date: new Date().toISOString().slice(0, 10),
      symbol: symbol.trim().toUpperCase(),
      setup: setup.trim(),
      mindset,
      followedPlan,
      rMultiple: Number(rMultiple) || 0,
      pnlUsd: Number(pnlUsd) || 0,
      notes: notes.trim() || "Logged session execution and post-trade review.",
    };
    persist([item, ...entries]);
    setNotes("");
    toast({ title: "Journal entry saved", description: `${item.symbol} (${item.rMultiple}R) recorded.` });
  };

  const removeEntry = (id: string) => {
    persist(entries.filter((e) => e.id !== id));
    toast({ title: "Entry removed" });
  };

  const adherencePct = entries.length
    ? Number(((entries.filter((e) => e.followedPlan).length / entries.length) * 100).toFixed(1))
    : 0;
  const avgR = entries.length
    ? Number((entries.reduce((s, e) => s + e.rMultiple, 0) / entries.length).toFixed(2))
    : 0;
  const netJournalPnl = entries.reduce((s, e) => s + e.pnlUsd, 0);

  return (
    <Page>
      <PageHeader
        title="Trading Journal"
        description="Log setups, mindset, rule adherence, and execution takeaways across your sessions."
        icon={BookOpen}
      />
      <PageContent>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <MetricCard label="Logged Trades" value={entries.length} icon={BookOpen} />
          <MetricCard
            label="Plan Adherence"
            value={formatPercentValue(adherencePct, 1)}
            icon={CheckCircle2}
            tone={adherencePct >= 80 ? "positive" : "warning"}
          />
          <MetricCard label="Avg R-Multiple" value={`${avgR}R`} icon={TrendingUp} tone={avgR >= 0 ? "positive" : "negative"} />
          <MetricCard
            label="Journaled Net P&L"
            value={formatSignedCurrencyValue(netJournalPnl, currency)}
            icon={Wallet}
            tone={netJournalPnl >= 0 ? "positive" : "negative"}
          />
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Log New Trade Review</CardTitle>
              <CardDescription>Stored locally for post-session discipline review</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label htmlFor="j-symbol" className="text-xs">Symbol</Label>
                  <Input id="j-symbol" value={symbol} onChange={(e) => setSymbol(e.target.value)} className="mt-1" />
                </div>
                <div>
                  <Label htmlFor="j-mindset" className="text-xs">Mindset</Label>
                  <select
                    id="j-mindset"
                    value={mindset}
                    onChange={(e) => setMindset(e.target.value as JournalItem["mindset"])}
                    className="mt-1 w-full rounded-md border bg-background px-2.5 py-2 text-xs"
                  >
                    <option value="Focused">Focused</option>
                    <option value="Calm">Calm</option>
                    <option value="Anxious">Anxious</option>
                    <option value="FOMO">FOMO</option>
                  </select>
                </div>
              </div>
              <div>
                <Label htmlFor="j-setup" className="text-xs">Setup / Playbook</Label>
                <Input id="j-setup" value={setup} onChange={(e) => setSetup(e.target.value)} className="mt-1" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label htmlFor="j-r" className="text-xs">R-Multiple</Label>
                  <Input id="j-r" type="number" step="0.1" value={rMultiple} onChange={(e) => setRMultiple(e.target.value)} className="mt-1" />
                </div>
                <div>
                  <Label htmlFor="j-pnl" className="text-xs">Net P&L ({currency})</Label>
                  <Input id="j-pnl" type="number" step="10" value={pnlUsd} onChange={(e) => setPnlUsd(e.target.value)} className="mt-1" />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={followedPlan}
                  onChange={(e) => setFollowedPlan(e.target.checked)}
                  className="h-4 w-4 rounded border"
                />
                Followed pre-trade risk & entry rules
              </label>
              <div>
                <Label htmlFor="j-notes" className="text-xs">Execution Notes & Lessons</Label>
                <Textarea
                  id="j-notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="What went well? What will you refine next session?"
                  className="mt-1 min-h-[76px]"
                />
              </div>
              <Button className="w-full" onClick={addEntry}>
                <Plus className="mr-1.5 h-4 w-4" /> Save Journal Entry
              </Button>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Session Log ({entries.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {entries.map((item) => (
                <div key={item.id} className="rounded-lg border p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-semibold">{item.symbol}</span>
                      <StatusBadge tone={item.followedPlan ? "success" : "warning"}>
                        {item.followedPlan ? "Followed plan" : "Rule deviation"}
                      </StatusBadge>
                      <StatusBadge tone="muted">{item.mindset}</StatusBadge>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className={`font-mono text-sm font-semibold ${item.pnlUsd >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                        {formatSignedCurrencyValue(item.pnlUsd, currency)} ({item.rMultiple > 0 ? `+${item.rMultiple}R` : `${item.rMultiple}R`})
                      </span>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={`Delete journal entry ${item.id}`}
                        onClick={() => removeEntry(item.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                      </Button>
                    </div>
                  </div>
                  <p className="mt-1 text-xs font-medium text-muted-foreground">
                    {item.date} · {item.setup}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-foreground">{item.notes}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </PageContent>
    </Page>
  );
}

/* ------------------------------------------------------------------ */
/* 3. Trader Risk & Position Size Calculator                           */
/* ------------------------------------------------------------------ */

const INSTRUMENT_PRESETS: Record<string, { pipValuePerLot: number; contractSizeUsd: number }> = {
  EURUSD: { pipValuePerLot: 10, contractSizeUsd: 100_000 },
  GBPUSD: { pipValuePerLot: 10, contractSizeUsd: 100_000 },
  USDJPY: { pipValuePerLot: 6.7, contractSizeUsd: 100_000 },
  XAUUSD: { pipValuePerLot: 10, contractSizeUsd: 260_000 },
  NAS100: { pipValuePerLot: 1, contractSizeUsd: 20_500 },
  BTCUSD: { pipValuePerLot: 1, contractSizeUsd: 95_000 },
};

export function TraderRiskCalculatorPage() {
  const { runtime, user } = usePlatform();
  const currency = runtime.tenant?.currency ?? "USD";
  const linkedTrader = getTraderForUser(user);
  const trader = linkedTrader ?? getFirstFundedTrader(runtime.tenant?.id ?? "tenant-alpha");
  const accounts = trader ? getTraderAccounts(trader.id) : [];

  const [selectedId, setSelectedId] = useState(accounts[0]?.id ?? "");
  const account = accounts.find((a) => a.id === selectedId) ?? accounts[0];
  const startingBalance = resolveStartingBalance(account);

  const [instrument, setInstrument] = useState<string>("EURUSD");
  const [riskPct, setRiskPct] = useState<number>(1.0);
  const [stopLossPips, setStopLossPips] = useState<number>(20);

  const headroom = computeDrawdownHeadroom({
    startingBalance,
    balance: account?.balance ?? 100_000,
    equity: account?.equity ?? 100_000,
    dailyStartEquity: account ? account.balance * 1.005 : 100_000,
    maxDailyLossPct: 5,
    maxDrawdownPct: 10,
  });

  const preset = INSTRUMENT_PRESETS[instrument] ?? INSTRUMENT_PRESETS.EURUSD;
  const calc = calculatePositionRisk({
    accountBalance: account?.balance ?? 100_000,
    riskPct,
    stopLossPips,
    pipValuePerLot: preset.pipValuePerLot,
    contractSizeUsd: preset.contractSizeUsd,
    leverage: parseLeverage(account?.leverage),
    dailyRemainingUsd: headroom.dailyBufferUsd,
    maxDrawdownRemainingUsd: headroom.maxBufferUsd,
  });

  return (
    <Page>
      <PageHeader
        title="Risk & Position Size Calculator"
        description="Compute exact lot sizes, margin required, R-multiples, and live drawdown safety headroom."
        icon={Calculator}
        actions={
          accounts.length > 0 ? (
            <select
              aria-label="Select trading account"
              value={account?.id ?? ""}
              onChange={(e) => setSelectedId(e.target.value)}
              className="h-9 rounded-lg border bg-background px-3 text-xs font-medium"
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  #{a.login} · {formatCurrency(a.balance, currency)} ({a.leverage}:1)
                </option>
              ))}
            </select>
          ) : undefined
        }
      />
      <PageContent>
        <div className="grid gap-4 lg:grid-cols-3">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Trade Parameters</CardTitle>
              <CardDescription>Synced to account #{account?.login ?? "Demo"} equity</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="calc-inst" className="text-xs">Instrument</Label>
                <select
                  id="calc-inst"
                  value={instrument}
                  onChange={(e) => setInstrument(e.target.value)}
                  className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-sm"
                >
                  {Object.keys(INSTRUMENT_PRESETS).map((sym) => (
                    <option key={sym} value={sym}>{sym}</option>
                  ))}
                </select>
              </div>
              <div>
                <Label htmlFor="calc-risk" className="text-xs">Risk per trade (% of balance)</Label>
                <Input
                  id="calc-risk"
                  type="number"
                  min={0.1}
                  max={10}
                  step={0.25}
                  value={riskPct}
                  onChange={(e) => setRiskPct(Number(e.target.value) || 0.25)}
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="calc-sl" className="text-xs">Stop Loss distance (pips / points)</Label>
                <Input
                  id="calc-sl"
                  type="number"
                  min={1}
                  step={1}
                  value={stopLossPips}
                  onChange={(e) => setStopLossPips(Number(e.target.value) || 1)}
                  className="mt-1"
                />
              </div>
              <div className="rounded-lg border bg-muted/40 p-3 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Remaining Daily Buffer</span>
                  <span className="font-mono font-semibold">{formatCurrency(headroom.dailyBufferUsd, currency)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Remaining Max DD Buffer</span>
                  <span className="font-mono font-semibold">{formatCurrency(headroom.maxBufferUsd, currency)}</span>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm font-medium">Sizing Output & Drawdown Impact</CardTitle>
                <StatusBadge
                  tone={
                    calc.riskLevel === "safe"
                      ? "success"
                      : calc.riskLevel === "elevated"
                        ? "warning"
                        : "danger"
                  }
                >
                  {calc.riskLevel === "safe"
                    ? "Within Safe Risk Band"
                    : calc.riskLevel === "elevated"
                      ? "Elevated Daily Risk"
                      : "Breach Hazard"}
                </StatusBadge>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {calc.warningText && (
                <div className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-50/70 p-3 text-xs text-amber-900 dark:bg-amber-950/20 dark:text-amber-300">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{calc.warningText}</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border p-3">
                  <p className="text-[11px] text-muted-foreground">Recommended Lots</p>
                  <p className="mt-1 font-mono text-2xl font-bold">{calc.recommendedLots.toFixed(2)}</p>
                  <p className="text-[11px] text-muted-foreground">{calc.miniLots} mini · {calc.microLots} micro</p>
                </div>
                <div className="rounded-lg border p-3">
                  <p className="text-[11px] text-muted-foreground">Cash Risk (1R)</p>
                  <p className="mt-1 font-mono text-2xl font-bold text-rose-600">{formatCurrency(calc.riskAmountUsd, currency)}</p>
                  <p className="text-[11px] text-muted-foreground">{calc.pctOfDailyRemaining}% of daily headroom</p>
                </div>
                <div className="rounded-lg border p-3">
                  <p className="text-[11px] text-muted-foreground">Est. Margin Required</p>
                  <p className="mt-1 font-mono text-2xl font-bold">{formatCurrency(calc.estimatedMarginUsd, currency)}</p>
                  <p className="text-[11px] text-muted-foreground">Leverage {account?.leverage ?? "1:100"}</p>
                </div>
                <div className="rounded-lg border p-3">
                  <p className="text-[11px] text-muted-foreground">Max DD Share</p>
                  <p className="mt-1 font-mono text-2xl font-bold">{calc.pctOfMaxDdRemaining}%</p>
                  <p className="text-[11px] text-muted-foreground">of remaining buffer</p>
                </div>
              </div>

              <div className="rounded-lg border p-4">
                <p className="mb-3 text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  Take-Profit Projections
                </p>
                <div className="grid grid-cols-3 gap-3 text-center">
                  <div className="rounded-md bg-muted/40 p-2.5">
                    <p className="text-xs text-muted-foreground">1:1 R:R</p>
                    <p className="mt-0.5 font-mono text-sm font-semibold text-emerald-600">
                      +{formatCurrency(calc.tp1ProfitUsd, currency)}
                    </p>
                  </div>
                  <div className="rounded-md bg-muted/40 p-2.5">
                    <p className="text-xs text-muted-foreground">1:2 R:R</p>
                    <p className="mt-0.5 font-mono text-sm font-semibold text-emerald-600">
                      +{formatCurrency(calc.tp2ProfitUsd, currency)}
                    </p>
                  </div>
                  <div className="rounded-md bg-muted/40 p-2.5">
                    <p className="text-xs text-muted-foreground">1:3 R:R</p>
                    <p className="mt-0.5 font-mono text-sm font-semibold text-emerald-600">
                      +{formatCurrency(calc.tp3ProfitUsd, currency)}
                    </p>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </PageContent>
    </Page>
  );
}

/* ------------------------------------------------------------------ */
/* 4. Trader Economic Calendar                                         */
/* ------------------------------------------------------------------ */

export function TraderEconomicCalendarPage() {
  const [impactFilter, setImpactFilter] = useState<string>("all");
  const [currencyFilter, setCurrencyFilter] = useState<string>("all");

  const blackout = evaluateNewsBlackout(SELF_SERVICE_CALENDAR_EVENTS, 5);
  const filtered = SELF_SERVICE_CALENDAR_EVENTS.filter((e) => {
    if (impactFilter !== "all" && e.impact !== impactFilter) return false;
    if (currencyFilter !== "all" && e.currency !== currencyFilter) return false;
    return true;
  });

  return (
    <Page>
      <PageHeader
        title="Economic Calendar & News Guard"
        description="High-impact macro releases and automated prop-firm restricted-window advisories."
        icon={CalendarClock}
      />
      <PageContent>
        {blackout.restrictedActive && blackout.activeEvent && (
          <Card className="mb-4 border-amber-500/40 bg-amber-50/70 dark:bg-amber-950/20">
            <CardContent className="flex items-center gap-3 py-3 text-sm">
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
              <div>
                <span className="font-semibold">Restricted Execution Window:</span>{" "}
                {blackout.activeEvent.title} ({blackout.activeEvent.currency}) releases in{" "}
                <span className="font-mono font-semibold">{blackout.activeEvent.minutesUntil}m</span>. Avoid market entries within ±5m.
              </div>
            </CardContent>
          </Card>
        )}

        <div className="mb-4 flex flex-wrap gap-2">
          <select
            aria-label="Filter by impact"
            value={impactFilter}
            onChange={(e) => setImpactFilter(e.target.value)}
            className="h-9 rounded-lg border bg-background px-3 text-xs font-medium"
          >
            <option value="all">All impact levels</option>
            <option value="high">High impact</option>
            <option value="medium">Medium impact</option>
            <option value="low">Low impact</option>
          </select>
          <select
            aria-label="Filter by currency"
            value={currencyFilter}
            onChange={(e) => setCurrencyFilter(e.target.value)}
            className="h-9 rounded-lg border bg-background px-3 text-xs font-medium"
          >
            <option value="all">All currencies</option>
            <option value="USD">USD</option>
            <option value="EUR">EUR</option>
            <option value="GBP">GBP</option>
            <option value="JPY">JPY</option>
          </select>
        </div>

        <Card>
          <CardContent className="divide-y p-0">
            {filtered.map((evt) => (
              <div key={evt.id} className="flex flex-wrap items-center justify-between gap-4 p-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-muted px-2 py-0.5 font-mono text-xs font-semibold">{evt.currency}</span>
                    <span className="font-medium text-sm">{evt.title}</span>
                    <StatusBadge
                      tone={evt.impact === "high" ? "danger" : evt.impact === "medium" ? "warning" : "muted"}
                    >
                      {evt.impact} impact
                    </StatusBadge>
                  </div>
                  <p className="text-xs text-muted-foreground">{evt.propFirmRuleNote}</p>
                </div>
                <div className="text-right text-xs">
                  <p className="font-medium">{evt.timeLabel}</p>
                  <p className="text-muted-foreground">Forecast {evt.forecast} · Prev {evt.previous}</p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </PageContent>
    </Page>
  );
}

/* ------------------------------------------------------------------ */
/* 5. Trader Certificates & Statements                                 */
/* ------------------------------------------------------------------ */

export function TraderCertificatesPage() {
  const { runtime, user } = usePlatform();
  const currency = runtime.tenant?.currency ?? "USD";
  const linkedTrader = getTraderForUser(user);
  const trader = linkedTrader ?? getFirstFundedTrader(runtime.tenant?.id ?? "tenant-alpha");
  const accounts = trader ? getTraderAccounts(trader.id) : [];
  const payouts = trader ? getTraderPayouts(trader.id) : [];

  const certificates = useMemo(() => {
    const items = accounts.map((a) => ({
      id: `cert-${a.id}`,
      title: a.phase === "funded" ? "Funded Trader Credential" : "Evaluation Phase Completion",
      accountLogin: `#${a.login}`,
      amountLabel: formatCurrency(resolveStartingBalance(a), currency),
      issuedAt: new Date(Date.UTC(2026, 10, 18)).toISOString().slice(0, 10),
    }));
    const payoutCerts = payouts
      .filter((p) => p.status === "paid")
      .slice(0, 3)
      .map((p) => ({
        id: `cert-pay-${p.id}`,
        title: "Verified Profit Payout Certificate",
        accountLogin: `#${p.id.slice(-6).toUpperCase()}`,
        amountLabel: formatCurrency(p.amount, currency),
        issuedAt: (p.processedAt ?? p.createdAt).slice(0, 10),
      }));
    return [...payoutCerts, ...items];
  }, [accounts, payouts, currency]);

  const downloadCertificate = (cert: { id: string; title: string; accountLogin: string; amountLabel: string; issuedAt: string }) => {
    const html = `<!doctype html><html><body style="font-family:sans-serif;padding:48px;background:#f5efe6;color:#2e261f">
      <div style="max-width:680px;margin:0 auto;background:#fff;padding:40px;border:2px solid #4a7c59;border-radius:12px">
        <p style="text-transform:uppercase;letter-spacing:2px;color:#4a7c59;font-size:12px">${runtime.tenant?.name ?? "Prop Firm"}</p>
        <h1 style="margin:8px 0 4px">${cert.title}</h1>
        <p style="color:#666">Awarded to <strong>${trader?.name ?? user.name ?? "Trader"}</strong></p>
        <p style="font-size:28px;font-weight:bold;color:#4a7c59;margin:24px 0">${cert.amountLabel}</p>
        <p style="font-size:13px;color:#555">Account ${cert.accountLogin} · Issued ${cert.issuedAt} · Certificate ID ${cert.id}</p>
      </div>
    </body></html>`;
    const blob = new Blob([html], { type: "text/html;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${cert.id}.html`;
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: "Certificate downloaded", description: `${cert.title} saved.` });
  };

  const downloadCsvStatement = () => {
    const header = "Account,Platform,Phase,Balance,Equity,Leverage,Status\n";
    const rows = accounts
      .map((a) => [a.login, a.platform, a.phase, a.balance, a.equity, a.leverage, a.status].join(","))
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "trader-account-statement.csv";
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: "Account statement exported" });
  };

  return (
    <Page>
      <PageHeader
        title="Certificates & Statements"
        description="Download verified funding certificates, payout confirmations, and CSV account statements."
        icon={Award}
        actions={
          <Button size="sm" variant="outline" onClick={downloadCsvStatement}>
            <Download className="mr-1.5 h-4 w-4" /> Export CSV Statement
          </Button>
        }
      />
      <PageContent>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {certificates.map((cert) => (
            <Card key={cert.id} className="flex flex-col justify-between">
              <CardHeader>
                <div className="mb-2 flex items-center justify-between">
                  <Award className="h-5 w-5 text-emerald-700" />
                  <StatusBadge tone="success">Verified</StatusBadge>
                </div>
                <CardTitle className="text-base">{cert.title}</CardTitle>
                <CardDescription>
                  {trader?.name ?? "Trader"} · {cert.accountLogin}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <p className="text-2xl font-bold font-mono">{cert.amountLabel}</p>
                  <p className="text-xs text-muted-foreground">Issued {cert.issuedAt}</p>
                </div>
                <Button size="sm" className="w-full" variant="outline" onClick={() => downloadCertificate(cert)}>
                  <Download className="mr-1.5 h-3.5 w-3.5" /> Download Certificate
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      </PageContent>
    </Page>
  );
}
