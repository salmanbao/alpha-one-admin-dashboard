"use client";

/**
 * Live Competition War-Room
 *
 * Real-time tournament monitoring & integrity desk:
 *   • Live-ticking rank table (Play/Pause auto-tick + manual Tick button)
 *   • Suspicious-trade alert badges + "Flagged Only" filter
 *   • 1-Click Disqualify modal with structured reason codes + mandatory note
 *   • Automated Prize Settlement Review modal verifying zero unresolved
 *     suspicious flags before committing rank-by-rank cash & voucher rewards.
 */

import { useEffect, useMemo, useState } from "react";
import { formatCurrencyValue } from "@pfaas/platform-core";
import {
  clearCompetitionEntrantFlags,
  derivePrizeTiers,
  disqualifyCompetitionEntrant,
  reinstateCompetitionEntrant,
  settleCompetitionPrizes,
  tickCompetitionWarRoom,
  type Competition,
  type WarRoomEntrant,
} from "@/lib/competitions-operator-store";
import { exportToCsv } from "@/lib/platform/export-utils";
import {
  buildStandingsCsvRows,
  evaluateEntrantQualification,
} from "@/modules/challenges/competitions-logic";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import {
  Activity,
  AlertTriangle,
  Award,
  Ban,
  CheckCircle2,
  Download,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trophy,
} from "lucide-react";

const DQ_REASON_CODES = [
  "HFT / Tick Scalping",
  "Latency Arbitrage",
  "Account Sharing",
  "Hedging Collusion",
  "Prohibited News Trading",
] as const;

