"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileWarning,
  Send,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import {
  getActiveAccount,
  submitBreachOrOutageAppeal,
  useTraderStore,
  type TraderAppealItem,
} from "@/lib/trader-store";
import { PageHeader, formatUsd } from "@/components/trader/shared";

interface OutageWindowSpec {
  id: string;
  label: string;
  windowStart: string;
  windowEnd: string;
  summary: string;
  affectedServers: string;
}

const OUTAGE_WINDOWS: OutageWindowSpec[] = [
  {
    id: "win-ld4-nov29",
    label: "LD4 Bridge Price-Feed Stall · Nov 24–Dec 02, 2026",
    windowStart: "2026-11-24T00:00:00Z",
    windowEnd: "2026-12-03T23:59:59Z",
    summary: "Intermittent 450ms quote delay across LD4 FX & XAUUSD liquidity bridge.",
    affectedServers: "ApexMarkets-Live04, Apex-cTrader-Eval02, Apex-TL-Demo01",
  },
  {
    id: "win-ny4-cpi",
    label: "NY4 CPI Volatility Slippage Event · Sep 15, 2026",
    windowStart: "2026-09-15T12:25:00Z",
    windowEnd: "2026-09-15T12:45:00Z",
    summary: "Elevated stop-loss slippage during US CPI print on Metals and US Indices.",
    affectedServers: "ApexMarkets-Eval01, ApexMarkets-Live04",
  },
  {
    id: "win-all-recent",
    label: "All Recent Executions (Last 30 Days)",
    windowStart: "2026-11-01T00:00:00Z",
    windowEnd: "2026-12-31T23:59:59Z",
    summary: "Select any recent closed execution affected by latency, disconnect, or bad tick.",
    affectedServers: "All Trading Servers",
  },
];

function appealStatusBadge(status: TraderAppealItem["status"]) {
  if (status === "accepted") {
    return (
      <Badge className="bg-emerald-600 text-white">
        <CheckCircle2 className="mr-1 h-3 w-3" />
        Accepted
      </Badge>
    );
  }
  if (status === "rejected") {
    return (
      <Badge variant="destructive">
        <XCircle className="mr-1 h-3 w-3" />
        Rejected
      </Badge>
    );
  }
  return (
    <Badge variant="secondary">
      <Clock className="mr-1 h-3 w-3" />
      Submitted · Under Review
    </Badge>
  );
}

