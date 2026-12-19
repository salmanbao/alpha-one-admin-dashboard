"use client";

import { Fragment, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Search,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Trophy,
  UserMinus,
} from "lucide-react";
import {
  computeCompetitionPercentile,
  computePrizeCutoffGap,
  type CompetitionStandingRow,
} from "@pfaas/platform-core";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  EmptySectionCard,
  KpiMetricCard,
  PageHeader,
  formatUsd,
} from "@/components/trader/shared";
import { useToast } from "@/hooks/use-toast";
import {
  joinCompetition,
  leaveCompetition,
  useTraderStore,
} from "@/lib/trader-store";
import {
  buildCompetitionStandingsWithSelf,
  competitionStatusClass,
  competitionStatusLabel,
} from "../components/competition-shared";

export function CompetitionDetailPage({ id }: { id?: string }) {
  const store = useTraderStore();
  const { toast } = useToast();
  const [standingsQuery, setStandingsQuery] = useState("");
  const [showCompPassword, setShowCompPassword] = useState(false);
  const [inspectedRow, setInspectedRow] = useState<CompetitionStandingRow | null>(null);
  const [prizeClaimed, setPrizeClaimed] = useState(false);

  const comp = useMemo(() => {
    if (!id) return store.competitions[0];
    return store.competitions.find((c) => c.id === id);
  }, [store.competitions, id]);

  const linkedAccount = useMemo(() => {
    if (!comp?.competitionAccountId) return null;
    return store.accounts.find((a) => a.id === comp.competitionAccountId) ?? null;
  }, [store.accounts, comp]);

  const allStandings = useMemo(() => {
    if (!comp) return [];
    return buildCompetitionStandingsWithSelf(
      comp,
      store.profile.fullName,
      store.profile.country,
    );
  }, [comp, store.profile.fullName, store.profile.country]);

  const filteredStandings = useMemo(() => {
    const q = standingsQuery.trim().toLowerCase();
    if (!q) return allStandings;
    return allStandings.filter((row) =>
      `${row.handle} ${row.country} #${row.rank}`.toLowerCase().includes(q),
    );
  }, [allStandings, standingsQuery]);

  if (!comp) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Competition Not Found"
          description="The requested tournament could not be located or may have been archived."
          actions={
            <Button variant="outline" size="sm" asChild>
              <Link href="/competitions">
                <ArrowLeft className="mr-1.5 h-4 w-4" />
                Back to Competitions
              </Link>
            </Button>
          }
        />
        <EmptySectionCard
          title="Tournament unavailable"
          description="Return to the main competitions lobby to browse active, upcoming, and settled monthly brackets."
          action={
            <Button asChild>
              <Link href="/competitions">Browse Active Tournaments</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const percentile = comp.joined
    ? computeCompetitionPercentile(comp.myRank, comp.entrants)
    : null;

  const cutoff =
    comp.joined && comp.standings && comp.standings.length > 0
      ? computePrizeCutoffGap(
          comp.myRank,
          comp.myReturnPct,
          comp.standings,
          comp.prizeSpotsPaid ?? 10,
        )
      : null;

  const startEquity = comp.startingEquityUsd ?? 100_000;
  const selfEquity = Math.round(startEquity * (1 + (comp.myReturnPct ?? 0) / 100));
  const prizeCutoffRank = comp.prizeSpotsPaid ?? 10;
  const terminalHref = comp.competitionAccountId
    ? `/web-terminal?accountId=${encodeURIComponent(comp.competitionAccountId)}`
    : "/web-terminal";

  const kycVerified = store.kyc.status === "verified";
  const kycStatusLabel =
    store.kyc.status === "verified"
      ? "Verified"
      : store.kyc.status === "in_review"
        ? "In Review"
        : store.kyc.status === "action_required"
          ? "Action Required"
          : "Not Started";

  const minDaysRequired = comp.minTradingDays ?? 5;
  const daysCompleted = comp.myTradingDays ?? 0;
  const daysMet = daysCompleted >= minDaysRequired;
  const ddIntact =
    (comp.myDailyDrawdownUsedPct ?? 0) < (comp.maxDailyLossPct ?? 5) &&
    (comp.myMaxDrawdownUsedPct ?? 0) < (comp.maxDrawdownPct ?? 10) &&
    linkedAccount?.status !== "breached";

  const finishedInPrizeZone =
    comp.joined &&
    comp.status === "completed" &&
    (comp.myRank ?? 9999) <= prizeCutoffRank;

  const compCredentials = {
    platform: linkedAccount?.platform ?? "MetaTrader 5",
    server: linkedAccount?.server ?? "ApexMarkets-Comp01",
    loginId: linkedAccount?.loginId ?? `9${store.profile.traderId.slice(-5)}01`,
    masterPassword:
      linkedAccount?.credentials?.masterPassword ?? `ApX#${store.profile.traderId.slice(-4)}!Cmp`,
    investorPassword:
      linkedAccount?.credentials?.investorPassword ?? `Inv#${store.profile.traderId.slice(-4)}!Obs`,
  };

  const copyCredential = (label: string, value: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(value).catch(() => {});
    }
    toast({ title: `${label} copied`, description: value });
  };

  const handleDownloadCertificate = () => {
    const certHtml = `<!doctype html>
<html>
<head><meta charset="utf-8"><title>Competition Certificate — ${comp.title}</title>
<style>body{font-family:Georgia,serif;background:#0f1914;color:#f7f4ee;padding:48px;text-align:center}.card{max-width:720px;margin:0 auto;border:2px solid #8ee0aa;padding:40px;border-radius:16px}h1{color:#8ee0aa;margin-bottom:8px}.meta{font-family:monospace;font-size:13px;color:#cbd5e1;margin-top:24px}</style>
</head>
<body><div class="card">
<p style="letter-spacing:3px;font-size:12px;text-transform:uppercase">Apex Markets Institutional Competitions</p>
<h1>Certificate of Tournament Achievement</h1>
<p>Awarded to <strong>${store.profile.fullName}</strong> (${store.profile.traderId})</p>
<p>For finishing <strong>Rank #${comp.myRank ?? "—"}</strong> of ${comp.entrants.toLocaleString()} traders in <strong>${comp.title}</strong> (${comp.monthLabel}) with a verified return of <strong>+${(comp.myReturnPct ?? 0).toFixed(2)}%</strong>.</p>
<div class="meta">Account: ${comp.competitionAccountId ?? "CMP-VERIFIED"} · Issued: ${new Date().toISOString().slice(0, 10)}</div>
</div></body></html>`;
    const blob = new Blob([certHtml], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${comp.id}-certificate.html`;
    a.click();
    URL.revokeObjectURL(url);
    toast({
      title: "Competition certificate downloaded",
      description: `Saved official finish certificate for ${comp.title} (#${comp.myRank ?? "—"}).`,
    });
  };

  const handleClaimPrize = () => {
    setPrizeClaimed(true);
    toast({
      title: "Tournament prize claim queued",
      description: `Reward for Rank #${comp.myRank ?? "—"} in ${comp.title} routed to your default payout wallet & challenge voucher vault.`,
    });
  };

  const handleJoin = () => {
    const res = joinCompetition(comp.id);
    if (!res.ok) {
      toast({ title: "Registration error", description: res.message, variant: "destructive" });
      return;
    }
    toast({
      title: `Registered for ${comp.title}`,
      description: `Demo account ${res.competitionAccountId} ready in Web Terminal.`,
    });
  };

  const handleLeave = () => {
    const res = leaveCompetition(comp.id);
    if (!res.ok) {
      toast({ title: "Cannot withdraw", description: res.message, variant: "destructive" });
      return;
    }
    toast({
      title: "Entry withdrawn",
      description: `You have withdrawn from ${comp.title}.`,
    });
  };

  const handleCopyShare = () => {
    const summary = comp.joined
      ? `${comp.title} — Rank #${comp.myRank} of ${comp.entrants.toLocaleString()} (${(comp.myReturnPct ?? 0) >= 0 ? "+" : ""}${(comp.myReturnPct ?? 0).toFixed(2)}%)`
      : `${comp.title} — ${formatUsd(comp.prizePoolUsd)} Prize Pool (${comp.monthLabel})`;
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(summary).catch(() => {});
    }
    toast({ title: "Tournament summary copied", description: summary });
  };

  return (
    <div className="space-y-6">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-muted-foreground">
        <Link
          href="/competitions"
          className="inline-flex items-center gap-1 hover:text-foreground transition-colors whitespace-nowrap"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Competitions
        </Link>
        <span aria-hidden="true">/</span>
        <span className="truncate text-foreground font-medium">{comp.title}</span>
      </nav>

      <PageHeader
        title={comp.title}
        description={`${comp.monthLabel} · ${comp.entrants.toLocaleString()} entrants · ${comp.subtitle ?? comp.rulesSummary}`}
        badge={
          <span className={`text-xs ${competitionStatusClass(comp.status)}`}>
            {competitionStatusLabel(comp.status)}
          </span>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={handleCopyShare} className="whitespace-nowrap">
              <Copy className="mr-1.5 h-3.5 w-3.5" />
              Copy Standing
            </Button>
            {comp.joined ? (
              comp.status === "live" ? (
                <Button size="sm" asChild className="whitespace-nowrap">
                  <Link href={terminalHref}>
                    <Terminal className="mr-1.5 h-3.5 w-3.5" />
                    Trade Arena
                  </Link>
                </Button>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                  <CheckCircle2 className="h-4 w-4" />
                  {comp.status === "completed"
                    ? `Finished #${comp.myRank}`
                    : `Registered (#${comp.myRank})`}
                </span>
              )
            ) : comp.status !== "completed" ? (
              <Button size="sm" onClick={handleJoin} className="whitespace-nowrap">
                Enter Free
              </Button>
            ) : null}
          </div>
        }
      />

      {/* Full-width 4-Column Specification KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <KpiMetricCard
          label="Total Prize Pool"
          value={formatUsd(comp.prizePoolUsd)}
          hint={`Top ${comp.prizeSpotsPaid ?? comp.prizes.length} finishers rewarded`}
          tone="positive"
          icon={<Trophy className="h-4 w-4" />}
        />
        <KpiMetricCard
          label="Starting Demo Capital"
          value={formatUsd(startEquity)}
          hint={`1:${comp.leverage ?? 50} leverage · Zero entry cost`}
        />
        <KpiMetricCard
          label="Drawdown Ceilings"
          value={`${comp.maxDailyLossPct ?? 5}% / ${comp.maxDrawdownPct ?? 10}%`}
          hint="Daily equity loss / max overall loss"
          tone="warning"
        />
        <KpiMetricCard
          label="Participants"
          value={comp.entrants.toLocaleString()}
          hint={comp.daysRemainingLabel ?? comp.monthLabel}
        />
      </div>

      {/* Main 2-Column Split: Left Tabbed Standings/Prizes/Rules + Right Telemetry Card */}
      <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
        <div className="lg:col-span-8">
          <Tabs defaultValue="standings" className="space-y-4">
            <TabsList>
              <TabsTrigger value="standings">Standings ({allStandings.length})</TabsTrigger>
              <TabsTrigger value="prizes">Prize Breakdown</TabsTrigger>
              <TabsTrigger value="rules">Rules &amp; Eligibility</TabsTrigger>
            </TabsList>

            <TabsContent value="standings" className="space-y-4">
              {comp.joined ? (
                <div className="sticky top-14 z-10 rounded-xl border border-primary/35 bg-background/95 px-4 py-3 shadow-sm backdrop-blur">
                  <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2">
                      <Trophy className="h-4 w-4 text-primary" />
                      <span className="font-semibold text-foreground">My Rank</span>
                      <span className="rounded-md bg-primary/10 px-2 py-0.5 font-mono text-sm font-bold text-primary tabular-nums">
                        #{comp.myRank ?? "—"}
                      </span>
                      {percentile ? (
                        <span className="hidden text-muted-foreground sm:inline">
                          (Top {percentile.topPct}%)
                        </span>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 font-mono tabular-nums">
                      <div>
                        <span className="text-muted-foreground">Return: </span>
                        <span
                          className={`font-semibold ${
                            (comp.myReturnPct ?? 0) >= 0
                              ? "text-emerald-700 dark:text-emerald-400"
                              : "text-destructive"
                          }`}
                        >
                          {(comp.myReturnPct ?? 0) >= 0 ? "+" : ""}
                          {(comp.myReturnPct ?? 0).toFixed(2)}%
                        </span>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Max Drawdown: </span>
                        <span className="font-semibold text-foreground">
                          {(comp.myMaxDrawdownUsedPct ?? 0).toFixed(2)}% / {comp.maxDrawdownPct ?? 10}%
                        </span>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Prize Cutoff: </span>
                        {cutoff ? (
                          cutoff.inPrizeZone ? (
                            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                              In Top {cutoff.cutoffRank} (+{cutoff.gapPct.toFixed(2)}%)
                            </span>
                          ) : (
                            <span className="font-semibold text-amber-700 dark:text-amber-400">
                              +{cutoff.gapPct.toFixed(2)}% to #{cutoff.cutoffRank}
                            </span>
                          )
                        ) : (
                          <span className="font-semibold text-foreground">Pending</span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}

              <Card>
                <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <CardTitle className="text-base">
                      {comp.status === "completed"
                        ? "Verified Final Leaderboard"
                        : "Live Tournament Standings"}
                    </CardTitle>
                    <CardDescription>
                      {cutoff
                        ? cutoff.inPrizeZone
                          ? `You are inside the Top ${cutoff.cutoffRank} prize zone (+${cutoff.gapPct.toFixed(2)}% cushion above cutoff).`
                          : `You need +${cutoff.gapPct.toFixed(2)}% additional return to reach the #${cutoff.cutoffRank} prize cutoff (+${cutoff.cutoffReturnPct.toFixed(2)}%).`
                        : comp.status === "upcoming"
                          ? "Leaderboard opens when trading begins on tournament start date."
                          : "Updated every 60 seconds based on closed + floating equity return."}
                    </CardDescription>
                  </div>
                  {allStandings.length > 0 ? (
                    <div className="relative w-full sm:w-56">
                      <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                      <Input
                        aria-label="Filter tournament standings"
                        value={standingsQuery}
                        onChange={(e) => setStandingsQuery(e.target.value)}
                        placeholder="Filter handle or rank..."
                        className="pl-8"
                      />
                    </div>
                  ) : null}
                </CardHeader>
                <CardContent>
                  {allStandings.length === 0 ? (
                    <div className="border-t border-border/60 py-10 text-center space-y-2">
                      <div className="text-sm font-medium text-foreground">
                        Pre-Registration Open ({comp.entrants.toLocaleString()} traders enrolled)
                      </div>
                      <p className="mx-auto max-w-md text-xs text-muted-foreground">
                        Trading accounts activate at 00:00 UTC on {comp.monthLabel.split("–")[0]?.trim()}. Register now to receive your demo credentials ahead of the bell.
                      </p>
                      {!comp.joined && comp.status !== "completed" ? (
                        <div className="pt-2">
                          <Button size="sm" onClick={handleJoin}>
                            Reserve Free Seat
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  ) : filteredStandings.length === 0 ? (
                    <div className="border-t border-border/60 py-8 text-center space-y-2">
                      <p className="text-xs text-muted-foreground">
                        No participants matched &ldquo;{standingsQuery}&rdquo;.
                      </p>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setStandingsQuery("")}
                      >
                        Clear Search
                      </Button>
                    </div>
                  ) : (
                    <>
                      <div className="hidden md:block">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Rank</TableHead>
                              <TableHead>Trader</TableHead>
                              <TableHead>Region</TableHead>
                              <TableHead className="text-right">Win / Profit Factor</TableHead>
                              <TableHead className="text-right">Max Drawdown</TableHead>
                              <TableHead className="text-right">Return %</TableHead>
                              <TableHead className="text-right">Equity</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {filteredStandings.map((row, idx) => {
                              const nextRow = filteredStandings[idx + 1];
                              const showCutoffDivider =
                                !standingsQuery.trim() &&
                                row.rank <= prizeCutoffRank &&
                                nextRow !== undefined &&
                                nextRow.rank > prizeCutoffRank;

                              return (
                                <Fragment key={`${row.rank}-${row.handle}`}>
                                  <TableRow
                                    onClick={() => setInspectedRow(row)}
                                    className={
                                      row.isSelf
                                        ? "cursor-pointer bg-primary/5 font-semibold hover:bg-primary/10"
                                        : "cursor-pointer hover:bg-muted/40"
                                    }
                                  >
                                    <TableCell className="font-mono tabular-nums">
                                      <span className="inline-flex items-center gap-1.5">
                                        #{row.rank}
                                        {row.rank <= prizeCutoffRank ? (
                                          <span
                                            className="h-1.5 w-1.5 rounded-full bg-emerald-500"
                                            title="Inside Prize Zone"
                                          />
                                        ) : null}
                                      </span>
                                    </TableCell>
                                    <TableCell>
                                      <span>{row.handle}</span>
                                    </TableCell>
                                    <TableCell className="font-mono text-xs text-muted-foreground">
                                      {row.country}
                                    </TableCell>
                                    <TableCell className="text-right font-mono text-xs tabular-nums">
                                      {row.tradesCount > 0
                                        ? `${row.winRatePct}% · ${row.profitFactor.toFixed(2)}`
                                        : "—"}
                                    </TableCell>
                                    <TableCell className="text-right font-mono text-xs tabular-nums">
                                      {row.maxDrawdownPct.toFixed(2)}%
                                    </TableCell>
                                    <TableCell
                                      className={`text-right font-mono font-semibold tabular-nums ${
                                        row.returnPct >= 0
                                          ? "text-emerald-700 dark:text-emerald-400"
                                          : "text-destructive"
                                      }`}
                                    >
                                      {row.returnPct >= 0 ? "+" : ""}
                                      {row.returnPct.toFixed(2)}%
                                    </TableCell>
                                    <TableCell className="text-right font-mono tabular-nums">
                                      {formatUsd(row.equityUsd)}
                                    </TableCell>
                                  </TableRow>
                                  {showCutoffDivider ? (
                                    <TableRow className="bg-amber-500/10 hover:bg-amber-500/10">
                                      <TableCell
                                        colSpan={7}
                                        className="py-1.5 text-center font-mono text-[11px] font-semibold uppercase tracking-wider text-amber-800 dark:text-amber-300"
                                      >
                                        ─── #{prizeCutoffRank} Prize Cutoff Zone · Top {prizeCutoffRank} Paid ───
                                      </TableCell>
                                    </TableRow>
                                  ) : null}
                                </Fragment>
                              );
                            })}
                          </TableBody>
                        </Table>
                      </div>

                      {/* Mobile <768px Stacked Cards */}
                      <div className="space-y-2.5 md:hidden">
                        {filteredStandings.map((row, idx) => {
                          const nextRow = filteredStandings[idx + 1];
                          const showCutoffDivider =
                            !standingsQuery.trim() &&
                            row.rank <= prizeCutoffRank &&
                            nextRow !== undefined &&
                            nextRow.rank > prizeCutoffRank;
                          return (
                            <Fragment key={`${row.rank}-${row.handle}`}>
                              <button
                                type="button"
                                onClick={() => setInspectedRow(row)}
                                className={`w-full space-y-2 rounded-xl border p-3 text-left text-xs transition-colors ${
                                  row.isSelf
                                    ? "border-primary/40 bg-primary/5"
                                    : "border-border/80 bg-muted/20 hover:bg-muted/40"
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono text-sm font-bold text-foreground">
                                      #{row.rank}
                                    </span>
                                    <span className="font-semibold text-foreground">{row.handle}</span>
                                    <span className="font-mono text-[11px] text-muted-foreground">
                                      {row.country}
                                    </span>
                                  </div>
                                  <span
                                    className={`font-mono text-sm font-semibold tabular-nums ${
                                      row.returnPct >= 0
                                        ? "text-emerald-700 dark:text-emerald-400"
                                        : "text-destructive"
                                    }`}
                                  >
                                    {row.returnPct >= 0 ? "+" : ""}
                                    {row.returnPct.toFixed(2)}%
                                  </span>
                                </div>
                                <div className="grid grid-cols-3 gap-2 font-mono text-[11px] text-muted-foreground tabular-nums">
                                  <div>
                                    Equity: <span className="text-foreground">{formatUsd(row.equityUsd)}</span>
                                  </div>
                                  <div>
                                    Max Drawdown: <span className="text-foreground">{row.maxDrawdownPct.toFixed(2)}%</span>
                                  </div>
                                  <div className="text-right">
                                    {row.tradesCount > 0 ? `${row.winRatePct}% · PF ${row.profitFactor.toFixed(2)}` : "—"}
                                  </div>
                                </div>
                              </button>
                              {showCutoffDivider ? (
                                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 py-1.5 text-center font-mono text-[11px] font-semibold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                                  #{prizeCutoffRank} — Prize Cutoff
                                </div>
                              ) : null}
                            </Fragment>
                          );
                        })}
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="prizes">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Prize Pool Distribution</CardTitle>
                  <CardDescription>
                    Total {formatUsd(comp.prizePoolUsd)} pool across cash payouts and instant funded challenge grants.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Placement</TableHead>
                        <TableHead>Combined Reward</TableHead>
                        <TableHead className="text-right">Cash Award</TableHead>
                        <TableHead className="text-right">Account Grant</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {comp.prizes.map((p) => (
                        <TableRow key={p.place}>
                          <TableCell className="font-semibold">{p.place}</TableCell>
                          <TableCell className="text-muted-foreground">{p.reward}</TableCell>
                          <TableCell className="text-right font-mono tabular-nums">
                            {p.cashUsd ? formatUsd(p.cashUsd) : "—"}
                          </TableCell>
                          <TableCell className="text-right font-medium text-foreground">
                            {p.accountGrant ?? "Included"}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="rules">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Risk Parameters &amp; Eligibility Rules</CardTitle>
                  <CardDescription>
                    Strict automated monitoring runs on every simulated tick; single breaches disqualify the tournament account only.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  {/* Live Qualification Checklist Gate */}
                  <div className="rounded-xl border border-border/80 bg-muted/20 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold uppercase tracking-wide text-foreground">
                          Live Prize Qualification Checklist Gate
                        </div>
                        <div className="text-xs text-muted-foreground">
                          All four automated settlement checks must pass before tournament prize release.
                        </div>
                      </div>
                      <Badge
                        variant={daysMet && kycVerified && ddIntact ? "secondary" : "outline"}
                        className={
                          daysMet && kycVerified && ddIntact
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                            : "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400"
                        }
                      >
                        {daysMet && kycVerified && ddIntact ? "All Gates Cleared" : "In Progress"}
                      </Badge>
                    </div>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {[
                        {
                          label: "Minimum Trading Days",
                          detail: `${daysCompleted} / ${minDaysRequired} qualifying UTC days`,
                          passed: daysMet,
                        },
                        {
                          label: "Zero News Violations",
                          detail: "0 Tier-1 blackout breaches recorded",
                          passed: true,
                        },
                        {
                          label: "Drawdown Integrity",
                          detail: ddIntact
                            ? `Daily ${(comp.myDailyDrawdownUsedPct ?? 0).toFixed(1)}% · Max ${(comp.myMaxDrawdownUsedPct ?? 0).toFixed(1)}%`
                            : "Drawdown floor exceeded",
                          passed: ddIntact,
                        },
                        {
                          label: "KYC Identity Status",
                          detail: kycVerified
                            ? `Verified (${store.kyc.provider ?? "Sumsub"})`
                            : `${kycStatusLabel} — required before cash settlement`,
                          passed: kycVerified,
                          href: !kycVerified ? "/verification" : undefined,
                        },
                      ].map((gate) => (
                        <div
                          key={gate.label}
                          className="flex items-start justify-between gap-2 rounded-lg border border-border/70 bg-card px-3 py-2.5 text-xs"
                        >
                          <div className="flex items-start gap-2">
                            {gate.passed ? (
                              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                            )}
                            <div>
                              <div className="font-semibold text-foreground">{gate.label}</div>
                              <div className="text-[11px] text-muted-foreground">{gate.detail}</div>
                            </div>
                          </div>
                          {gate.href ? (
                            <Link
                              href={gate.href}
                              className="shrink-0 font-medium text-primary hover:underline"
                            >
                              Verify
                            </Link>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="divide-y divide-border/70 border-y border-border/70">
                    {[
                      {
                        label: "Maximum Daily Loss",
                        value: `${comp.maxDailyLossPct ?? 5}% (${formatUsd((startEquity * (comp.maxDailyLossPct ?? 5)) / 100)})`,
                        note: "Calculated on prior 22:00 UTC equity/balance high-water mark",
                      },
                      {
                        label: "Maximum Overall Drawdown",
                        value: `${comp.maxDrawdownPct ?? 10}% (${formatUsd((startEquity * (comp.maxDrawdownPct ?? 10)) / 100)})`,
                        note: "Static floor below initial tournament equity",
                      },
                      {
                        label: "Minimum Trading Days",
                        value: `${comp.minTradingDays ?? 5} active days`,
                        note: "At least one executed trade per qualifying UTC session",
                      },
                      {
                        label: "Permitted Instruments",
                        value: comp.allowedInstruments ?? "FX Majors & Gold",
                        note: "Restricted symbols are blocked automatically on order entry",
                      },
                      {
                        label: "Expert Advisors (EAs) & Bots",
                        value: comp.eaAllowed ? "Allowed (No HFT arbitrage)" : "Discretionary / Manual Only",
                        note: "Trade-copying across multiple accounts is prohibited",
                      },
                      {
                        label: "High-Impact News Trading",
                        value: comp.newsTradingAllowed ? "Permitted" : "Restricted (+/- 2m window)",
                        note: "See Economic Calendar for Tier-1 blackout alerts",
                      },
                    ].map((rule) => (
                      <div
                        key={rule.label}
                        className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <div className="text-sm font-medium text-foreground">{rule.label}</div>
                          <div className="text-xs text-muted-foreground">{rule.note}</div>
                        </div>
                        <div className="font-mono text-sm font-semibold tabular-nums text-foreground sm:text-right">
                          {rule.value}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-foreground">
                      Anti-Abuse &amp; Verification Notes
                    </div>
                    <ul className="space-y-1.5 text-xs text-muted-foreground">
                      <li>• Only one tournament account per verified KYC profile ({store.profile.traderId}) is permitted.</li>
                      <li>• Latency arbitrage, tick scalping under 3 seconds, and cross-account hedging void leaderboard eligibility.</li>
                      <li>• Cash prizes settle within 48 hours of final audit to your default withdrawal method.</li>
                    </ul>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>

        {/* Right Column: My Tournament Telemetry & Registration Panel */}
        <div className="space-y-4 lg:col-span-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">
                {comp.joined ? "My Tournament Standing" : "Free Registration"}
              </CardTitle>
              <CardDescription>
                {comp.joined
                  ? `Account ${comp.competitionAccountId ?? "CMP-ACTIVE"} · ${store.profile.fullName}`
                  : "Join instantly with zero risk to your live funded accounts."}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {comp.joined ? (
                <>
                  <div className="grid grid-cols-2 gap-3 border-y border-border/60 py-3">
                    <div>
                      <div className="text-xs text-muted-foreground">Current Rank</div>
                      <div className="mt-0.5 font-mono text-2xl font-semibold tabular-nums text-foreground">
                        #{comp.myRank}
                      </div>
                      {percentile ? (
                        <div className="text-xs text-emerald-700 dark:text-emerald-400">
                          Top {percentile.topPct}% · {percentile.tierLabel}
                        </div>
                      ) : null}
                    </div>
                    <div>
                      <div className="text-xs text-muted-foreground">Account Return</div>
                      <div className="mt-0.5 font-mono text-2xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                        +{(comp.myReturnPct ?? 0).toFixed(2)}%
                      </div>
                      <div className="font-mono text-xs text-muted-foreground tabular-nums">
                        {formatUsd(selfEquity)}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-muted-foreground">Daily Loss Used</span>
                        <span className="font-mono font-medium tabular-nums">
                          {(comp.myDailyDrawdownUsedPct ?? 0).toFixed(2)}% / {comp.maxDailyLossPct ?? 5}%
                        </span>
                      </div>
                      <Progress
                        value={Math.min(
                          100,
                          ((comp.myDailyDrawdownUsedPct ?? 0) / (comp.maxDailyLossPct ?? 5)) * 100,
                        )}
                        className="h-1.5"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-muted-foreground">Overall Drawdown Used</span>
                        <span className="font-mono font-medium tabular-nums">
                          {(comp.myMaxDrawdownUsedPct ?? 0).toFixed(2)}% / {comp.maxDrawdownPct ?? 10}%
                        </span>
                      </div>
                      <Progress
                        value={Math.min(
                          100,
                          ((comp.myMaxDrawdownUsedPct ?? 0) / (comp.maxDrawdownPct ?? 10)) * 100,
                        )}
                        className="h-1.5"
                      />
                    </div>

                    <div className="flex items-center justify-between border-t border-border/60 pt-2.5 text-xs">
                      <span className="text-muted-foreground">Qualifying Days</span>
                      <span className="font-mono font-semibold tabular-nums text-foreground">
                        {comp.myTradingDays ?? 0} / {comp.minTradingDays ?? 5} min
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">Trades Executed</span>
                      <span className="font-mono font-semibold tabular-nums text-foreground">
                        {comp.myTradesCount ?? 0}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2 pt-1">
                    {comp.status === "live" ? (
                      <Button className="w-full" asChild>
                        <Link href={terminalHref}>
                          <Terminal className="mr-1.5 h-4 w-4" />
                          Launch Web Terminal
                        </Link>
                      </Button>
                    ) : null}

                    {comp.status === "completed" ? (
                      <div className="space-y-2">
                        {finishedInPrizeZone ? (
                          <Button
                            className="w-full"
                            disabled={prizeClaimed}
                            onClick={handleClaimPrize}
                          >
                            <Award className="mr-1.5 h-4 w-4" />
                            {prizeClaimed
                              ? "Prize Claim Submitted"
                              : `Claim Rank #${comp.myRank} Prize`}
                          </Button>
                        ) : null}
                        <Button
                          variant="outline"
                          size="sm"
                          className="w-full"
                          onClick={handleDownloadCertificate}
                        >
                          <Download className="mr-1.5 h-3.5 w-3.5" />
                          Download Competition Certificate
                        </Button>
                      </div>
                    ) : null}

                    {comp.status !== "completed" ? (
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button variant="outline" size="sm" className="w-full">
                            <UserMinus className="mr-1.5 h-3.5 w-3.5" />
                            Withdraw Entry
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Withdraw from {comp.title}?</AlertDialogTitle>
                            <AlertDialogDescription>
                              Your tournament demo account ({comp.competitionAccountId}) will be closed and removed from the active standings. You can re-enter later while registration remains open.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Keep Entry</AlertDialogCancel>
                            <AlertDialogAction onClick={handleLeave}>
                              Confirm Withdrawal
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    ) : null}
                  </div>
                </>
              ) : (
                <>
                  <div className="divide-y divide-border/60 border-y border-border/60 text-xs">
                    <div className="flex items-center justify-between py-2.5">
                      <span className="text-muted-foreground">Entry Fee</span>
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400">Free ($0.00)</span>
                    </div>
                    <div className="flex items-center justify-between py-2.5">
                      <span className="text-muted-foreground">Simulated Capital</span>
                      <span className="font-mono font-semibold tabular-nums">{formatUsd(startEquity)}</span>
                    </div>
                    <div className="flex items-center justify-between py-2.5">
                      <span className="text-muted-foreground">KYC Eligibility</span>
                      {kycVerified ? (
                        <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                          <ShieldCheck className="h-3.5 w-3.5" />
                          Verified
                        </span>
                      ) : (
                        <Link
                          href="/verification"
                          className="inline-flex items-center gap-1 font-medium text-amber-700 hover:underline dark:text-amber-400"
                        >
                          <ShieldAlert className="h-3.5 w-3.5" />
                          {kycStatusLabel}
                        </Link>
                      )}
                    </div>
                  </div>

                  {comp.status === "completed" ? (
                    <Button variant="outline" disabled className="w-full">
                      Registration Closed
                    </Button>
                  ) : (
                    <Button className="w-full" onClick={handleJoin}>
                      Enter Tournament Free
                    </Button>
                  )}
                </>
              )}
            </CardContent>
          </Card>

          {/* Competition Credentials Card (Right Rail) */}
          {comp.joined ? (
            <Card>
              <CardHeader className="pb-2.5">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <KeyRound className="h-4 w-4 text-primary" />
                  Competition Credentials
                </CardTitle>
                <CardDescription className="text-xs">
                  Dedicated isolated {compCredentials.platform} server login for {comp.competitionAccountId ?? "this bracket"}.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5 text-xs">
                {[
                  { label: "Platform", value: compCredentials.platform },
                  { label: "Server", value: compCredentials.server },
                  { label: "Login ID", value: compCredentials.loginId },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="flex items-center justify-between gap-2 border-b border-border/50 pb-2"
                  >
                    <span className="text-muted-foreground">{item.label}</span>
                    <div className="flex items-center gap-1">
                      <code className="font-mono font-semibold text-foreground">{item.value}</code>
                      <button
                        type="button"
                        onClick={() => copyCredential(item.label, item.value)}
                        className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                        aria-label={`Copy ${item.label}`}
                      >
                        <Copy className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))}
                <div className="flex items-center justify-between gap-2 pb-1">
                  <span className="text-muted-foreground">Master Password</span>
                  <div className="flex items-center gap-1">
                    <code className="font-mono font-semibold text-foreground">
                      {showCompPassword ? compCredentials.masterPassword : "••••••••••••"}
                    </code>
                    <button
                      type="button"
                      onClick={() => setShowCompPassword((v) => !v)}
                      className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                      aria-label="Reveal competition password"
                    >
                      {showCompPassword ? (
                        <EyeOff className="h-3 w-3" />
                      ) : (
                        <Eye className="h-3 w-3" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => copyCredential("Master Password", compCredentials.masterPassword)}
                      className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                      aria-label="Copy competition password"
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                  </div>
                </div>
                <Button variant="outline" size="sm" asChild className="w-full">
                  <Link href={terminalHref}>
                    <Terminal className="mr-1.5 h-3.5 w-3.5" />
                    Open in Web Terminal
                  </Link>
                </Button>
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Related Desks</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              <Button variant="outline" size="sm" asChild className="justify-start">
                <Link href="/leaderboard">Global Funded Leaderboard</Link>
              </Button>
              <Button variant="outline" size="sm" asChild className="justify-start">
                <Link href="/trading-credentials">Platform Logins &amp; Servers</Link>
              </Button>
              <Button variant="outline" size="sm" asChild className="justify-start">
                <Link href="/economic-calendar">Economic News Blackouts</Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Trader Stats Inspection Modal */}
      <Dialog
        open={inspectedRow !== null}
        onOpenChange={(open) => {
          if (!open) setInspectedRow(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          {inspectedRow ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center justify-between gap-2">
                  <span>{inspectedRow.handle}</span>
                  <Badge variant="outline" className="font-mono">
                    Rank #{inspectedRow.rank}
                  </Badge>
                </DialogTitle>
                <DialogDescription>
                  {comp.title} · Region {inspectedRow.country} ·{" "}
                  {inspectedRow.rank <= prizeCutoffRank
                    ? "Currently in Paid Prize Zone"
                    : `Outside Top ${prizeCutoffRank} Cutoff`}
                </DialogDescription>
              </DialogHeader>

              <div className="grid grid-cols-2 gap-3 py-2 text-xs">
                <div className="rounded-lg border bg-muted/20 p-3">
                  <div className="text-muted-foreground">Verified Return</div>
                  <div
                    className={`mt-1 font-mono text-lg font-bold tabular-nums ${
                      inspectedRow.returnPct >= 0
                        ? "text-emerald-700 dark:text-emerald-400"
                        : "text-destructive"
                    }`}
                  >
                    {inspectedRow.returnPct >= 0 ? "+" : ""}
                    {inspectedRow.returnPct.toFixed(2)}%
                  </div>
                </div>
                <div className="rounded-lg border bg-muted/20 p-3">
                  <div className="text-muted-foreground">Live Equity</div>
                  <div className="mt-1 font-mono text-lg font-bold tabular-nums text-foreground">
                    {formatUsd(inspectedRow.equityUsd)}
                  </div>
                </div>
                <div className="rounded-lg border bg-muted/20 p-3">
                  <div className="text-muted-foreground">Win Rate · Profit Factor</div>
                  <div className="mt-1 font-mono font-semibold tabular-nums text-foreground">
                    {inspectedRow.tradesCount > 0
                      ? `${inspectedRow.winRatePct}% · PF ${inspectedRow.profitFactor.toFixed(2)}`
                      : "—"}
                  </div>
                </div>
                <div className="rounded-lg border bg-muted/20 p-3">
                  <div className="text-muted-foreground">Max Drawdown Used</div>
                  <div className="mt-1 font-mono font-semibold tabular-nums text-foreground">
                    {inspectedRow.maxDrawdownPct.toFixed(2)}% / {comp.maxDrawdownPct ?? 10}%
                  </div>
                </div>
              </div>

              {comp.joined && !inspectedRow.isSelf ? (
                <div className="rounded-lg border border-border/80 bg-muted/30 px-3.5 py-2.5 text-xs text-muted-foreground">
                  Gap vs your standing (#{comp.myRank ?? "—"}):{" "}
                  <strong className="font-mono text-foreground">
                    {(inspectedRow.returnPct - (comp.myReturnPct ?? 0)) >= 0 ? "+" : ""}
                    {(inspectedRow.returnPct - (comp.myReturnPct ?? 0)).toFixed(2)}%
                  </strong>{" "}
                  return differential.
                </div>
              ) : null}

              <DialogFooter>
                <Button variant="outline" size="sm" onClick={() => setInspectedRow(null)}>
                  Close
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