export function CompetitionWarRoom({
  competition,
  actorName,
  canManage,
}: {
  competition: Competition;
  actorName: string;
  canManage: boolean;
}) {
  const [autoTick, setAutoTick] = useState(false);
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [dqTarget, setDqTarget] = useState<WarRoomEntrant | null>(null);
  const [dqCode, setDqCode] = useState<string>(DQ_REASON_CODES[0]);
  const [dqNote, setDqNote] = useState("");
  const [clearFlagTarget, setClearFlagTarget] = useState<WarRoomEntrant | null>(null);
  const [clearFlagNote, setClearFlagNote] = useState("");
  const [settleOpen, setSettleOpen] = useState(false);

  useEffect(() => {
    if (!autoTick || competition.paused || competition.status === "completed") return;
    const id = setInterval(() => {
      tickCompetitionWarRoom(competition.id);
    }, 2500);
    return () => clearInterval(id);
  }, [autoTick, competition.id, competition.paused, competition.status]);

  const entrants = useMemo<WarRoomEntrant[]>(() => {
    if (competition.warRoomEntrants && competition.warRoomEntrants.length > 0) {
      return competition.warRoomEntrants;
    }
    const startBal = competition.startingBalanceUsd ?? 100000;
    return competition.leaderboard.map((row, idx) => ({
      id: `wr-fallback-${idx}`,
      trader: row.trader,
      login: `MT5-${902000 + idx * 13}`,
      equity: Math.round(startBal * (1 + row.score / 100)),
      returnPct: row.score,
      drawdownPct: Number((1.4 + idx * 0.6).toFixed(1)),
      trades: 16 + idx * 5,
      suspiciousFlags: [],
    }));
  }, [competition]);

  const rankedActive = useMemo(
    () =>
      entrants
        .filter((e) => !e.disqualified)
        .sort((a, b) => b.returnPct - a.returnPct),
    [entrants],
  );
  const disqualified = useMemo(() => entrants.filter((e) => e.disqualified), [entrants]);
  const flaggedActiveCount = rankedActive.filter((e) => e.suspiciousFlags.length > 0).length;

  const visibleActive = flaggedOnly
    ? rankedActive.filter((e) => e.suspiciousFlags.length > 0)
    : rankedActive;

  // Preview automated prize allocations
  const settlementPreview = useMemo(() => {
    const tiers = competition.prizeTiers?.length
      ? competition.prizeTiers
      : derivePrizeTiers(competition);
    return rankedActive.slice(0, Math.min(competition.payoutPlaces, rankedActive.length)).map((e, i) => {
      const rank = i + 1;
      const tier = tiers.find((t) => rank >= t.rankFrom && rank <= t.rankTo);
      const fallbackCash =
        rank === 1
          ? Math.round((competition.prizePool * competition.split.first) / 100)
          : rank === 2
            ? Math.round((competition.prizePool * competition.split.second) / 100)
            : rank === 3
              ? Math.round((competition.prizePool * competition.split.third) / 100)
              : 0;
      const cashUsd = tier?.kind === "cash" ? tier.valueUsd ?? fallbackCash : fallbackCash;
      return {
        rank,
        trader: e.trader,
        login: e.login,
        returnPct: e.returnPct,
        flagged: e.suspiciousFlags.length > 0,
        flags: e.suspiciousFlags,
        kind: tier?.kind ?? (rank <= 3 ? "cash" : "promo-credit"),
        rewardLabel:
          tier?.label ??
          (cashUsd > 0 ? `${formatCurrencyValue(cashUsd, "USD")} cash` : "Challenge Voucher"),
        cashUsd,
      };
    });
  }, [competition, rankedActive]);

  const unresolvedInPayoutBand = settlementPreview.filter((p) => p.flagged);

  const handleConfirmDisqualify = () => {
    if (!dqTarget) return;
    const res = disqualifyCompetitionEntrant(
      competition.id,
      dqTarget.id,
      dqCode,
      dqNote,
      actorName,
    );
    if (!res.ok) {
      toast({ title: "Cannot disqualify", description: res.error, variant: "destructive" });
      return;
    }
    toast({
      title: `${res.trader} disqualified`,
      description: `Standings re-ranked and audit event logged (${dqCode}).`,
    });
    setDqTarget(null);
    setDqNote("");
  };

  const handleConfirmClearFlag = () => {
    if (!clearFlagTarget || clearFlagNote.trim().length < 5) return;
    const res = clearCompetitionEntrantFlags(
      competition.id,
      clearFlagTarget.id,
      clearFlagNote,
      actorName,
    );
    if (!res.ok) {
      toast({ title: "Cannot clear flag", description: res.error, variant: "destructive" });
      return;
    }
    toast({
      title: `${res.trader} marked verified`,
      description: "Surveillance flag cleared with compliance audit note.",
    });
    setClearFlagTarget(null);
    setClearFlagNote("");
  };

  const handleReinstate = (entrant: WarRoomEntrant) => {
    const res = reinstateCompetitionEntrant(competition.id, entrant.id, actorName);
    if (!res.ok) {
      toast({ title: "Cannot reinstate", description: res.error, variant: "destructive" });
      return;
    }
    toast({
      title: `${res.trader} reinstated`,
      description: "Entrant restored to active standings and re-ranked.",
    });
  };

  const handleCommitSettlement = () => {
    const res = settleCompetitionPrizes(competition.id, actorName);
    if (!res.ok) {
      toast({ title: "Settlement blocked", description: res.error, variant: "destructive" });
      return;
    }
    toast({
      title: "Prize settlement committed",
      description: `${res.settlement.allocations.length} ranked payouts & vouchers distributed for ${competition.name}.`,
    });
    setSettleOpen(false);
  };

  return (
    <div className="space-y-4 rounded-xl border bg-card p-4 shadow-sm">
      {/* War-Room Header Controls */}
      <div className="flex flex-col gap-3 border-b pb-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Activity className="h-4 w-4 text-emerald-600" />
            <h3 className="text-sm font-bold text-foreground">
              Live Competition War-Room — {competition.name}
            </h3>
            <Badge variant={autoTick ? "default" : "outline"} className="text-[10px]">
              {autoTick ? "LIVE TICKING" : "MANUAL"}
            </Badge>
            {flaggedActiveCount > 0 ? (
              <Badge variant="destructive" className="gap-1 text-[10px]">
                <ShieldAlert className="h-3 w-3" /> {flaggedActiveCount} Flagged
              </Badge>
            ) : (
              <Badge variant="outline" className="gap-1 border-emerald-500/40 text-[10px] text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-3 w-3" /> Integrity Clear
              </Badge>
            )}
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Start balance {formatCurrencyValue(competition.startingBalanceUsd ?? 100000, "USD")} ·{" "}
            {(competition.entryFeeUsd ?? 0) > 0
              ? `$${competition.entryFeeUsd} buy-in`
              : "Free entry"}{" "}
            · Symbols: {(competition.allowedSymbols ?? ["EURUSD", "XAUUSD"]).join(", ")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={autoTick ? "default" : "outline"}
            className="h-8 gap-1.5 text-xs"
            disabled={competition.paused || competition.status === "completed"}
            onClick={() => setAutoTick((v) => !v)}
          >
            {autoTick ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {autoTick ? "Pause Feed" : "Auto-Tick"}
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-8 gap-1.5 text-xs"
            disabled={competition.paused || competition.status === "completed"}
            onClick={() => tickCompetitionWarRoom(competition.id)}
          >
            <RefreshCw className="h-3.5 w-3.5" /> Tick Now
          </Button>
          <Button
            size="sm"
            variant={flaggedOnly ? "destructive" : "outline"}
            className="h-8 gap-1.5 text-xs"
            onClick={() => setFlaggedOnly((f) => !f)}
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            Flagged Only ({flaggedActiveCount})
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-8 gap-1.5 text-xs"
            onClick={() => {
              const rows = buildStandingsCsvRows(competition);
              exportToCsv(`competition-${competition.id}-standings.csv`, rows);
            }}
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </Button>
          <Button
            size="sm"
            className="h-8 gap-1.5 text-xs"
            disabled={!canManage || competition.prizesDistributed}
            onClick={() => setSettleOpen(true)}
          >
            <Award className="h-3.5 w-3.5" />
            {competition.prizesDistributed ? "Prizes Settled" : "Prize Settlement Review"}
          </Button>
        </div>
      </div>

      {/* Live Rank Table */}
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-start text-xs">
          <thead className="bg-muted/50 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Rank</th>
              <th className="px-3 py-2">Trader / Login</th>
              <th className="px-3 py-2 text-end">Live Equity</th>
              <th className="px-3 py-2 text-end">Return %</th>
              <th className="px-3 py-2 text-end">Max DD %</th>
              <th className="px-3 py-2 text-end">Trades</th>
              <th className="px-3 py-2">Integrity Signals</th>
              <th className="px-3 py-2 text-end">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {visibleActive.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">
                  {flaggedOnly
                    ? "No flagged active entrants remaining — integrity checks clear."
                    : "No active entrants in this war-room yet."}
                </td>
              </tr>
            ) : (
              visibleActive.map((entrant) => {
                const rank = rankedActive.findIndex((r) => r.id === entrant.id) + 1;
                const isFlagged = entrant.suspiciousFlags.length > 0;
                return (
                  <tr
                    key={entrant.id}
                    className={isFlagged ? "bg-rose-500/5" : "hover:bg-muted/30"}
                  >
                    <td className="px-3 py-2.5 font-mono font-bold text-foreground">#{rank}</td>
                    <td className="px-3 py-2.5">
                      <p className="font-semibold text-foreground">{entrant.trader}</p>
                      <p className="font-mono text-[10px] text-muted-foreground">{entrant.login}</p>
                    </td>
                    <td className="px-3 py-2.5 text-end font-mono font-medium tabular-nums">
                      {formatCurrencyValue(entrant.equity, "USD")}
                    </td>
                    <td
                      className={`px-3 py-2.5 text-right font-mono font-bold tabular-nums ${
                        entrant.returnPct >= 0
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-rose-600 dark:text-rose-400"
                      }`}
                    >
                      {entrant.returnPct >= 0 ? "+" : ""}
                      {entrant.returnPct.toFixed(2)}%
                    </td>
                    <td className="px-3 py-2.5 text-end font-mono tabular-nums">
                      {entrant.drawdownPct.toFixed(1)}%
                    </td>
                    <td className="px-3 py-2.5 text-end font-mono tabular-nums">
                      {entrant.trades}
                    </td>
                    <td className="px-3 py-2.5">
                      {(() => {
                        const qual = evaluateEntrantQualification(entrant, competition.rules);
                        if (!isFlagged && qual.qualified) {
                          return (
                            <Badge variant="outline" className="border-emerald-500/30 text-[10px] text-emerald-700 dark:text-emerald-400">
                              Clean
                            </Badge>
                          );
                        }
                        return (
                          <div className="flex flex-wrap gap-1">
                            {entrant.suspiciousFlags.map((f) => (
                              <Badge key={f} variant="destructive" className="text-[10px]">
                                {f}
                              </Badge>
                            ))}
                            {!qual.qualified &&
                              qual.reasons.map((r) => (
                                <Badge
                                  key={r}
                                  variant="outline"
                                  className="border-amber-500/40 text-[10px] text-amber-700 dark:text-amber-300"
                                >
                                  {r}
                                </Badge>
                              ))}
                          </div>
                        );
                      })()}
                    </td>
                    <td className="px-3 py-2.5 text-end">
                      <div className="inline-flex items-center gap-1">
                        {isFlagged ? (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1 border-emerald-500/40 px-2 text-[11px] text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-400"
                            disabled={!canManage || competition.prizesDistributed}
                            onClick={() => {
                              setClearFlagTarget(entrant);
                              setClearFlagNote("");
                            }}
                          >
                            <ShieldCheck className="h-3 w-3" /> Clear Flag
                          </Button>
                        ) : null}
                        <Button
                          size="sm"
                          variant={isFlagged ? "destructive" : "outline"}
                          className="h-7 gap-1 px-2 text-[11px]"
                          disabled={!canManage || competition.prizesDistributed}
                          onClick={() => {
                            setDqTarget(entrant);
                            setDqCode(
                              entrant.suspiciousFlags[0]?.includes("HFT")
                                ? "HFT / Tick Scalping"
                                : entrant.suspiciousFlags[0]?.includes("Hedging")
                                  ? "Hedging Collusion"
                                  : DQ_REASON_CODES[0],
                            );
                            setDqNote("");
                          }}
                        >
                          <Ban className="h-3 w-3" /> Disqualify
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Disqualified Audit Trail */}
      {disqualified.length > 0 ? (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/5 p-3 space-y-1.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300">
            Disqualified Entrants ({disqualified.length})
          </p>
          {disqualified.map((d) => (
            <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span>
                <strong className="line-through text-foreground">{d.trader}</strong>{" "}
                <span className="font-mono text-[10px] text-muted-foreground">({d.login})</span>
                {" — "}
                <Badge variant="outline" className="text-[10px] text-rose-700 dark:text-rose-300">
                  {d.disqualifyReasonCode}
                </Badge>{" "}
                <span className="text-muted-foreground">{d.disqualifyNote}</span>
              </span>
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-muted-foreground">
                  by {d.disqualifiedBy}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-6 gap-1 px-2 text-[10px]"
                  disabled={!canManage || competition.prizesDistributed}
                  onClick={() => handleReinstate(d)}
                >
                  <RotateCcw className="h-3 w-3" /> Reinstate
                </Button>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {/* 1-Click Disqualify Modal */}
      <Dialog open={!!dqTarget} onOpenChange={(o) => !o && setDqTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
              <Ban className="h-4 w-4" /> Disqualify {dqTarget?.trader}
            </DialogTitle>
            <DialogDescription>
              Removing {dqTarget?.login} immediately re-ranks live standings and logs a critical
              compliance audit event.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            {dqTarget?.suspiciousFlags.length ? (
              <div className="rounded-md bg-rose-500/10 p-2.5 text-xs text-rose-800 dark:text-rose-200">
                Active surveillance flags: <strong>{dqTarget.suspiciousFlags.join(", ")}</strong>
              </div>
            ) : null}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Structured Reason Code</Label>
              <Select value={dqCode} onValueChange={setDqCode}>
                <SelectTrigger className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DQ_REASON_CODES.map((code) => (
                    <SelectItem key={code} value={code}>
                      {code}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dq-note" className="text-xs font-semibold">
                Mandatory Audit Note (min 5 chars)
              </Label>
              <Textarea
                id="dq-note"
                rows={3}
                value={dqNote}
                onChange={(e) => setDqNote(e.target.value)}
                placeholder="Cite tick timestamps, fill duration (<2s), or matching hedge order IDs…"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setDqTarget(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={dqNote.trim().length < 5}
              onClick={handleConfirmDisqualify}
            >
              Confirm Disqualification
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Clear Flag / Mark Verified Modal */}
      <Dialog open={!!clearFlagTarget} onOpenChange={(o) => !o && setClearFlagTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
              <ShieldCheck className="h-4 w-4" /> Clear Flag &amp; Mark Verified
            </DialogTitle>
            <DialogDescription>
              Clears active surveillance alerts on {clearFlagTarget?.trader} ({clearFlagTarget?.login}) after manual tick/execution review so settlement can proceed.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            {clearFlagTarget?.suspiciousFlags.length ? (
              <div className="rounded-md bg-amber-500/10 p-2.5 text-xs text-amber-800 dark:text-amber-200">
                Flags to clear: <strong>{clearFlagTarget.suspiciousFlags.join(", ")}</strong>
              </div>
            ) : null}
            <div className="space-y-1.5">
              <Label htmlFor="clear-flag-note" className="text-xs font-semibold">
                Verification Audit Note (min 5 chars)
              </Label>
              <Textarea
                id="clear-flag-note"
                rows={3}
                value={clearFlagNote}
                onChange={(e) => setClearFlagNote(e.target.value)}
                placeholder="e.g. Verified unique device/IP fingerprint and independent manual entries; false positive cleared."
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setClearFlagTarget(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={clearFlagNote.trim().length < 5}
              onClick={handleConfirmClearFlag}
            >
              Mark Verified
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Automated Prize Settlement Review Modal */}
      <Dialog open={settleOpen} onOpenChange={setSettleOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Trophy className="h-4 w-4 text-amber-500" />
              Automated Prize Settlement Review
            </DialogTitle>
            <DialogDescription>
              Verify rank-by-rank cash and voucher allocations before committing settlement for{" "}
              {competition.name}.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            {unresolvedInPayoutBand.length > 0 ? (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-800 dark:text-rose-200">
                <p className="font-bold">Settlement Gate Blocked</p>
                <p className="mt-0.5">
                  {unresolvedInPayoutBand.length} finisher(s) in the paid band still carry
                  suspicious-trade flags:{" "}
                  <strong>{unresolvedInPayoutBand.map((u) => u.trader).join(", ")}</strong>.
                  Disqualify flagged entrants in the War-Room before committing prize settlement.
                </p>
              </div>
            ) : (
              <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-800 dark:text-emerald-200">
                <p className="font-bold">Integrity Pre-Check Passed</p>
                <p className="mt-0.5">
                  Zero unresolved suspicious-trade flags among ranked payout finishers. Ready to
                  commit cash payouts and challenge vouchers.
                </p>
              </div>
            )}

            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-start text-xs">
                <thead className="bg-muted/50 text-[10px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2">Rank</th>
                    <th className="px-3 py-2">Trader</th>
                    <th className="px-3 py-2 text-end">Return</th>
                    <th className="px-3 py-2">Reward Allocation</th>
                    <th className="px-3 py-2 text-end">Cash USD</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {settlementPreview.map((row) => (
                    <tr key={row.rank} className={row.flagged ? "bg-rose-500/10" : undefined}>
                      <td className="px-3 py-2 font-mono font-bold">#{row.rank}</td>
                      <td className="px-3 py-2">
                        <span className="font-medium text-foreground">{row.trader}</span>
                        {row.flagged ? (
                          <Badge variant="destructive" className="ms-1.5 text-[9px]">
                            FLAGGED
                          </Badge>
                        ) : null}
                      </td>
                      <td className="px-3 py-2 text-end font-mono text-emerald-600">
                        +{row.returnPct.toFixed(2)}%
                      </td>
                      <td className="px-3 py-2">
                        <Badge variant="outline" className="me-1.5 text-[10px] capitalize">
                          {row.kind}
                        </Badge>
                        {row.rewardLabel}
                      </td>
                      <td className="px-3 py-2 text-end font-mono font-semibold">
                        {row.cashUsd > 0 ? formatCurrencyValue(row.cashUsd, "USD") : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setSettleOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={unresolvedInPayoutBand.length > 0 || settlementPreview.length === 0}
              onClick={handleCommitSettlement}
            >
              Commit Prize Settlement
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
