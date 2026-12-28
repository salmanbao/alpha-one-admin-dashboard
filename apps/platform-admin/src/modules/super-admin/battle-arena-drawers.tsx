"use client";

/**
 * Standardized drawers for Platform Super Admin Bynix Battles Governance:
 *   1. BattleEntityInspectorDrawer (`size="lg"`) — live inspection & adjudication
 *      for Scheduled Tournaments, PvP/Squad Arena Rooms, Cross-Challenge PvP Duels
 *      (with escrow ledger & dispute resolution), and Integrity Flags.
 *   2. LaunchFleetTournamentDrawer (`size="md"`) — create a new scheduled tournament
 *      under any provisioned prop firm, enforcing per-firm entry fee and seat caps.
 */

import { useEffect, useMemo, useState } from "react";
import {
  ARENA_DURATION_CATALOG,
  ARENA_MODE_CATALOG,
  BATTLE_MARKET_QUOTES,
  launchScheduledTournament,
  TOURNAMENT_TIER_CATALOG,
  type ArenaRoom,
  type BattleEscrowEntry,
  type BattleMatch,
  type IntegrityFlagItem,
  type ScheduledTournament,
  type TournamentTierId,
} from "@pfaas/platform-core";
import { recordAudit } from "@/lib/platform/console-store";
import {
  DrawerCopyButton,
  DrawerReadOnlyNotice,
  DrawerSection,
} from "@/components/platform/drawer-parts";
import { StatusBadge } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  CheckCircle2,
  Scale,
  ShieldAlert,
  Swords,
  Trophy,
  Users,
  XCircle,
} from "lucide-react";

export type BattleInspectorTarget =
  | { kind: "tournament"; id: string }
  | { kind: "room"; id: string }
  | { kind: "match"; id: string }
  | { kind: "flag"; id: string };

export interface ProvisionedFirmOption {
  tenantId: string;
  tenantName: string;
  maxEntryFeeCapUsd: number;
  maxCustomCapacityCap: number;
}

const RULE_LABELS: Record<IntegrityFlagItem["ruleTriggered"], string> = {
  cross_account_hedging: "Cross-Account Hedging",
  sybil_duplicate_entry: "Sybil Duplicate Entry",
  latency_tick_scalp: "Latency / Tick Scalp",
  min_activity_unmet: "Minimum Activity Unmet",
};

const STAKE_MODE_LABELS: Record<BattleMatch["stakeMode"], string> = {
  cash_escrow: "Cash Escrow",
  free_reset_bounty: "Free Reset Bounty",
  bragging_elo: "Ranked ELO",
};

const ESCROW_TYPE_LABELS: Record<BattleEscrowEntry["type"], string> = {
  stake_locked: "Stake Locked",
  payout_released: "Payout Released",
  rake_collected: "Rake Collected",
  escrow_refunded: "Escrow Refunded",
  firm_bounty: "Firm Bounty",
};

