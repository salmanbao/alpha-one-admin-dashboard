"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileWarning,
  Paperclip,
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
import { Input } from "@/components/ui/input";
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
  {
    id: "win-custom",
    label: "Custom UTC Incident Window",
    windowStart: "2026-12-01T00:00:00Z",
    windowEnd: "2026-12-31T23:59:59Z",
    summary: "Specify an exact UTC start and end timestamp for Risk Desk tick-log verification.",
    affectedServers: "Selected Account Server",
  },
];

const BROKER_BRIDGE_STATUS = [
  { name: "London LD4 Bridge", latency: "6 ms", status: "Operational", healthy: true },
  { name: "New York NY4 Hub", latency: "9 ms", status: "Operational", healthy: true },
  { name: "cTrader FIX Feed", latency: "11 ms", status: "Operational", healthy: true },
  { name: "TradeLocker Router", latency: "14 ms", status: "Operational", healthy: true },
] as const;

type ClaimType =
  | "Price Freeze"
  | "Excessive Slippage"
  | "Platform Disconnect"
  | "Bad Tick / Spike"
  | "Wrongful Breach";

type RequestedRemedy =
  | "Balance Credit Adjustment"
  | "Reinstate Breached Account"
  | "Reset Daily Drawdown HWM"
  | "Cancel Bad-Tick Fill";

function appealStatusBadge(status: TraderAppealItem["status"]) {
  if (status === "accepted") {
    return (
      <Badge className="bg-emerald-600 text-white">
        <CheckCircle2 className="me-1 h-3 w-3" />
        Accepted
      </Badge>
    );
  }
  if (status === "rejected") {
    return (
      <Badge variant="destructive">
        <XCircle className="me-1 h-3 w-3" />
        Rejected
      </Badge>
    );
  }
  return (
    <Badge variant="secondary">
      <Clock className="me-1 h-3 w-3" />
      Submitted · Under Review
    </Badge>
  );
}