export function OutageClaimPage() {
  const store = useTraderStore();
  const { toast } = useToast();
  const active = getActiveAccount(store);

  const [selectedAccountId, setSelectedAccountId] = useState(active.id);
  const [selectedWindowId, setSelectedWindowId] = useState(OUTAGE_WINDOWS[0].id);
  const [selectedTradeIds, setSelectedTradeIds] = useState<string[]>([]);
  const [reason, setReason] = useState("");

  const activeWindow =
    OUTAGE_WINDOWS.find((w) => w.id === selectedWindowId) ?? OUTAGE_WINDOWS[0];

  const windowTrades = useMemo(() => {
    const startMs = Date.parse(activeWindow.windowStart);
    const endMs = Date.parse(activeWindow.windowEnd);
    const accountTrades = store.closedTrades.filter(
      (t) => t.accountId === selectedAccountId,
    );
    const inside = accountTrades.filter((t) => {
      const closedMs = Date.parse(t.closedAt);
      return Number.isFinite(closedMs) && closedMs >= startMs && closedMs <= endMs;
    });
    return inside.length > 0 ? inside : accountTrades;
  }, [activeWindow.windowEnd, activeWindow.windowStart, selectedAccountId, store.closedTrades]);

  const validSelectedTradeIds = selectedTradeIds.filter((id) =>
    windowTrades.some((t) => t.id === id),
  );

  const toggleTrade = (tradeId: string) => {
    setSelectedTradeIds((prev) =>
      prev.includes(tradeId)
        ? prev.filter((id) => id !== tradeId)
        : [...prev, tradeId],
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (reason.trim().length < 10) {
      toast({
        title: "Add incident explanation",
        description: "Describe the execution impact or slippage discrepancy (min 10 characters).",
        variant: "destructive",
      });
      return;
    }
    const chosenTrades =
      validSelectedTradeIds.length > 0
        ? validSelectedTradeIds
        : windowTrades.slice(0, 1).map((t) => t.id);
    const firstTrade = windowTrades.find((t) => t.id === chosenTrades[0]);

    const appeal = submitBreachOrOutageAppeal({
      accountId: selectedAccountId,
      kind: "outage-claim",
      symbol: firstTrade?.symbol,
      affectedTradeIds: chosenTrades,
      reason: reason.trim(),
      windowStart: activeWindow.windowStart,
      windowEnd: activeWindow.windowEnd,
    });

    setSelectedTradeIds([]);
    setReason("");
    toast({
      title: `Outage Claim ${appeal.id} Submitted`,
      description: `Routed to Prop Operations Appeals Queue with ${chosenTrades.length} trade(s) attached.`,
    });
  };

  const outageAppeals = store.appeals.filter((a) => a.kind === "outage-claim");
  const allAppeals = store.appeals;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform Outage & Execution Claim"
        description="Submit affected executions during verified liquidity bridge stalls or pricing incidents directly to the Prop Risk Appeals Queue."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/account-breach">Breach Forensics</Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/support">Support Desk</Link>
            </Button>
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileWarning className="h-4 w-4 text-primary" />
              File Outage / Slippage Claim
            </CardTitle>
            <CardDescription>
              Select the trading account, incident window, and affected closed trades for automated tick-log verification.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="outage-account">Trading Account</Label>
                  <Select
                    value={selectedAccountId}
                    onValueChange={(val) => {
                      setSelectedAccountId(val);
                      setSelectedTradeIds([]);
                    }}
                  >
                    <SelectTrigger id="outage-account" className="w-full truncate">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {store.accounts.map((acc) => (
                        <SelectItem key={acc.id} value={acc.id}>
                          {acc.id} · {acc.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="outage-window">Verified Incident Window</Label>
                  <Select
                    value={selectedWindowId}
                    onValueChange={(val) => {
                      setSelectedWindowId(val);
                      setSelectedTradeIds([]);
                    }}
                  >
                    <SelectTrigger id="outage-window" className="w-full truncate">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {OUTAGE_WINDOWS.map((w) => (
                        <SelectItem key={w.id} value={w.id}>
                          {w.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-xs">
                <div className="flex items-center gap-1.5 font-semibold text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  {activeWindow.summary}
                </div>
                <div className="mt-1 font-mono text-[11px] text-amber-900/80 dark:text-amber-200/80">
                  Window: {activeWindow.windowStart.slice(0, 16).replace("T", " ")} →{" "}
                  {activeWindow.windowEnd.slice(0, 16).replace("T", " ")} UTC · Servers:{" "}
                  {activeWindow.affectedServers}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>
                    Closed Trades in Window ({windowTrades.length})
                  </Label>
                  <span className="font-mono text-xs text-muted-foreground">
                    {validSelectedTradeIds.length} selected
                  </span>
                </div>
                {windowTrades.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                    No closed trades recorded on {selectedAccountId}. You can still submit a general platform disconnect claim below.
                  </div>
                ) : (
                  <div className="max-h-60 space-y-2 overflow-y-auto rounded-lg border border-border p-2.5">
                    {windowTrades.map((t) => {
                      const checked = validSelectedTradeIds.includes(t.id);
                      return (
                        <label
                          key={t.id}
                          className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2 text-xs transition ${
                            checked
                              ? "border-primary bg-primary/5"
                              : "border-border/70 hover:bg-muted/40"
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <Checkbox
                              checked={checked}
                              onCheckedChange={() => toggleTrade(t.id)}
                            />
                            <div>
                              <div className="font-mono font-semibold text-foreground">
                                {t.id} · {t.symbol} {t.side} {t.lots.toFixed(2)}L
                              </div>
                              <div className="text-[11px] text-muted-foreground">
                                {t.entryPrice} → {t.exitPrice} · Closed{" "}
                                {t.closedAt.slice(0, 16).replace("T", " ")} UTC
                              </div>
                            </div>
                          </div>
                          <span
                            className={`font-mono font-semibold tabular-nums ${
                              t.netPnl >= 0
                                ? "text-emerald-700 dark:text-emerald-400"
                                : "text-destructive"
                            }`}
                          >
                            {formatUsd(t.netPnl, true)}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="outage-reason">Incident &amp; Execution Impact Details</Label>
                <Textarea
                  id="outage-reason"
                  rows={4}
                  placeholder="Describe the price freeze, stop-loss slippage, or inability to flatten during the window..."
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </div>

              <Button type="submit">
                <Send className="mr-1.5 h-4 w-4" />
                Submit Outage Claim to Risk Desk
              </Button>
            </form>
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldCheck className="h-4 w-4 text-primary" />
                Claims &amp; Appeals Ledger ({allAppeals.length})
              </CardTitle>
              <CardDescription>
                Live synchronized status with Prop Admin Appeals Queue ({outageAppeals.length} outage claim
                {outageAppeals.length === 1 ? "" : "s"}).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {allAppeals.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                  No outage claims or breach appeals submitted yet.
                </p>
              ) : (
                allAppeals.map((a) => (
                  <div
                    key={a.id}
                    className="space-y-2 rounded-xl border border-border/80 bg-muted/20 p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-foreground">
                        {a.id} · {a.accountId}
                      </span>
                      {appealStatusBadge(a.status)}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                      <Badge variant="outline" className="text-[10px]">
                        {a.kind === "outage-claim" ? "Outage Claim" : "Breach Dispute"}
                      </Badge>
                      <span>{a.affectedTradeIds.length} trade(s)</span>
                      <span>· {a.submittedAt.slice(0, 10)}</span>
                    </div>
                    <p className="text-muted-foreground">{a.reason}</p>
                    {a.decisionNote ? (
                      <div className="rounded-md border border-border bg-background p-2 text-[11px]">
                        <strong className="text-foreground">Desk Verdict:</strong> {a.decisionNote}
                      </div>
                    ) : null}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