function formatUsd(val: number): string {
  return `$${val.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}

function formatRemaining(seconds: number): string {
  if (seconds <= 0) return "Ended";
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (hrs >= 24) {
    const days = Math.floor(hrs / 24);
    return `${days}d ${hrs % 24}h`;
  }
  return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
}

function formatTimestamp(iso: string): string {
  try {
    return new Date(iso).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function MetricTile({ label, value, mono = true }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="rounded-lg border border-border bg-muted/20 px-3 py-2">
      <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
        {label}
      </div>
      <div className={cn("mt-0.5 text-sm font-semibold text-foreground", mono && "font-mono tabular-nums")}>
        {value}
      </div>
    </div>
  );
}

export function BattleEntityInspectorDrawer({
  target,
  onClose,
  tournaments,
  arenaRooms,
  matches,
  escrowLedger,
  integrityFlags,
  tenantNameById,
  isReadOnly,
  onResolveFlag,
  onSettleMatch,
  onFlagMatch,
  onResolveDispute,
}: {
  target: BattleInspectorTarget | null;
  onClose: () => void;
  tournaments: ScheduledTournament[];
  arenaRooms: ArenaRoom[];
  matches: BattleMatch[];
  escrowLedger: BattleEscrowEntry[];
  integrityFlags: IntegrityFlagItem[];
  tenantNameById: Record<string, string>;
  isReadOnly: boolean;
  onResolveFlag: (flagId: string, resolution: "cleared" | "disqualified") => void;
  onSettleMatch: (matchId: string, note: string) => void;
  onFlagMatch: (matchId: string, reason: string) => void;
  onResolveDispute: (
    matchId: string,
    action: "void_refund" | "clear_resume" | "award_challenger" | "award_opponent",
    note: string,
  ) => void;
}) {
  const [adjudicationNote, setAdjudicationNote] = useState("");

  useEffect(() => {
    setAdjudicationNote("");
  }, [target?.kind, target?.id]);

  const tournament = useMemo(
    () => (target?.kind === "tournament" ? tournaments.find((t) => t.id === target.id) ?? null : null),
    [target, tournaments],
  );
  const room = useMemo(
    () => (target?.kind === "room" ? arenaRooms.find((r) => r.id === target.id) ?? null : null),
    [target, arenaRooms],
  );
  const match = useMemo(
    () => (target?.kind === "match" ? matches.find((m) => m.id === target.id) ?? null : null),
    [target, matches],
  );
  const flag = useMemo(
    () => (target?.kind === "flag" ? integrityFlags.find((f) => f.id === target.id) ?? null : null),
    [target, integrityFlags],
  );

  const matchEscrowRows = useMemo(
    () => (match ? escrowLedger.filter((e) => e.battleId === match.id) : []),
    [match, escrowLedger],
  );

  const headerInfo = useMemo(() => {
    if (tournament) {
      return {
        icon: Trophy,
        title: tournament.title,
        subtitle: `${tenantNameById[tournament.tenantId] ?? tournament.tenantId} · ${tournament.subtitle}`,
      };
    }
    if (room) {
      return {
        icon: Users,
        title: room.title,
        subtitle: `${tenantNameById[room.tenantId] ?? room.tenantId} · Party Code ${room.partyCode}`,
      };
    }
    if (match) {
      return {
        icon: Swords,
        title: match.title,
        subtitle: `${match.tenantName} · ${match.durationLabel} · ${STAKE_MODE_LABELS[match.stakeMode]}`,
      };
    }
    if (flag) {
      return {
        icon: ShieldAlert,
        title: `${flag.traderHandle} · ${RULE_LABELS[flag.ruleTriggered]}`,
        subtitle: `${tenantNameById[flag.tenantId] ?? flag.tenantId} · ${flag.battleTitle}`,
      };
    }
    return {
      icon: Swords,
      title: "Battle Inspector",
      subtitle: "Live competition, escrow, and integrity telemetry.",
    };
  }, [tournament, room, match, flag, tenantNameById]);

  const HeaderIcon = headerInfo.icon;

  return (
    <Sheet open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent size="lg" className="flex flex-col p-0">
        <SheetHeader className="border-b border-border px-6 py-4">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/40 text-primary">
              <HeaderIcon className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <SheetTitle className="truncate text-base">{headerInfo.title}</SheetTitle>
              <SheetDescription className="mt-0.5 text-xs">{headerInfo.subtitle}</SheetDescription>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {tournament && (
                  <>
                    <Badge variant="outline" className="text-[10px] uppercase">
                      {TOURNAMENT_TIER_CATALOG.find((t) => t.id === tournament.tier)?.label ?? tournament.tier}
                    </Badge>
                    <StatusBadge
                      tone={
                        tournament.status === "live"
                          ? "success"
                          : tournament.status === "coming_soon"
                            ? "warning"
                            : "muted"
                      }
                    >
                      {tournament.status.replace("_", " ")}
                    </StatusBadge>
                    {tournament.isCommunityHosted && (
                      <Badge variant="secondary" className="text-[10px]">
                        Community · {tournament.hostHandle ?? "host"}
                      </Badge>
                    )}
                    {tournament.isPrivate && (
                      <Badge variant="outline" className="text-[10px]">
                        Private
                      </Badge>
                    )}
                    <DrawerCopyButton value={tournament.id} label="Copy ID" />
                    {tournament.inviteCode && (
                      <DrawerCopyButton value={tournament.inviteCode} label={`Copy ${tournament.inviteCode}`} />
                    )}
                  </>
                )}
                {room && (
                  <>
                    <Badge variant="outline" className="text-[10px]">
                      {ARENA_MODE_CATALOG.find((m) => m.id === room.mode)?.label ?? room.mode}
                    </Badge>
                    <Badge variant="secondary" className="text-[10px]">
                      {ARENA_DURATION_CATALOG.find((d) => d.id === room.duration)?.label ?? room.duration}
                    </Badge>
                    <StatusBadge
                      tone={room.status === "live" ? "success" : room.status === "settled" ? "muted" : "warning"}
                    >
                      {room.status.replace("_", " ")}
                    </StatusBadge>
                    <DrawerCopyButton value={room.id} label="Copy Room ID" />
                    <DrawerCopyButton value={room.partyCode} label={`Copy ${room.partyCode}`} />
                  </>
                )}
                {match && (
                  <>
                    <Badge
                      variant={match.compatibilityMode === "cross_challenge" ? "default" : "outline"}
                      className="text-[10px]"
                    >
                      {match.compatibilityMode === "cross_challenge" ? "Cross-Challenge" : "Same-Challenge"}
                    </Badge>
                    <Badge variant="secondary" className="text-[10px]">
                      {STAKE_MODE_LABELS[match.stakeMode]}
                    </Badge>
                    <StatusBadge
                      tone={
                        match.status === "live"
                          ? "success"
                          : match.status === "flagged"
                            ? "danger"
                            : match.status === "open"
                              ? "warning"
                              : "muted"
                      }
                    >
                      {match.status}
                    </StatusBadge>
                    <DrawerCopyButton value={match.id} label={`Copy ${match.id}`} />
                  </>
                )}
                {flag && (
                  <>
                    <StatusBadge tone={flag.severity === "high" ? "danger" : "warning"}>
                      {flag.severity} severity
                    </StatusBadge>
                    <StatusBadge
                      tone={
                        flag.status === "open"
                          ? "warning"
                          : flag.status === "cleared"
                            ? "success"
                            : "danger"
                      }
                    >
                      {flag.status}
                    </StatusBadge>
                    <Badge variant="outline" className="text-[10px]">
                      {RULE_LABELS[flag.ruleTriggered]}
                    </Badge>
                    <DrawerCopyButton value={flag.id} label="Copy Flag ID" />
                    <DrawerCopyButton value={flag.accountCode} label={`Copy ${flag.accountCode}`} />
                  </>
                )}
              </div>
            </div>
          </div>
        </SheetHeader>

        <SheetBody className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {isReadOnly && <DrawerReadOnlyNotice />}

          {/* TOURNAMENT VIEW */}
          {tournament && (
            <>
              <DrawerSection title="Competition Rules">
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  <MetricTile label="Entry Fee" value={formatUsd(tournament.entryFeeUsd)} />
                  <MetricTile label="Prize Pool" value={formatUsd(tournament.prizePoolUsd)} />
                  <MetricTile label="Starting Balance" value={formatUsd(tournament.startingBalanceUsd)} />
                  <MetricTile
                    label="Max Drawdown"
                    value={
                      tournament.maxDailyDrawdownPct
                        ? `${tournament.maxDailyDrawdownPct}% / ${tournament.maxOverallDrawdownPct ?? tournament.maxDrawdownPct}%`
                        : `${tournament.maxDrawdownPct}%`
                    }
                  />
                  <MetricTile label="Leverage" value={`1:${tournament.leverage}`} />
                  <MetricTile label="Min Trades" value={`${tournament.minTradesRequired}`} />
                  <MetricTile label="Duration" value={tournament.durationLabel} mono={false} />
                  <MetricTile
                    label="Capacity"
                    value={`${tournament.participantsCount} / ${tournament.maxCapacity}`}
                  />
                  <MetricTile label="Season Multiplier" value={`${tournament.seasonPointsMultiplier}x`} />
                </div>
                <div className="rounded-lg border border-border bg-muted/15 px-3 py-2 text-xs text-muted-foreground">
                  <span className="font-semibold text-foreground">Market Scope: </span>
                  {tournament.allowedSymbols === "ALL"
                    ? "All multi-asset instruments"
                    : tournament.allowedSymbols.join(", ")}
                  <span className="mx-2">·</span>
                  <span className="font-semibold text-foreground">Clock: </span>
                  {formatRemaining(tournament.countdownSeconds)}
                </div>
              </DrawerSection>

              <DrawerSection title="Prize Breakdown" badge={<Badge variant="outline" className="text-[10px]">{tournament.prizeBreakdown.length} tiers</Badge>}>
                <div className="overflow-x-auto rounded-lg border border-border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-[11px]">Place</TableHead>
                        <TableHead className="text-right text-[11px]">Share</TableHead>
                        <TableHead className="text-right text-[11px]">Payout</TableHead>
                        <TableHead className="text-right text-[11px]">Season Pts</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {tournament.prizeBreakdown.map((row) => (
                        <TableRow key={row.place}>
                          <TableCell className="text-xs font-medium">{row.place}</TableCell>
                          <TableCell className="text-right font-mono text-xs tabular-nums">{row.pct}%</TableCell>
                          <TableCell className="text-right font-mono text-xs tabular-nums">{formatUsd(row.amountUsd)}</TableCell>
                          <TableCell className="text-right font-mono text-xs tabular-nums">{row.seasonPoints}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </DrawerSection>

              <DrawerSection
                title="Live Leaderboard"
                badge={<Badge variant="outline" className="text-[10px]">{tournament.leaderboard.length} ranked</Badge>}
              >
                {tournament.leaderboard.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-xs text-muted-foreground">
                    No ranked demo accounts submitted yet for this tournament.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-lg border border-border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-[11px]">#</TableHead>
                          <TableHead className="text-[11px]">Trader / Account</TableHead>
                          <TableHead className="text-right text-[11px]">Equity</TableHead>
                          <TableHead className="text-right text-[11px]">Return</TableHead>
                          <TableHead className="text-right text-[11px]">Max DD</TableHead>
                          <TableHead className="text-right text-[11px]">Trades</TableHead>
                          <TableHead className="text-right text-[11px]">ELO</TableHead>
                          <TableHead className="text-[11px]">Status</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {tournament.leaderboard.map((row, idx) => (
                          <TableRow key={row.accountCode}>
                            <TableCell className="font-mono text-xs font-semibold tabular-nums">{idx + 1}</TableCell>
                            <TableCell>
                              <div className="text-xs font-medium text-foreground">{row.handle}</div>
                              <div className="font-mono text-[10px] text-muted-foreground">{row.accountCode}</div>
                            </TableCell>
                            <TableCell className="text-right font-mono text-xs tabular-nums">
                              {formatUsd(row.currentEquity)}
                            </TableCell>
                            <TableCell
                              className={cn(
                                "text-right font-mono text-xs font-semibold tabular-nums",
                                row.returnPct >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive",
                              )}
                            >
                              {row.returnPct >= 0 ? "+" : ""}
                              {row.returnPct.toFixed(2)}%
                            </TableCell>
                            <TableCell className="text-right font-mono text-xs tabular-nums">
                              {row.maxIntradayDrawdownPct.toFixed(1)}%
                            </TableCell>
                            <TableCell className="text-right font-mono text-xs tabular-nums">{row.tradesCount}</TableCell>
                            <TableCell className="text-right font-mono text-xs tabular-nums">{row.eloRating}</TableCell>
                            <TableCell>
                              <StatusBadge
                                tone={
                                  row.status === "ACTIVE"
                                    ? "success"
                                    : row.status === "BREACHED"
                                      ? "danger"
                                      : "muted"
                                }
                              >
                                {row.status}
                              </StatusBadge>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </DrawerSection>
            </>
          )}

          {/* ARENA ROOM VIEW */}
          {room && (
            <>
              <DrawerSection title="Room Economics & Clock">
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  <MetricTile label="Entry Fee" value={formatUsd(room.entryFeeUsd)} />
                  <MetricTile label="Total Pot" value={formatUsd(room.potUsd)} />
                  <MetricTile label="Rake" value={`${room.rakePct}%`} />
                  <MetricTile label="Starting Balance" value={formatUsd(room.startingBalanceUsd)} />
                  <MetricTile label="Max Drawdown" value={`${room.maxDrawdownPct}%`} />
                  <MetricTile label="Time Left" value={formatRemaining(room.remainingSeconds)} mono={false} />
                </div>
                <div className="rounded-lg border border-border bg-muted/15 px-3 py-2 text-xs text-muted-foreground">
                  <span className="font-semibold text-foreground">Symbols: </span>
                  {room.allowedSymbols === "ALL" ? "All instruments" : room.allowedSymbols.join(", ")}
                  <span className="mx-2">·</span>
                  <span className="font-semibold text-foreground">Created: </span>
                  {formatTimestamp(room.createdAt)}
                  {room.winnerLabel && (
                    <>
                      <span className="mx-2">·</span>
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                        Winner: {room.winnerLabel}
                      </span>
                    </>
                  )}
                </div>
              </DrawerSection>

              <DrawerSection
                title="Participant Roster"
                badge={<Badge variant="outline" className="text-[10px]">{room.participants.length} seated</Badge>}
              >
                <div className="overflow-x-auto rounded-lg border border-border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-[11px]">Team</TableHead>
                        <TableHead className="text-[11px]">Trader</TableHead>
                        <TableHead className="text-right text-[11px]">ELO</TableHead>
                        <TableHead className="text-right text-[11px]">Equity</TableHead>
                        <TableHead className="text-right text-[11px]">Return</TableHead>
                        <TableHead className="text-right text-[11px]">Max DD</TableHead>
                        <TableHead className="text-right text-[11px]">Trades</TableHead>
                        <TableHead className="text-[11px]">Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {room.participants.map((p) => (
                        <TableRow key={p.traderId}>
                          <TableCell>
                            <Badge variant="outline" className="text-[10px]">
                              {p.team}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <div className="text-xs font-medium text-foreground">{p.displayName}</div>
                            <div className="font-mono text-[10px] text-muted-foreground">{p.handle}</div>
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs tabular-nums">{p.eloRating}</TableCell>
                          <TableCell className="text-right font-mono text-xs tabular-nums">{formatUsd(p.equity)}</TableCell>
                          <TableCell
                            className={cn(
                              "text-right font-mono text-xs font-semibold tabular-nums",
                              p.returnPct >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive",
                            )}
                          >
                            {p.returnPct >= 0 ? "+" : ""}
                            {p.returnPct.toFixed(2)}%
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs tabular-nums">{p.maxDrawdownPct.toFixed(1)}%</TableCell>
                          <TableCell className="text-right font-mono text-xs tabular-nums">{p.tradesCount}</TableCell>
                          <TableCell>
                            <StatusBadge
                              tone={p.status === "ACTIVE" ? "success" : p.status === "BREACHED" ? "danger" : "muted"}
                            >
                              {p.status}
                            </StatusBadge>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </DrawerSection>
            </>
          )}

          {/* CROSS-CHALLENGE PVP DUEL MATCH VIEW */}
          {match && (
            <>
              {match.status === "flagged" && match.flagReason && (
                <div className="flex items-start gap-2.5 rounded-lg border border-destructive/40 bg-destructive/5 px-3.5 py-3 text-xs">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                  <div>
                    <div className="font-semibold text-destructive">Escrow Frozen — Flagged for Review</div>
                    <p className="mt-0.5 text-muted-foreground">{match.flagReason}</p>
                  </div>
                </div>
              )}

              <DrawerSection title="Head-to-Head Normalized Telemetry">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {[
                    { side: match.challenger, role: "Challenger" },
                    { side: match.opponent ?? null, role: "Opponent" },
                  ].map(({ side, role }) => {
                    if (!side) {
                      return (
                        <div
                          key={role}
                          className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border p-6 text-center"
                        >
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            {role}
                          </div>
                          <div className="mt-1 text-xs text-muted-foreground">
                            Open lobby — awaiting opponent acceptance.
                          </div>
                        </div>
                      );
                    }
                    const isWinner = match.winnerTraderId === side.traderId;
                    return (
                      <div
                        key={role}
                        className={cn(
                          "space-y-2.5 rounded-lg border p-3.5",
                          isWinner ? "border-emerald-500/50 bg-emerald-500/5" : "border-border bg-muted/15",
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                              {role}
                            </div>
                            <div className="text-sm font-semibold text-foreground">{side.traderName}</div>
                            <div className="font-mono text-[11px] text-muted-foreground">
                              {side.handle} · ELO {side.eloRating}
                            </div>
                          </div>
                          {isWinner && (
                            <StatusBadge tone="success">Winner</StatusBadge>
                          )}
                        </div>
                        <div className="rounded border border-border/60 bg-background/60 px-2.5 py-1.5 text-[11px]">
                          <div className="font-medium text-foreground">{side.challengeTierLabel}</div>
                          <div className="text-muted-foreground">
                            {formatUsd(side.accountSizeUsd)} · {side.accountPhase.replace("_", " ")} · {side.accountId}
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <div>
                            <span className="text-[10px] text-muted-foreground">Normalized Score</span>
                            <div className="font-mono text-sm font-bold text-primary tabular-nums">
                              {side.normalizedScore.toFixed(1)}
                            </div>
                          </div>
                          <div>
                            <span className="text-[10px] text-muted-foreground">Net Return</span>
                            <div
                              className={cn(
                                "font-mono text-sm font-semibold tabular-nums",
                                side.returnPct >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive",
                              )}
                            >
                              {side.returnPct >= 0 ? "+" : ""}
                              {side.returnPct.toFixed(2)}%
                            </div>
                          </div>
                          <div>
                            <span className="text-[10px] text-muted-foreground">Max Drawdown</span>
                            <div className="font-mono font-medium tabular-nums">{side.maxDrawdownUsedPct.toFixed(1)}%</div>
                          </div>
                          <div>
                            <span className="text-[10px] text-muted-foreground">Win Rate / Trades</span>
                            <div className="font-mono font-medium tabular-nums">
                              {side.winRatePct}% ({side.tradesCount})
                            </div>
                          </div>
                          <div className="col-span-2">
                            <span className="text-[10px] text-muted-foreground">Avg Hold Time</span>
                            <div className="font-mono font-medium tabular-nums">{side.avgHoldSeconds}s</div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </DrawerSection>

              <DrawerSection title="Escrow & Settlement">
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                  <MetricTile label="Entry Fee" value={formatUsd(match.entryFeeUsd)} />
                  <MetricTile label="Firm Bonus" value={formatUsd(match.firmBonusUsd)} />
                  <MetricTile label="Rake" value={`${match.rakePct}%`} />
                  <MetricTile label="Prize Pool" value={formatUsd(match.prizePoolUsd)} />
                  <MetricTile label="Winner Payout" value={formatUsd(match.winnerPayoutUsd)} />
                </div>
                {match.resolutionNote && (
                  <div className="rounded-lg border border-border bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
                    <span className="font-semibold text-foreground">Resolution Note: </span>
                    {match.resolutionNote}
                  </div>
                )}
                {matchEscrowRows.length > 0 && (
                  <div className="overflow-x-auto rounded-lg border border-border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-[11px]">Entry</TableHead>
                          <TableHead className="text-[11px]">Type</TableHead>
                          <TableHead className="text-[11px]">Party</TableHead>
                          <TableHead className="text-right text-[11px]">Amount</TableHead>
                          <TableHead className="text-[11px]">Status</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {matchEscrowRows.map((e) => (
                          <TableRow key={e.id}>
                            <TableCell className="font-mono text-[11px]">{e.id}</TableCell>
                            <TableCell className="text-xs">{ESCROW_TYPE_LABELS[e.type]}</TableCell>
                            <TableCell className="text-xs text-muted-foreground">{e.traderName}</TableCell>
                            <TableCell className="text-right font-mono text-xs tabular-nums">
                              {formatUsd(e.amountUsd)}
                            </TableCell>
                            <TableCell>
                              <StatusBadge
                                tone={
                                  e.status === "settled"
                                    ? "success"
                                    : e.status === "held"
                                      ? "warning"
                                      : "muted"
                                }
                              >
                                {e.status}
                              </StatusBadge>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </DrawerSection>

              {(match.status === "live" || match.status === "flagged") && (
                <DrawerSection title="Risk & Dispute Adjudication">
                  <div className="space-y-3 rounded-lg border border-border bg-muted/15 p-3.5">
                    <div className="space-y-1.5">
                      <Label htmlFor="match-adjudication-note" className="text-xs">
                        Adjudication Note / Reason
                      </Label>
                      <Textarea
                        id="match-adjudication-note"
                        value={adjudicationNote}
                        onChange={(e) => setAdjudicationNote(e.target.value)}
                        placeholder={
                          match.status === "flagged"
                            ? "Document Risk Desk ruling for audit trail..."
                            : "Optional note for forced settlement or risk escalation reason..."
                        }
                        rows={2}
                        disabled={isReadOnly}
                      />
                    </div>
                    {match.status === "live" && match.opponent && (
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          size="sm"
                          disabled={isReadOnly}
                          onClick={() => onSettleMatch(match.id, adjudicationNote.trim())}
                        >
                          <Scale className="mr-1.5 h-3.5 w-3.5" /> Force Settle Match
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          disabled={isReadOnly}
                          onClick={() =>
                            onFlagMatch(
                              match.id,
                              adjudicationNote.trim() || "Escalated from Platform Super Admin oversight.",
                            )
                          }
                        >
                          <ShieldAlert className="mr-1.5 h-3.5 w-3.5" /> Flag for Risk Review
                        </Button>
                      </div>
                    )}
                    {match.status === "flagged" && (
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={isReadOnly}
                          onClick={() =>
                            onResolveDispute(
                              match.id,
                              "clear_resume",
                              adjudicationNote.trim() || "Cleared after Platform Integrity Desk review.",
                            )
                          }
                        >
                          <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" /> Clear &amp; Resume
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          disabled={isReadOnly}
                          onClick={() =>
                            onResolveDispute(
                              match.id,
                              "void_refund",
                              adjudicationNote.trim() || "Match voided and escrow refunded.",
                            )
                          }
                        >
                          <XCircle className="mr-1.5 h-3.5 w-3.5" /> Void &amp; Refund Escrow
                        </Button>
                        <Button
                          size="sm"
                          disabled={isReadOnly}
                          onClick={() =>
                            onResolveDispute(
                              match.id,
                              "award_challenger",
                              adjudicationNote.trim() || "Forfeit ruling awarded to challenger.",
                            )
                          }
                        >
                          Award Challenger
                        </Button>
                        {match.opponent && (
                          <Button
                            size="sm"
                            disabled={isReadOnly}
                            onClick={() =>
                              onResolveDispute(
                                match.id,
                                "award_opponent",
                                adjudicationNote.trim() || "Forfeit ruling awarded to opponent.",
                              )
                            }
                          >
                            Award Opponent
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                </DrawerSection>
              )}
            </>
          )}

          {/* INTEGRITY FLAG VIEW */}
          {flag && (
            <DrawerSection title="Integrity Evidence">
              <div className="grid grid-cols-2 gap-2.5">
                <MetricTile label="Prop Firm" value={tenantNameById[flag.tenantId] ?? flag.tenantId} mono={false} />
                <MetricTile label="Account Code" value={flag.accountCode} />
                <MetricTile label="Trader Handle" value={flag.traderHandle} />
                <MetricTile label="Detected" value={formatTimestamp(flag.detectedAtIso)} mono={false} />
              </div>
              <div className="rounded-lg border border-border bg-muted/15 p-3.5 text-xs">
                <div className="font-semibold text-foreground">Competition</div>
                <p className="mt-0.5 text-muted-foreground">{flag.battleTitle}</p>
                <div className="mt-3 font-semibold text-foreground">Automated Evidence Summary</div>
                <p className="mt-1 leading-relaxed text-foreground/90">{flag.evidenceSummary}</p>
              </div>
            </DrawerSection>
          )}
        </SheetBody>

        <SheetFooter className="border-t border-border px-6 py-3">
          {flag && flag.status === "open" ? (
            <div className="flex w-full items-center justify-between gap-2">
              <Button variant="outline" size="sm" onClick={onClose}>
                Close
              </Button>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={isReadOnly}
                  onClick={() => onResolveFlag(flag.id, "cleared")}
                >
                  <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" /> Clear Flag
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={isReadOnly}
                  onClick={() => onResolveFlag(flag.id, "disqualified")}
                >
                  <XCircle className="mr-1.5 h-3.5 w-3.5" /> Disqualify Account
                </Button>
              </div>
            </div>
          ) : (
            <Button variant="outline" size="sm" onClick={onClose}>
              Close
            </Button>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

export function LaunchFleetTournamentDrawer({
  open,
  onOpenChange,
  provisionedFirms,
  defaultTenantId,
  actor,
  isReadOnly,
  onLaunch,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  provisionedFirms: ProvisionedFirmOption[];
  defaultTenantId: string;
  actor: string;
  isReadOnly: boolean;
  onLaunch: (created: ScheduledTournament) => void;
}) {
  const [tenantId, setTenantId] = useState(defaultTenantId);
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState(
    "Synchronized fleet competition with standardized battle demo accounts.",
  );
  const [tier, setTier] = useState<TournamentTierId>("sprint");
  const [status, setStatus] = useState<"live" | "coming_soon">("coming_soon");
  const [marketScope, setMarketScope] = useState<string>("ALL");
  const [prizeSplitPreset, setPrizeSplitPreset] = useState<
    "winner_all" | "top3_60_30_10" | "top10_tiered"
  >("top10_tiered");
  const [entryFeeUsd, setEntryFeeUsd] = useState("25");
  const [prizePoolUsd, setPrizePoolUsd] = useState("2500");
  const [startingBalanceUsd, setStartingBalanceUsd] = useState("10000");
  const [maxCapacity, setMaxCapacity] = useState("100");
  const [maxDailyDrawdownPct, setMaxDailyDrawdownPct] = useState("4");
  const [maxOverallDrawdownPct, setMaxOverallDrawdownPct] = useState("8");
  const [leverage, setLeverage] = useState("100");
  const [minTradesRequired, setMinTradesRequired] = useState("3");
  const [durationLabel, setDurationLabel] = useState("2 Hours");

  useEffect(() => {
    if (!open) return;
    const validDefault = provisionedFirms.some((f) => f.tenantId === defaultTenantId)
      ? defaultTenantId
      : provisionedFirms[0]?.tenantId ?? "";
    setTenantId(validDefault);
  }, [open, defaultTenantId, provisionedFirms]);

  const selectedFirm = useMemo(
    () => provisionedFirms.find((f) => f.tenantId === tenantId) ?? provisionedFirms[0] ?? null,
    [provisionedFirms, tenantId],
  );

  const errors = useMemo(() => {
    const map: Record<string, string> = {};
    if (!selectedFirm) map.tenantId = "Select a provisioned prop firm.";
    if (!title.trim()) map.title = "Tournament title is required.";
    const entry = Number(entryFeeUsd);
    const maxEntry = selectedFirm?.maxEntryFeeCapUsd ?? 500;
    if (!Number.isFinite(entry) || entry < 0) {
      map.entryFeeUsd = "Must be $0 or higher.";
    } else if (entry > maxEntry) {
      map.entryFeeUsd = `Exceeds ${selectedFirm?.tenantName ?? "firm"} cap ($${maxEntry}).`;
    }
    const pool = Number(prizePoolUsd);
    if (!Number.isFinite(pool) || pool < 0) map.prizePoolUsd = "Must be $0 or higher.";
    const cap = Number(maxCapacity);
    const maxCap = selectedFirm?.maxCustomCapacityCap ?? 500;
    if (!Number.isFinite(cap) || cap < 2) {
      map.maxCapacity = "Minimum 2 seats.";
    } else if (cap > maxCap) {
      map.maxCapacity = `Exceeds ${selectedFirm?.tenantName ?? "firm"} cap (${maxCap} seats).`;
    }
    const dailyDd = Number(maxDailyDrawdownPct);
    const overallDd = Number(maxOverallDrawdownPct);
    if (!Number.isFinite(overallDd) || overallDd < 1 || overallDd > 50) {
      map.maxOverallDrawdownPct = "Must be between 1% and 50%.";
    }
    if (!Number.isFinite(dailyDd) || dailyDd < 1 || dailyDd > overallDd) {
      map.maxDailyDrawdownPct = "Must be 1% up to overall DD.";
    }
    const bal = Number(startingBalanceUsd);
    if (!Number.isFinite(bal) || bal < 1000) map.startingBalanceUsd = "Min $1,000.";
    const lev = Number(leverage);
    if (!Number.isFinite(lev) || lev < 10 || lev > 200) map.leverage = "10–200.";
    const minT = Number(minTradesRequired);
    if (!Number.isFinite(minT) || minT < 1) map.minTradesRequired = "Min 1 trade.";
    return map;
  }, [
    selectedFirm,
    title,
    entryFeeUsd,
    prizePoolUsd,
    maxCapacity,
    maxDailyDrawdownPct,
    maxOverallDrawdownPct,
    startingBalanceUsd,
    leverage,
    minTradesRequired,
  ]);

  const hasErrors = Object.keys(errors).length > 0;

  const handleSubmit = () => {
    if (isReadOnly || hasErrors || !selectedFirm) return;
    const created = launchScheduledTournament({
      tenantId: selectedFirm.tenantId,
      title: title.trim(),
      subtitle: subtitle.trim() || "Platform-scheduled competitive tournament.",
      tier,
      status,
      entryFeeUsd: Number(entryFeeUsd),
      prizePoolUsd: Number(prizePoolUsd),
      startingBalanceUsd: Number(startingBalanceUsd),
      maxDrawdownPct: Number(maxOverallDrawdownPct),
      maxDailyDrawdownPct: Number(maxDailyDrawdownPct),
      maxOverallDrawdownPct: Number(maxOverallDrawdownPct),
      leverage: Number(leverage),
      minTradesRequired: Number(minTradesRequired),
      allowedSymbols: marketScope === "ALL" ? "ALL" : [marketScope],
      durationLabel: durationLabel.trim() || "2 Hours",
      maxCapacity: Math.round(Number(maxCapacity)),
      prizeSplitPreset,
    });
    recordAudit({
      actor,
      action: "battles.tournament_launched",
      target: created.id,
      tenantId: selectedFirm.tenantId,
      severity: "info",
      detail: `Launched tournament "${created.title}" for ${selectedFirm.tenantName} (entry $${created.entryFeeUsd}, pool $${created.prizePoolUsd}, cap ${created.maxCapacity}).`,
    });
    toast({
      title: "Fleet tournament launched",
      description: `${created.title} published for ${selectedFirm.tenantName}.`,
    });
    setTitle("");
    onLaunch(created);
    onOpenChange(false);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent size="md" className="flex flex-col p-0">
        <SheetHeader className="border-b border-border px-6 py-4">
          <SheetTitle className="flex items-center gap-2 text-base">
            <Trophy className="h-4 w-4 text-primary" /> Launch Fleet Tournament
          </SheetTitle>
          <SheetDescription className="text-xs">
            Create a scheduled tournament directly inside a provisioned prop firm&apos;s Battles Lobby. Per-firm entry fee and seat caps are enforced automatically.
          </SheetDescription>
        </SheetHeader>

        <SheetBody className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {isReadOnly && <DrawerReadOnlyNotice />}

          <DrawerSection title="Target Firm & Format">
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="launch-firm" className="text-xs">
                  Target Prop Firm
                </Label>
                <Select value={tenantId} onValueChange={setTenantId} disabled={isReadOnly}>
                  <SelectTrigger id="launch-firm">
                    <SelectValue placeholder="Select firm" />
                  </SelectTrigger>
                  <SelectContent>
                    {provisionedFirms.map((f) => (
                      <SelectItem key={f.tenantId} value={f.tenantId}>
                        {f.tenantName} (cap ${f.maxEntryFeeCapUsd} · {f.maxCustomCapacityCap} seats)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {errors.tenantId && <p className="text-[11px] text-destructive">{errors.tenantId}</p>}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="launch-title" className="text-xs">
                  Tournament Title
                </Label>
                <Input
                  id="launch-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Global Gold (XAUUSD) Open Cup"
                  disabled={isReadOnly}
                />
                {errors.title && <p className="text-[11px] text-destructive">{errors.title}</p>}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="launch-subtitle" className="text-xs">
                  Subtitle / Summary
                </Label>
                <Textarea
                  id="launch-subtitle"
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  rows={2}
                  disabled={isReadOnly}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="launch-tier" className="text-xs">
                    Tier
                  </Label>
                  <Select
                    value={tier}
                    onValueChange={(v) => setTier(v as TournamentTierId)}
                    disabled={isReadOnly}
                  >
                    <SelectTrigger id="launch-tier">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {TOURNAMENT_TIER_CATALOG.map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="launch-status" className="text-xs">
                    Initial Status
                  </Label>
                  <Select
                    value={status}
                    onValueChange={(v) => setStatus(v as "live" | "coming_soon")}
                    disabled={isReadOnly}
                  >
                    <SelectTrigger id="launch-status">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="coming_soon">Coming Soon</SelectItem>
                      <SelectItem value="live">Live Now</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="launch-market" className="text-xs">
                    Market Scope
                  </Label>
                  <Select value={marketScope} onValueChange={setMarketScope} disabled={isReadOnly}>
                    <SelectTrigger id="launch-market">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All Multi-Asset Symbols</SelectItem>
                      {BATTLE_MARKET_QUOTES.map((q) => (
                        <SelectItem key={q.symbol} value={q.symbol}>
                          {q.symbol} — {q.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="launch-split" className="text-xs">
                    Prize Split Preset
                  </Label>
                  <Select
                    value={prizeSplitPreset}
                    onValueChange={(v) =>
                      setPrizeSplitPreset(v as "winner_all" | "top3_60_30_10" | "top10_tiered")
                    }
                    disabled={isReadOnly}
                  >
                    <SelectTrigger id="launch-split">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="top10_tiered">Top 10 Tiered</SelectItem>
                      <SelectItem value="top3_60_30_10">Top 3 (60 / 30 / 10)</SelectItem>
                      <SelectItem value="winner_all">Winner Takes All</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
          </DrawerSection>

          <DrawerSection title="Economics & Risk Parameters">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="launch-entry" className="text-xs">
                  Entry Fee (USD)
                </Label>
                <Input
                  id="launch-entry"
                  type="number"
                  min={0}
                  value={entryFeeUsd}
                  onChange={(e) => setEntryFeeUsd(e.target.value)}
                  disabled={isReadOnly}
                />
                {errors.entryFeeUsd && <p className="text-[11px] text-destructive">{errors.entryFeeUsd}</p>}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="launch-pool" className="text-xs">
                  Prize Pool (USD)
                </Label>
                <Input
                  id="launch-pool"
                  type="number"
                  min={0}
                  value={prizePoolUsd}
                  onChange={(e) => setPrizePoolUsd(e.target.value)}
                  disabled={isReadOnly}
                />
                {errors.prizePoolUsd && <p className="text-[11px] text-destructive">{errors.prizePoolUsd}</p>}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="launch-balance" className="text-xs">
                  Starting Balance (USD)
                </Label>
                <Input
                  id="launch-balance"
                  type="number"
                  min={1000}
                  step={1000}
                  value={startingBalanceUsd}
                  onChange={(e) => setStartingBalanceUsd(e.target.value)}
                  disabled={isReadOnly}
                />
                {errors.startingBalanceUsd && (
                  <p className="text-[11px] text-destructive">{errors.startingBalanceUsd}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="launch-capacity" className="text-xs">
                  Max Capacity (Seats)
                </Label>
                <Input
                  id="launch-capacity"
                  type="number"
                  min={2}
                  value={maxCapacity}
                  onChange={(e) => setMaxCapacity(e.target.value)}
                  disabled={isReadOnly}
                />
                {errors.maxCapacity && <p className="text-[11px] text-destructive">{errors.maxCapacity}</p>}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="launch-daily-dd" className="text-xs">
                  Daily Drawdown (%)
                </Label>
                <Input
                  id="launch-daily-dd"
                  type="number"
                  min={1}
                  max={50}
                  step={0.5}
                  value={maxDailyDrawdownPct}
                  onChange={(e) => setMaxDailyDrawdownPct(e.target.value)}
                  disabled={isReadOnly}
                />
                {errors.maxDailyDrawdownPct && (
                  <p className="text-[11px] text-destructive">{errors.maxDailyDrawdownPct}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="launch-overall-dd" className="text-xs">
                  Overall Drawdown (%)
                </Label>
                <Input
                  id="launch-overall-dd"
                  type="number"
                  min={1}
                  max={50}
                  step={0.5}
                  value={maxOverallDrawdownPct}
                  onChange={(e) => setMaxOverallDrawdownPct(e.target.value)}
                  disabled={isReadOnly}
                />
                {errors.maxOverallDrawdownPct && (
                  <p className="text-[11px] text-destructive">{errors.maxOverallDrawdownPct}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="launch-leverage" className="text-xs">
                  Leverage (1:X)
                </Label>
                <Input
                  id="launch-leverage"
                  type="number"
                  min={10}
                  max={200}
                  value={leverage}
                  onChange={(e) => setLeverage(e.target.value)}
                  disabled={isReadOnly}
                />
                {errors.leverage && <p className="text-[11px] text-destructive">{errors.leverage}</p>}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="launch-min-trades" className="text-xs">
                  Min Trades Required
                </Label>
                <Input
                  id="launch-min-trades"
                  type="number"
                  min={1}
                  value={minTradesRequired}
                  onChange={(e) => setMinTradesRequired(e.target.value)}
                  disabled={isReadOnly}
                />
                {errors.minTradesRequired && (
                  <p className="text-[11px] text-destructive">{errors.minTradesRequired}</p>
                )}
              </div>

              <div className="col-span-2 space-y-1.5">
                <Label htmlFor="launch-duration" className="text-xs">
                  Duration Label
                </Label>
                <Input
                  id="launch-duration"
                  value={durationLabel}
                  onChange={(e) => setDurationLabel(e.target.value)}
                  placeholder="e.g. 2 Hours, 7 Days"
                  disabled={isReadOnly}
                />
              </div>
            </div>
          </DrawerSection>
        </SheetBody>

        <SheetFooter className="border-t border-border px-6 py-3">
          <div className="flex w-full items-center justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button size="sm" disabled={isReadOnly || hasErrors} onClick={handleSubmit}>
              <Trophy className="mr-1.5 h-3.5 w-3.5" /> Launch Tournament
            </Button>
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