export function OutageClaimPage() {
  const store = useTraderStore();
  const params = useSearchParams();
  const { toast } = useToast();
  const active = getActiveAccount(store);

  const queryAccountId = params.get("accountId");
  const queryTradeId = params.get("tradeId");

  const initialAccountId =
    queryAccountId && store.accounts.some((a) => a.id === queryAccountId)
      ? queryAccountId
      : active.id;

  const [selectedAccountId, setSelectedAccountId] = useState(initialAccountId);
  const [selectedWindowId, setSelectedWindowId] = useState(
    queryTradeId ? "win-all-recent" : OUTAGE_WINDOWS[0].id,
  );
  const [customStartUtc, setCustomStartUtc] = useState("2026-12-01T12:00");
  const [customEndUtc, setCustomEndUtc] = useState("2026-12-01T14:00");
  const [selectedTradeIds, setSelectedTradeIds] = useState<string[]>(
    queryTradeId ? [queryTradeId] : [],
  );
  const [generalDisconnectClaim, setGeneralDisconnectClaim] = useState(false);

  const [claimType, setClaimType] = useState<ClaimType>("Excessive Slippage");
  const [expectedFill, setExpectedFill] = useState("");
  const [actualFill, setActualFill] = useState("");
  const [claimedImpactUsd, setClaimedImpactUsd] = useState("");
  const [requestedRemedy, setRequestedRemedy] = useState<RequestedRemedy>(
    "Balance Credit Adjustment",
  );
  const [evidenceFileName, setEvidenceFileName] = useState<string>("");
  const [reason, setReason] = useState("");
  const [ledgerFilter, setLedgerFilter] = useState<"all" | TraderAppealItem["status"]>("all");

  const activeWindow =
    OUTAGE_WINDOWS.find((w) => w.id === selectedWindowId) ?? OUTAGE_WINDOWS[0];

  const effectiveWindowStart =
    selectedWindowId === "win-custom"
      ? `${customStartUtc}:00Z`
      : activeWindow.windowStart;
  const effectiveWindowEnd =
    selectedWindowId === "win-custom"
      ? `${customEndUtc}:59Z`
      : activeWindow.windowEnd;

  // Strictly return ONLY trades inside the selected UTC window (no silent fallback!)
  const windowTrades = useMemo(() => {
    const startMs = Date.parse(effectiveWindowStart);
    const endMs = Date.parse(effectiveWindowEnd);
    const accountTrades = store.closedTrades.filter(
      (t) => t.accountId === selectedAccountId,
    );
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return [];
    return accountTrades.filter((t) => {
      const closedMs = Date.parse(t.closedAt);
      return Number.isFinite(closedMs) && closedMs >= startMs && closedMs <= endMs;
    });
  }, [effectiveWindowEnd, effectiveWindowStart, selectedAccountId, store.closedTrades]);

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
    if (validSelectedTradeIds.length === 0 && !generalDisconnectClaim) {
      toast({
        title: "Select affected trades or confirm general disconnect",
        description:
          "Check at least one trade in the incident window, or check the general disconnect option.",
        variant: "destructive",
      });
      return;
    }
    if (reason.trim().length < 10) {
      toast({
        title: "Add incident explanation",
        description:
          "Describe the execution impact or slippage discrepancy (minimum 10 characters).",
        variant: "destructive",
      });
      return;
    }

    const firstTrade = windowTrades.find((t) => t.id === validSelectedTradeIds[0]);
    const structuredSummaryParts = [
      `[${claimType}]`,
      expectedFill && actualFill ? `Expected ${expectedFill} vs Actual ${actualFill}` : null,
      claimedImpactUsd ? `Claimed Impact: $${Number(claimedImpactUsd).toLocaleString()}` : null,
      `Remedy: ${requestedRemedy}`,
      evidenceFileName ? `Evidence: ${evidenceFileName}` : null,
      reason.trim(),
    ].filter(Boolean);

    const appeal = submitBreachOrOutageAppeal({
      accountId: selectedAccountId,
      kind: claimType === "Wrongful Breach" ? "breach-dispute" : "outage-claim",
      symbol: firstTrade?.symbol,
      affectedTradeIds: validSelectedTradeIds,
      reason: structuredSummaryParts.join(" · "),
      windowStart: effectiveWindowStart,
      windowEnd: effectiveWindowEnd,
    });

    setSelectedTradeIds([]);
    setGeneralDisconnectClaim(false);
    setExpectedFill("");
    setActualFill("");
    setClaimedImpactUsd("");
    setEvidenceFileName("");
    setReason("");
    toast({
      title: `Claim ${appeal.id} Submitted`,
      description: `Sent to Risk Appeals review (${validSelectedTradeIds.length} ${validSelectedTradeIds.length === 1 ? "ticket" : "tickets"} attached).`,
    });
  };

  const allAppeals = store.appeals;
  const filteredAppeals = useMemo(
    () =>
      ledgerFilter === "all"
        ? allAppeals
        : allAppeals.filter((a) => a.status === ledgerFilter),
    [allAppeals, ledgerFilter],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform Outage & Execution Claim"
        description="Submit verified bridge stalls, slippage discrepancies, or wrongful breach disputes directly to the Prop Risk Appeals Queue."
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

      {/* Live Broker / Bridge Status Strip */}
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {BROKER_BRIDGE_STATUS.map((node) => (
          <div
            key={node.name}
            className="flex items-center justify-between rounded-lg border border-border/80 bg-card px-3.5 py-2.5 text-xs"
          >
            <div className="flex items-center gap-2">
              <Activity className="h-3.5 w-3.5 text-emerald-600" />
              <div>
                <div className="font-semibold text-foreground">{node.name}</div>
                <div className="text-[11px] text-muted-foreground">{node.status}</div>
              </div>
            </div>
            <Badge variant="secondary" className="font-mono text-[10px]">
              {node.latency}
            </Badge>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <FileWarning className="h-4 w-4 text-primary" />
                File Outage / Slippage Claim
              </CardTitle>
              <Badge variant="outline" className="text-[11px]">
                <Clock className="me-1 h-3 w-3" />
                24–48h Risk Desk SLA
              </Badge>
            </div>
            <CardDescription>
              Select the trading account, incident window, claim type, and affected closed trades for
              automated tick-log verification.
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
                  <Label htmlFor="outage-window">Incident Window</Label>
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

              {selectedWindowId === "win-custom" ? (
                <div className="grid gap-3 rounded-lg border bg-muted/30 p-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="custom-start" className="text-xs">
                      Start Time (UTC)
                    </Label>
                    <Input
                      id="custom-start"
                      type="datetime-local"
                      value={customStartUtc}
                      onChange={(e) => setCustomStartUtc(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="custom-end" className="text-xs">
                      End Time (UTC)
                    </Label>
                    <Input
                      id="custom-end"
                      type="datetime-local"
                      value={customEndUtc}
                      onChange={(e) => setCustomEndUtc(e.target.value)}
                    />
                  </div>
                </div>
              ) : null}

              <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-xs">
                <div className="flex items-center gap-1.5 font-semibold text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  {activeWindow.summary}
                </div>
                <div className="mt-1 font-mono text-[11px] text-amber-900/80 dark:text-amber-200/80">
                  Window: {effectiveWindowStart.slice(0, 16).replace("T", " ")} →{" "}
                  {effectiveWindowEnd.slice(0, 16).replace("T", " ")} UTC · Servers:{" "}
                  {activeWindow.affectedServers}
                </div>
              </div>

              {/* Structured Claim Metadata */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="claim-type">Claim Type</Label>
                  <Select value={claimType} onValueChange={(v) => setClaimType(v as ClaimType)}>
                    <SelectTrigger id="claim-type">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Price Freeze">Price Freeze</SelectItem>
                      <SelectItem value="Excessive Slippage">Excessive Slippage</SelectItem>
                      <SelectItem value="Platform Disconnect">Platform Disconnect</SelectItem>
                      <SelectItem value="Bad Tick / Spike">Bad Tick / Spike</SelectItem>
                      <SelectItem value="Wrongful Breach">Wrongful Breach</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="requested-remedy">Requested Remedy</Label>
                  <Select
                    value={requestedRemedy}
                    onValueChange={(v) => setRequestedRemedy(v as RequestedRemedy)}
                  >
                    <SelectTrigger id="requested-remedy">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Balance Credit Adjustment">
                        Balance Credit Adjustment
                      </SelectItem>
                      <SelectItem value="Reinstate Breached Account">
                        Reinstate Breached Account
                      </SelectItem>
                      <SelectItem value="Reset Daily Drawdown HWM">
                        Reset Daily Drawdown Peak
                      </SelectItem>
                      <SelectItem value="Cancel Bad-Tick Fill">Cancel Bad-Tick Fill</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="expected-fill">Expected Fill Price</Label>
                  <Input
                    id="expected-fill"
                    placeholder="e.g. 2648.50"
                    value={expectedFill}
                    onChange={(e) => setExpectedFill(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="actual-fill">Actual Fill Price</Label>
                  <Input
                    id="actual-fill"
                    placeholder="e.g. 2641.20"
                    value={actualFill}
                    onChange={(e) => setActualFill(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="claimed-impact">Claimed $ Impact</Label>
                  <Input
                    id="claimed-impact"
                    type="number"
                    min="0"
                    step="1"
                    placeholder="e.g. 420"
                    value={claimedImpactUsd}
                    onChange={(e) => setClaimedImpactUsd(e.target.value)}
                  />
                </div>
              </div>

              {/* Strictly Window-Scoped Trades (No Silent Fallback or Silent Auto-Attach) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>Closed Trades Strictly Inside Window ({windowTrades.length})</Label>
                  <span className="font-mono text-xs text-muted-foreground">
                    {validSelectedTradeIds.length} selected
                  </span>
                </div>
                {windowTrades.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground space-y-2">
                    <p>
                      No closed trades on <strong>{selectedAccountId}</strong> fall inside this exact
                      UTC window.
                    </p>
                    <div className="flex flex-wrap justify-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setSelectedWindowId("win-all-recent")}
                      >
                        Switch to All Recent (30d)
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setSelectedWindowId("win-custom")}
                      >
                        Set Custom UTC Window
                      </Button>
                    </div>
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

                <label className="flex items-center gap-2 pt-1 text-xs text-muted-foreground cursor-pointer">
                  <Checkbox
                    checked={generalDisconnectClaim}
                    onCheckedChange={(v) => setGeneralDisconnectClaim(Boolean(v))}
                  />
                  <span>
                    General platform disconnect / unable to place or close orders (no specific ticket
                    attached)
                  </span>
                </label>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="evidence-file">Attach Evidence (MT5 Log / Screenshot)</Label>
                <div className="flex items-center gap-2">
                  <Input
                    id="evidence-file"
                    type="file"
                    accept=".png,.jpg,.jpeg,.pdf,.txt,.log"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      setEvidenceFileName(file ? file.name : "");
                    }}
                  />
                  {evidenceFileName ? (
                    <Badge variant="secondary" className="shrink-0 text-xs">
                      <Paperclip className="me-1 h-3 w-3" />
                      {evidenceFileName}
                    </Badge>
                  ) : null}
                </div>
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
                <Send className="me-1.5 h-4 w-4" />
                Submit Outage Claim to Risk Desk
              </Button>
            </form>
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-base">
                  <ShieldCheck className="h-4 w-4 text-primary" />
                  Claims Ledger ({filteredAppeals.length})
                </CardTitle>
                <Badge variant="secondary" className="text-[10px]">
                  24–48h SLA
                </Badge>
              </div>
              <CardDescription>
                Live synchronized status with Prop Admin Appeals Queue.
              </CardDescription>
              <div className="flex flex-wrap gap-1 pt-2">
                {(["all", "submitted", "accepted", "rejected"] as const).map((st) => (
                  <Button
                    key={st}
                    type="button"
                    size="sm"
                    variant={ledgerFilter === st ? "default" : "outline"}
                    className="h-7 px-2 text-[11px] capitalize"
                    onClick={() => setLedgerFilter(st)}
                  >
                    {st}
                  </Button>
                ))}
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {filteredAppeals.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                  No claims match the selected status filter.
                </p>
              ) : (
                filteredAppeals.map((a) => (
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
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                      <span className="font-medium text-foreground">
                        {a.kind === "outage-claim" ? "Outage Claim" : "Breach Dispute"}
                      </span>
                      <span aria-hidden="true" className="opacity-50">·</span>
                      <span>
                        {a.affectedTradeIds.length} {a.affectedTradeIds.length === 1 ? "trade" : "trades"}
                      </span>
                      <span aria-hidden="true" className="opacity-50">·</span>
                      <span>{a.submittedAt.slice(0, 10)}</span>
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
