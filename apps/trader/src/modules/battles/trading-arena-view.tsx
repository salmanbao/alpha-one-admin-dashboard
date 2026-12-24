"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Award,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Lock,
  Play,
  Shield,
  Swords,
  Users,
  Zap,
} from "lucide-react";
import {
  ARENA_DURATION_CATALOG,
  ARENA_MODE_CATALOG,
  createOrMatchArenaRoom,
  fillArenaSquadRoster,
  joinArenaRoomById,
  type ArenaDurationId,
  type ArenaModeId,
  type ArenaRoom,
  type EffectiveBattlesPolicy,
  type TraderBattleProfile,
} from "@pfaas/platform-core";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { formatUsd } from "@/components/trader/shared";

const STAKE_PRESETS = [0, 10, 25, 50, 100];

export function TradingArenaView({
  tenantId,
  arenaRooms,
  traderProfile,
  policy,
  onOpenTerminal,
}: {
  tenantId: string;
  arenaRooms: ArenaRoom[];
  traderProfile: TraderBattleProfile;
  policy: EffectiveBattlesPolicy;
  onOpenTerminal: (accountCode: string) => void;
}) {
  const { toast } = useToast();
  const availableModes = useMemo(
    () => ARENA_MODE_CATALOG.filter((m) => policy.enabledArenaModes[m.id]),
    [policy.enabledArenaModes],
  );

  const [selectedMode, setSelectedMode] = useState<ArenaModeId>(
    () => availableModes[0]?.id ?? "1v1",
  );
  const [selectedDuration, setSelectedDuration] = useState<ArenaDurationId>(
    () => policy.enabledArenaDurations[0] ?? "30m",
  );
  const [selectedStake, setSelectedStake] = useState<number>(25);
  const [marketScope, setMarketScope] = useState<string>("ALL");
  const [partyCodeInput, setPartyCodeInput] = useState("");
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [readyCheck, setReadyCheck] = useState<{
    room: ArenaRoom;
    accountCode: string;
    countdown: number;
  } | null>(null);
  const [squadLobby, setSquadLobby] = useState<{
    roomId: string;
    accountCode: string;
  } | null>(null);

  const readyCheckActive = readyCheck !== null;
  const readyCheckCode = readyCheck?.accountCode ?? "";
  const readyCheckCountdown = readyCheck?.countdown ?? 0;

  useEffect(() => {
    if (!readyCheckActive) return;
    const timer = setTimeout(() => {
      if (readyCheckCountdown <= 1) {
        setReadyCheck(null);
        if (policy.subModules.battle_web_terminal && readyCheckCode) {
          onOpenTerminal(readyCheckCode);
        }
        return;
      }
      setReadyCheck((prev) =>
        prev ? { ...prev, countdown: Math.max(0, prev.countdown - 1) } : null,
      );
    }, 1000);
    return () => clearTimeout(timer);
  }, [
    readyCheckActive,
    readyCheckCode,
    readyCheckCountdown,
    onOpenTerminal,
    policy.subModules.battle_web_terminal,
  ]);

  const activeMode =
    availableModes.find((m) => m.id === selectedMode) ?? availableModes[0] ?? ARENA_MODE_CATALOG[0];

  const winRate =
    traderProfile.wins + traderProfile.losses > 0
      ? Math.round((traderProfile.wins / (traderProfile.wins + traderProfile.losses)) * 1000) / 10
      : 0;

  const estimatedPot = Math.round(
    selectedStake * activeMode.seats * (1 - policy.rakePct / 100),
  );

  const handleLaunchMatch = (instantMatch: boolean) => {
    const res = createOrMatchArenaRoom({
      tenantId,
      mode: activeMode.id,
      duration: selectedDuration,
      entryFeeUsd: Math.min(policy.maxEntryFeeUsd, selectedStake),
      allowedSymbols: marketScope === "ALL" ? "ALL" : [marketScope],
      instantMatch,
    });
    if (!res.ok) {
      toast({ title: "Matchmaking blocked", description: res.error, variant: "destructive" });
      return;
    }
    if (res.room && res.account) {
      if (instantMatch) {
        setReadyCheck({
          room: res.room,
          accountCode: res.account.accountCode,
          countdown: 10,
        });
      } else {
        setSquadLobby({
          roomId: res.room.id,
          accountCode: res.account.accountCode,
        });
        toast({
          title: `Lobby Ready · Party Code ${res.room.partyCode}`,
          description: `Share party code ${res.room.partyCode} with teammates or rivals and lock the roster.`,
        });
      }
    }
  };

  const activeSquadRoom = squadLobby
    ? arenaRooms.find((r) => r.id === squadLobby.roomId) ?? null
    : null;

  const handleFillSquadRoster = () => {
    if (!squadLobby) return;
    const res = fillArenaSquadRoster(squadLobby.roomId);
    if (res.ok && res.room) {
      toast({
        title: "Squad Roster Full",
        description: `All ${res.room.participants.length} seats filled within ±${policy.eloMatchmakingBand} ELO. Lock roster to start the 10s countdown.`,
      });
    }
  };

  const handleLockRosterAndStart = () => {
    if (!squadLobby || !activeSquadRoom) return;
    const modeMeta = ARENA_MODE_CATALOG.find((m) => m.id === activeSquadRoom.mode);
    const seatsTotal = modeMeta?.seats ?? 2;
    let finalRoom = activeSquadRoom;
    if (activeSquadRoom.participants.length < seatsTotal) {
      const filled = fillArenaSquadRoster(activeSquadRoom.id);
      if (filled.ok && filled.room) {
        finalRoom = filled.room;
      }
    }
    const accountCode = squadLobby.accountCode;
    setSquadLobby(null);
    setReadyCheck({
      room: finalRoom,
      accountCode,
      countdown: 10,
    });
  };

  const handleJoinRoom = (roomId: string) => {
    const targetRoom = arenaRooms.find((r) => r.id === roomId);
    const res = joinArenaRoomById(roomId);
    if (!res.ok) {
      toast({ title: "Unable to join room", description: res.error, variant: "destructive" });
      return;
    }
    if (res.account) {
      if (!targetRoom || targetRoom.status === "live") {
        if (policy.subModules.battle_web_terminal) {
          onOpenTerminal(res.account.accountCode);
        }
      } else {
        setReadyCheck({
          room: targetRoom,
          accountCode: res.account.accountCode,
          countdown: 10,
        });
      }
    }
  };

  const handleJoinByPartyCode = () => {
    const code = partyCodeInput.trim().toUpperCase();
    if (!code) return;
    const match = arenaRooms.find((r) => r.partyCode.toUpperCase() === code);
    if (!match) {
      toast({
        title: "Party code not found",
        description: `No open arena room found for code "${code}".`,
        variant: "destructive",
      });
      return;
    }
    handleJoinRoom(match.id);
    setPartyCodeInput("");
  };

  const copyPartyCode = (code: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(code).catch(() => undefined);
    }
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 1600);
  };

  if (!policy.subModules.pvp_arena_duels && !policy.subModules.squad_battles) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center gap-3 py-14 text-center">
          <Lock className="h-8 w-8 text-muted-foreground" />
          <h3 className="text-base font-semibold text-foreground">Trading Arena Disabled</h3>
          <p className="max-w-md text-sm text-muted-foreground">
            Neither PvP Arena Duels nor Squad Battles is currently enabled by your prop firm.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Trader Duel Rating Banner */}
      <Card>
        <CardContent className="flex flex-col gap-4 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Award className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-foreground">
                  {traderProfile.displayName} ({traderProfile.handle})
                </span>
                <span className="text-xs font-medium text-primary">· Gold II Division</span>
              </div>
              <p className="text-xs text-muted-foreground">
                ELO matchmaking pairs opponents within ±{policy.eloMatchmakingBand} rating points for fair head-to-head and squad duels.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-5 border-t border-border pt-3 sm:border-t-0 sm:pt-0">
            <div>
              <p className="text-[11px] text-muted-foreground">Duel ELO</p>
              <p className="text-lg font-bold text-foreground font-mono tabular-nums">
                {traderProfile.eloRating}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-muted-foreground">Record</p>
              <p className="text-lg font-bold text-foreground font-mono tabular-nums">
                {traderProfile.wins}W-{traderProfile.losses}L
              </p>
            </div>
            <div>
              <p className="text-[11px] text-muted-foreground">Win Rate</p>
              <p className="text-lg font-bold text-emerald-600 dark:text-emerald-400 font-mono tabular-nums">
                {winRate}%
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Instant Matchmaking & Squad Builder */}
        <Card className="lg:col-span-5">
          <CardHeader className="border-b border-border pb-3">
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-primary" />
              <h2 className="text-sm font-semibold text-foreground">
                On-Demand Matchmaking & Squad Queue
              </h2>
            </div>
            <p className="text-xs text-muted-foreground">
              Choose format, duration, and stake. Every seat begins with $10,000 demo equity.
            </p>
          </CardHeader>

          <CardContent className="space-y-4 pt-4">
            {/* Mode Selector */}
            <div className="space-y-2">
              <Label className="text-xs">Battle Format</Label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {availableModes.map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setSelectedMode(mode.id)}
                    className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                      activeMode.id === mode.id
                        ? "border-primary bg-primary/10 text-foreground"
                        : "border-border text-muted-foreground hover:border-foreground/30 hover:text-foreground"
                    }`}
                  >
                    <p className="text-xs font-semibold">{mode.shortLabel}</p>
                    <p className="text-[11px] opacity-80">{mode.seats} seats</p>
                  </button>
                ))}
              </div>
              {!policy.subModules.squad_battles && (
                <p className="text-[11px] text-muted-foreground">
                  2v2 and 4v4 Squad modes are currently disabled by your prop firm.
                </p>
              )}
            </div>

            {/* Duration */}
            <div className="space-y-2">
              <Label className="text-xs">Synchronized Duration</Label>
              <div className="grid grid-cols-4 gap-2">
                {ARENA_DURATION_CATALOG.filter((d) =>
                  policy.enabledArenaDurations.includes(d.id),
                ).map((dur) => (
                  <button
                    key={dur.id}
                    type="button"
                    onClick={() => setSelectedDuration(dur.id)}
                    className={`rounded-md border py-1.5 text-xs font-medium font-mono transition-colors ${
                      selectedDuration === dur.id
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {dur.id}
                  </button>
                ))}
              </div>
            </div>

            {/* Stake Selector */}
            <div className="space-y-2">
              <Label className="text-xs">
                Entry Stake (Max {formatUsd(policy.maxEntryFeeUsd)} · {policy.rakePct}% rake)
              </Label>
              <div className="flex flex-wrap gap-1.5">
                {STAKE_PRESETS.filter((s) => s <= policy.maxEntryFeeUsd).map((stake) => (
                  <button
                    key={stake}
                    type="button"
                    onClick={() => setSelectedStake(stake)}
                    className={`rounded-md border px-3 py-1.5 text-xs font-medium font-mono tabular-nums transition-colors ${
                      selectedStake === stake
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {stake === 0 ? "Free" : `$${stake}`}
                  </button>
                ))}
              </div>
            </div>

            {/* Market Scope */}
            <div className="space-y-2">
              <Label className="text-xs">Market Scope</Label>
              <div className="flex flex-wrap gap-1.5">
                {["ALL", "XAUUSD", "US100", "BTCUSD"].map((sym) => (
                  <button
                    key={sym}
                    type="button"
                    onClick={() => setMarketScope(sym)}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                      marketScope === sym
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {sym === "ALL" ? "All Markets" : `${sym} Only`}
                  </button>
                ))}
              </div>
            </div>

            {/* Payout Summary */}
            <div className="rounded-lg border border-border/80 bg-muted/30 p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Est. Match Pot</span>
                <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {selectedStake === 0 ? "Ranked ELO Only" : formatUsd(estimatedPot)}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">{activeMode.payoutStructure}</p>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Button onClick={() => handleLaunchMatch(true)}>
                <Swords className="mr-1.5 h-4 w-4" />
                Find Match Now
              </Button>
              <Button variant="outline" onClick={() => handleLaunchMatch(false)}>
                <Users className="mr-1.5 h-4 w-4" />
                {activeMode.isSquad ? "Create Squad Lobby" : "Open Invite Room"}
              </Button>
            </div>

            {/* Join via 6-char Party Code */}
            <div className="border-t border-border pt-3">
              <Label className="text-xs">Join Squad / Private Room by 6-Char Party Code</Label>
              <div className="mt-1.5 flex gap-2">
                <Input
                  value={partyCodeInput}
                  onChange={(e) => setPartyCodeInput(e.target.value.toUpperCase())}
                  placeholder="e.g. SQD88V or GOLD4K"
                  className="font-mono uppercase"
                  maxLength={8}
                />
                <Button variant="secondary" onClick={handleJoinByPartyCode}>
                  Join Code
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Right: Open & Live Arena Rooms Browser */}
        <Card className="lg:col-span-7">
          <CardHeader className="border-b border-border pb-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  Open & Live Arena Rooms ({arenaRooms.length})
                </h2>
                <p className="text-xs text-muted-foreground">
                  Challenge an open room directly or rejoin your active head-to-head and squad matches.
                </p>
              </div>
            </div>
          </CardHeader>
          <CardContent className="divide-y divide-border p-0">
            {arenaRooms.map((room) => {
              const modeMeta = ARENA_MODE_CATALOG.find((m) => m.id === room.mode);
              const seatsTotal = modeMeta?.seats ?? 2;
              const isSquad = Boolean(modeMeta?.isSquad);
              const marketText =
                room.allowedSymbols === "ALL" ? "All Markets" : room.allowedSymbols.join(", ");
              const teamA = room.participants.filter((p) => p.team === "A");
              const teamB = room.participants.filter((p) => p.team === "B");

              return (
                <div key={room.id} className="space-y-3 px-5 py-4">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span className="font-semibold text-primary">{modeMeta?.shortLabel}</span>
                        <span>·</span>
                        <span className="font-mono">{room.duration}</span>
                        <span>·</span>
                        <span>{marketText}</span>
                        <span>·</span>
                        <button
                          type="button"
                          onClick={() => copyPartyCode(room.partyCode)}
                          className="inline-flex items-center gap-1 font-mono text-foreground hover:text-primary"
                        >
                          Code {room.partyCode}
                          {copiedCode === room.partyCode ? (
                            <Check className="h-3 w-3 text-emerald-500" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                        </button>
                      </div>
                      <h3 className="mt-0.5 text-sm font-semibold text-foreground">{room.title}</h3>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="text-right font-mono tabular-nums">
                        <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                          Pot {formatUsd(room.potUsd)}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {room.entryFeeUsd === 0 ? "Free" : `${formatUsd(room.entryFeeUsd)} entry`}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant={room.status === "live" ? "secondary" : "default"}
                        onClick={() => handleJoinRoom(room.id)}
                      >
                        <Play className="mr-1.5 h-3.5 w-3.5" />
                        {room.status === "live" ? "Open Terminal" : "Accept Seat"}
                      </Button>
                    </div>
                  </div>

                  {/* Seats / Squad Roster */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/30 px-3 py-2 text-xs">
                    {isSquad ? (
                      <div className="flex flex-wrap items-center gap-4">
                        <span className="flex items-center gap-1.5">
                          <Shield className="h-3.5 w-3.5 text-primary" />
                          Squad A: {teamA.map((p) => p.handle).join(", ") || "Open"}
                        </span>
                        <span className="text-muted-foreground">vs</span>
                        <span className="flex items-center gap-1.5">
                          <Shield className="h-3.5 w-3.5 text-amber-500" />
                          Squad B: {teamB.map((p) => p.handle).join(", ") || "Open"}
                        </span>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
                        {room.participants.map((p) => (
                          <span key={p.traderId} className="font-medium text-foreground">
                            {p.handle}{" "}
                            <span className="font-mono text-[11px] text-muted-foreground">
                              ({p.eloRating})
                            </span>
                          </span>
                        ))}
                      </div>
                    )}
                    <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                      {room.participants.length}/{seatsTotal} seats ·{" "}
                      {room.status === "live" ? "LIVE" : "OPEN"}
                    </span>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>

      {/* Pre-Match 10-Second Synchronized Ready-Check Modal */}
      <Dialog open={Boolean(readyCheck)} onOpenChange={(o) => !o && setReadyCheck(null)}>
        {readyCheck && (
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Swords className="h-5 w-5 text-primary" />
                Pre-Match Synchronized Ready Check
              </DialogTitle>
              <DialogDescription>
                {readyCheck.room.title} · Account{" "}
                <span className="font-mono font-semibold text-foreground">
                  {readyCheck.accountCode}
                </span>{" "}
                provisioned with $10,000 demo equity.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2">
              <div className="flex items-center justify-between rounded-lg border border-primary/30 bg-primary/5 px-4 py-3">
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Clock className="h-4 w-4 text-primary" />
                  <span>Synchronized Market Clock Starts In</span>
                </div>
                <span className="font-mono text-2xl font-bold tabular-nums text-primary">
                  00:{String(readyCheck.countdown).padStart(2, "0")}
                </span>
              </div>

              <div className="divide-y divide-border rounded-lg border border-border text-xs">
                {readyCheck.room.participants.map((p) => (
                  <div
                    key={p.traderId}
                    className="flex items-center justify-between px-3 py-2"
                  >
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                      <span className="font-semibold text-foreground">{p.handle}</span>
                      {p.team !== "FFA" && (
                        <span className="text-[11px] font-mono text-muted-foreground">
                          Team {p.team}
                        </span>
                      )}
                    </div>
                    <span className="font-mono tabular-nums text-muted-foreground">
                      ELO {p.eloRating} · READY
                    </span>
                  </div>
                ))}
              </div>

              <p className="text-[11px] text-muted-foreground">
                Matched within ±{policy.eloMatchmakingBand} ELO band. All contenders unlock trading
                simultaneously at T=00:00.
              </p>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setReadyCheck(null)}>
                Stay in Arena
              </Button>
              <Button
                onClick={() => {
                  const code = readyCheck.accountCode;
                  setReadyCheck(null);
                  if (policy.subModules.battle_web_terminal) {
                    onOpenTerminal(code);
                  }
                }}
              >
                <Play className="mr-1.5 h-3.5 w-3.5" />
                Launch Terminal Now
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>

      {/* Squad / Private Room Lobby & Roster Lock Modal */}
      <Dialog
        open={Boolean(squadLobby && activeSquadRoom)}
        onOpenChange={(o) => !o && setSquadLobby(null)}
      >
        {squadLobby && activeSquadRoom && (() => {
          const modeMeta = ARENA_MODE_CATALOG.find((m) => m.id === activeSquadRoom.mode);
          const seatsTotal = modeMeta?.seats ?? 2;
          const isSquad = Boolean(modeMeta?.isSquad);
          const isFull = activeSquadRoom.participants.length >= seatsTotal;
          const teamA = activeSquadRoom.participants.filter((p) => p.team === "A");
          const teamB = activeSquadRoom.participants.filter((p) => p.team === "B");

          return (
            <DialogContent className="max-w-lg">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <Users className="h-5 w-5 text-primary" />
                  {isSquad ? "Squad Lobby & Roster Lock" : "Private Arena Invite Room"}
                </DialogTitle>
                <DialogDescription>
                  {activeSquadRoom.title} · Pot {formatUsd(activeSquadRoom.potUsd)} ·{" "}
                  {activeSquadRoom.participants.length}/{seatsTotal} seats filled
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 py-2">
                <div className="flex items-center justify-between rounded-lg border border-primary/30 bg-primary/5 px-4 py-3">
                  <div>
                    <p className="text-[11px] text-muted-foreground">6-Character Party Code</p>
                    <p className="font-mono text-2xl font-bold tracking-widest text-primary">
                      {activeSquadRoom.partyCode}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => copyPartyCode(activeSquadRoom.partyCode)}
                  >
                    {copiedCode === activeSquadRoom.partyCode ? (
                      <>
                        <Check className="mr-1.5 h-3.5 w-3.5 text-emerald-500" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="mr-1.5 h-3.5 w-3.5" />
                        Copy Code
                      </>
                    )}
                  </Button>
                </div>

                {isSquad ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-lg border border-border p-3">
                      <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-foreground">
                        <Shield className="h-3.5 w-3.5 text-primary" />
                        Team A ({teamA.length}/{modeMeta?.teamSize ?? 2})
                      </p>
                      <div className="space-y-1.5 text-xs">
                        {teamA.map((p) => (
                          <div key={p.traderId} className="flex items-center justify-between">
                            <span className="font-medium text-foreground">{p.handle}</span>
                            <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
                              ELO {p.eloRating}
                            </span>
                          </div>
                        ))}
                        {Array.from({
                          length: Math.max(0, (modeMeta?.teamSize ?? 2) - teamA.length),
                        }).map((_, idx) => (
                          <div
                            key={`a-empty-${idx}`}
                            className="rounded border border-dashed border-border px-2 py-1 text-[11px] text-muted-foreground"
                          >
                            Awaiting teammate via party code...
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-lg border border-border p-3">
                      <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-foreground">
                        <Shield className="h-3.5 w-3.5 text-amber-500" />
                        Team B ({teamB.length}/{modeMeta?.teamSize ?? 2})
                      </p>
                      <div className="space-y-1.5 text-xs">
                        {teamB.map((p) => (
                          <div key={p.traderId} className="flex items-center justify-between">
                            <span className="font-medium text-foreground">{p.handle}</span>
                            <span className="font-mono text-[11px] text-muted-foreground">
                              ELO {p.eloRating}
                            </span>
                          </div>
                        ))}
                        {Array.from({
                          length: Math.max(0, (modeMeta?.teamSize ?? 2) - teamB.length),
                        }).map((_, idx) => (
                          <div
                            key={`b-empty-${idx}`}
                            className="rounded border border-dashed border-border px-2 py-1 text-[11px] text-muted-foreground"
                          >
                            Awaiting rival squad...
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="divide-y divide-border rounded-lg border border-border text-xs">
                    {activeSquadRoom.participants.map((p) => (
                      <div key={p.traderId} className="flex items-center justify-between px-3 py-2">
                        <span className="font-semibold text-foreground">{p.handle}</span>
                        <span className="font-mono text-muted-foreground">ELO {p.eloRating}</span>
                      </div>
                    ))}
                  </div>
                )}

                {!isFull && (
                  <Button
                    variant="secondary"
                    size="sm"
                    className="w-full"
                    onClick={handleFillSquadRoster}
                  >
                    <Users className="mr-1.5 h-3.5 w-3.5" />
                    Auto-Fill Remaining Seats (ELO Matchmaking ±{policy.eloMatchmakingBand})
                  </Button>
                )}
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => setSquadLobby(null)}>
                  Keep Open in Lobby
                </Button>
                <Button onClick={handleLockRosterAndStart}>
                  <Play className="mr-1.5 h-3.5 w-3.5" />
                  Lock Roster &amp; Start 10s Countdown
                </Button>
              </DialogFooter>
            </DialogContent>
          );
        })()}
      </Dialog>
    </div>
  );
}
