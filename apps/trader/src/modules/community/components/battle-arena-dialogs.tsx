"use client";

import { useMemo, useState } from "react";
import {
  ARENA_CHALLENGERS_DIRECTORY,
  BATTLE_DURATION_CATALOG,
  acceptBattleChallenge,
  computeBattleEscrowSettlement,
  computeNormalizedBattleScore,
  createBattleChallenge,
  flagBattleForReview,
  settleBattleMatch,
  simulateBattleSessionTick,
  validateBattleJoin,
  type BattleCompatibilityMode,
  type BattleDurationId,
  type BattleMatch,
  type BattleScoringMetric,
  type BattleStakeMode,
  type EffectiveArenaPolicy,
  type TenantBattleArenaConfig,
} from "@pfaas/platform-core";
import {
  AlertTriangle,
  CheckCircle2,
  Flag,
  Lock,
  Play,
  Scale,
  ShieldCheck,
  Swords,
  Trophy,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { formatUsd } from "@/components/trader/shared";
import type { TraderAccount } from "@/lib/trader-store";
import { TRADER_ARENA_TENANT_ID, TRADER_ARENA_TENANT_NAME } from "@/lib/battle-arena-hook";
import { cn } from "@/lib/utils";

function accountPhaseNormalized(
  phase: TraderAccount["phase"],
): "phase_1" | "phase_2" | "funded" {
  if (phase === "funded") return "funded";
  if (phase === "phase_2") return "phase_2";
  return "phase_1";
}

function stakeLabel(mode: BattleStakeMode): string {
  switch (mode) {
    case "cash_escrow":
      return "Cash Escrow Pool";
    case "free_reset_bounty":
      return "Free Reset / Firm Bounty";
    case "bragging_elo":
      return "Ranked ELO (Zero Fee)";
  }
}

/* ------------------------------------------------------------------ */
/* 1. Issue / Create Battle Challenge Dialog                          */
/* ------------------------------------------------------------------ */

function CreateBattleForm({
  onClose,
  accounts,
  activeAccount,
  traderId,
  traderName,
  policy,
  tenantConfig,
  preselectedTargetId,
}: {
  onClose: () => void;
  accounts: TraderAccount[];
  activeAccount: TraderAccount;
  traderId: string;
  traderName: string;
  policy: EffectiveArenaPolicy;
  tenantConfig: TenantBattleArenaConfig;
  preselectedTargetId?: string;
}) {
  const { toast } = useToast();
  const eligibleAccounts = useMemo(
    () => accounts.filter((a) => a.status === "active"),
    [accounts],
  );

  const [selectedAccountId, setSelectedAccountId] = useState(
    eligibleAccounts.find((a) => a.id === activeAccount.id)?.id ??
      eligibleAccounts[0]?.id ??
      activeAccount.id,
  );
  const [mode, setMode] = useState<BattleCompatibilityMode>(
    policy.crossChallengeEnabled ? "cross_challenge" : "same_challenge",
  );
  const [targetTraderId, setTargetTraderId] = useState<string>(
    preselectedTargetId || "open_lobby",
  );
  const [durationId, setDurationId] = useState<BattleDurationId>(
    policy.enabledDurations[0] ?? "3d_sprint",
  );
  const [stakeMode, setStakeMode] = useState<BattleStakeMode>(
    policy.allowedStakeModes[0] ?? "cash_escrow",
  );
  const [entryFeeUsd, setEntryFeeUsd] = useState<number>(
    Math.min(100, policy.effectiveMaxEntryFeeUsd || 100),
  );
  const [scoringMetric, setScoringMetric] = useState<BattleScoringMetric>(
    tenantConfig.defaultScoringMetric,
  );
  const [title, setTitle] = useState("");

  const chosenAccount =
    eligibleAccounts.find((a) => a.id === selectedAccountId) ?? activeAccount;

  const escrowPreview = computeBattleEscrowSettlement({
    entryFeeUsd: stakeMode === "cash_escrow" ? entryFeeUsd : 0,
    rakePct: stakeMode === "cash_escrow" ? policy.effectiveRakePct : 0,
    platformRevSharePct: tenantConfig.platformRevSharePct,
  });

  const handleSubmit = () => {
    const dur =
      BATTLE_DURATION_CATALOG.find((d) => d.id === durationId) ??
      BATTLE_DURATION_CATALOG[1];
    const autoTitle =
      title.trim() ||
      (mode === "same_challenge"
        ? `${chosenAccount.programName} ${dur.label} Mirror`
        : `Open Any-Tier ${dur.label} Clash`);

    const res = createBattleChallenge({
      tenantId: TRADER_ARENA_TENANT_ID,
      tenantName: TRADER_ARENA_TENANT_NAME,
      title: autoTitle,
      compatibilityMode: mode,
      durationId,
      stakeMode,
      scoringMetric,
      entryFeeUsd: stakeMode === "cash_escrow" ? entryFeeUsd : 0,
      directTargetTraderId:
        targetTraderId !== "open_lobby" ? targetTraderId : undefined,
      challenger: {
        traderId,
        traderName,
        handle: "@arivera_fx",
        eloRating: 1742,
        accountId: chosenAccount.id,
        challengeTierLabel: chosenAccount.programName,
        accountSizeUsd: chosenAccount.startingBalance,
        accountPhase: accountPhaseNormalized(chosenAccount.phase),
      },
    });

    if (!res.ok || !res.match) {
      toast({
        title: "Cannot publish battle challenge",
        description: res.message ?? "Check Battle Arena rules and limits.",
        variant: "destructive",
      });
      return;
    }

    toast({
      title: `Battle Challenge Posted (${res.match.id})`,
      description:
        mode === "same_challenge"
          ? `Open to traders on ${chosenAccount.programName} (${formatUsd(chosenAccount.startingBalance)}).`
          : "Open to any active challenger tier via Risk-Normalized scoring.",
    });
    onClose();
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Swords className="h-5 w-5 text-primary" />
          Issue 1v1 Battle Challenge
        </DialogTitle>
        <DialogDescription>
          Challenge an opponent on your exact tier or open your duel to any challenge size with normalized scoring.
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-4 py-1">
        <div className="space-y-1.5 min-w-0">
          <Label className="text-xs font-medium">Competing Account</Label>
          <Select value={selectedAccountId} onValueChange={setSelectedAccountId}>
            <SelectTrigger className="h-9 w-full min-w-0 text-xs [&>span]:truncate">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {eligibleAccounts.map((acc) => (
                <SelectItem key={acc.id} value={acc.id}>
                  {acc.programName} · {acc.id} · Equity {formatUsd(acc.equity)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs font-medium">Challenge Compatibility Rule</Label>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              disabled={!policy.sameChallengeEnabled}
              onClick={() => setMode("same_challenge")}
              className={cn(
                "rounded-lg border p-3 text-left transition-colors",
                mode === "same_challenge"
                  ? "border-primary bg-primary/5"
                  : "border-border hover:bg-muted/40",
                !policy.sameChallengeEnabled && "cursor-not-allowed opacity-50",
              )}
            >
              <div className="text-xs font-semibold text-foreground">
                Same-Challenge Mirror
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                Strict match: opponent must compete with an active {chosenAccount.programName} account.
              </p>
            </button>

            <button
              type="button"
              disabled={!policy.crossChallengeEnabled}
              onClick={() => setMode("cross_challenge")}
              className={cn(
                "rounded-lg border p-3 text-left transition-colors",
                mode === "cross_challenge"
                  ? "border-primary bg-primary/5"
                  : "border-border hover:bg-muted/40",
                !policy.crossChallengeEnabled && "cursor-not-allowed opacity-50",
              )}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-semibold text-foreground">
                  Cross-Challenge Open
                </span>
                {!policy.crossChallengeEnabled && (
                  <Lock className="h-3.5 w-3.5 text-amber-600" />
                )}
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                {policy.crossChallengeEnabled
                  ? "Any tier ($25K–$200K) can accept. Winner decided on risk-normalized ROI score."
                  : "Restricted by Firm or Platform Admin policy."}
              </p>
            </button>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="min-w-0 space-y-1.5">
            <Label className="text-xs font-medium">Target Challenger</Label>
            <Select
              value={targetTraderId}
              disabled={!policy.allowDirectInvites}
              onValueChange={setTargetTraderId}
            >
              <SelectTrigger className="h-9 w-full min-w-0 text-xs [&>span]:truncate">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="open_lobby">Open Public Lobby (Any Challenger)</SelectItem>
                {ARENA_CHALLENGERS_DIRECTORY.map((c) => (
                  <SelectItem key={c.traderId} value={c.traderId}>
                    Direct: {c.name} ({c.preferredTierLabel})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="min-w-0 space-y-1.5">
            <Label className="text-xs font-medium">Battle Window</Label>
            <Select
              value={durationId}
              onValueChange={(v: BattleDurationId) => setDurationId(v)}
            >
              <SelectTrigger className="h-9 w-full min-w-0 text-xs [&>span]:truncate">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {BATTLE_DURATION_CATALOG.filter((d) =>
                  policy.enabledDurations.includes(d.id),
                ).map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    {d.label} — {d.summary}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="min-w-0 space-y-1.5">
            <Label className="text-xs font-medium">Stake Format</Label>
            <Select
              value={stakeMode}
              onValueChange={(v: BattleStakeMode) => setStakeMode(v)}
            >
              <SelectTrigger className="h-9 w-full min-w-0 text-xs [&>span]:truncate">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {policy.allowedStakeModes.map((m) => (
                  <SelectItem key={m} value={m}>
                    {stakeLabel(m)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="min-w-0 space-y-1.5">
            <Label className="text-xs font-medium">
              Entry Stake (Max ${policy.effectiveMaxEntryFeeUsd})
            </Label>
            <Input
              type="number"
              min={0}
              max={policy.effectiveMaxEntryFeeUsd}
              disabled={stakeMode !== "cash_escrow"}
              value={stakeMode === "cash_escrow" ? entryFeeUsd : 0}
              onChange={(e) =>
                setEntryFeeUsd(
                  Math.min(
                    policy.effectiveMaxEntryFeeUsd,
                    Math.max(0, Number(e.target.value || 0)),
                  ),
                )
              }
            />
          </div>

          <div className="min-w-0 space-y-1.5">
            <Label className="text-xs font-medium">Win Condition</Label>
            <Select
              value={scoringMetric}
              onValueChange={(v: BattleScoringMetric) => setScoringMetric(v)}
            >
              <SelectTrigger className="h-9 w-full min-w-0 text-xs [&>span]:truncate">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="normalized_score">Normalized Score</SelectItem>
                <SelectItem value="net_return_pct">Net Return %</SelectItem>
                <SelectItem value="risk_adjusted_sharpe">Risk-Adjusted Sharpe</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs font-medium">Custom Duel Title (Optional)</Label>
          <Input
            placeholder="e.g. London Gold Discipline Duel"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2 text-muted-foreground">
            <Scale className="h-4 w-4 text-primary" />
            <span>
              Gross Pool <strong className="font-mono text-foreground">{formatUsd(escrowPreview.grossPoolUsd)}</strong>
              {stakeMode === "cash_escrow" && ` · ${policy.effectiveRakePct}% Arena rake`}
            </span>
          </div>
          <div className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
            Winner Payout: {stakeMode === "bragging_elo" ? "+28 Arena ELO" : formatUsd(escrowPreview.winnerPayoutUsd)}
          </div>
        </div>
      </div>

      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={handleSubmit}>Post Battle Challenge</Button>
      </DialogFooter>
    </>
  );
}

export function CreateBattleDialog(props: {
  open: boolean;
  onOpenChange: (next: boolean) => void;
  accounts: TraderAccount[];
  activeAccount: TraderAccount;
  traderId: string;
  traderName: string;
  policy: EffectiveArenaPolicy;
  tenantConfig: TenantBattleArenaConfig;
  preselectedTargetId?: string;
}) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        {props.open && (
          <CreateBattleForm
            key={`${props.preselectedTargetId ?? "open"}-${props.activeAccount.id}`}
            accounts={props.accounts}
            activeAccount={props.activeAccount}
            traderId={props.traderId}
            traderName={props.traderName}
            policy={props.policy}
            tenantConfig={props.tenantConfig}
            preselectedTargetId={props.preselectedTargetId}
            onClose={() => props.onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* 2. Accept Open Battle Dialog (Tier Validation & Account Switch)    */
/* ------------------------------------------------------------------ */

function AcceptBattleBody({
  match,
  onClose,
  accounts,
  activeAccount,
  traderId,
  traderName,
  policy,
}: {
  match: BattleMatch;
  onClose: () => void;
  accounts: TraderAccount[];
  activeAccount: TraderAccount;
  traderId: string;
  traderName: string;
  policy: EffectiveArenaPolicy;
}) {
  const { toast } = useToast();
  const [selectedAccountId, setSelectedAccountId] = useState(activeAccount.id);

  const selectedAccount =
    accounts.find((a) => a.id === selectedAccountId) ?? activeAccount;

  const validation = useMemo(
    () =>
      validateBattleJoin({
        match,
        policy,
        joinerTraderId: traderId,
        joinerAccount: {
          id: selectedAccount.id,
          status: selectedAccount.status,
          programName: selectedAccount.programName,
          startingBalance: selectedAccount.startingBalance,
          phase: selectedAccount.phase,
        },
      }),
    [match, policy, traderId, selectedAccount],
  );

  const matchingAccount = useMemo(
    () =>
      accounts.find(
        (acc) =>
          validateBattleJoin({
            match,
            policy,
            joinerTraderId: traderId,
            joinerAccount: {
              id: acc.id,
              status: acc.status,
              programName: acc.programName,
              startingBalance: acc.startingBalance,
              phase: acc.phase,
            },
          }).ok,
      ) ?? null,
    [match, accounts, policy, traderId],
  );

  const handleAccept = () => {
    const res = acceptBattleChallenge({
      battleId: match.id,
      joiner: {
        traderId,
        traderName,
        handle: "@arivera_fx",
        eloRating: 1742,
        accountId: selectedAccount.id,
        challengeTierLabel: selectedAccount.programName,
        accountSizeUsd: selectedAccount.startingBalance,
        accountPhase: accountPhaseNormalized(selectedAccount.phase),
        accountStatus: selectedAccount.status,
      },
    });
    if (!res.ok) {
      toast({
        title: "Cannot accept duel",
        description: res.message,
        variant: "destructive",
      });
      return;
    }
    toast({
      title: `Duel Started (${match.id})`,
      description: `${selectedAccount.id} (${selectedAccount.programName}) is now locked in head-to-head against ${match.challenger.traderName}.`,
    });
    onClose();
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Accept Battle — {match.title}</DialogTitle>
        <DialogDescription>
          {match.compatibilityMode === "same_challenge"
            ? `Same-Challenge Mirror · Requires ${match.challenger.challengeTierLabel}`
            : "Cross-Challenge Open · Any active tier allowed via normalized scoring"}
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-4 py-2 text-xs">
        <div className="grid gap-3 rounded-lg border bg-muted/20 p-3 sm:grid-cols-2">
          <div>
            <div className="text-[11px] uppercase tracking-wide text-muted-foreground">
              Challenger
            </div>
            <div className="mt-0.5 text-sm font-semibold text-foreground">
              {match.challenger.traderName}
            </div>
            <div className="text-muted-foreground">
              {match.challenger.challengeTierLabel} · {match.challenger.eloRating} ELO
            </div>
          </div>
          <div className="sm:text-right">
            <div className="text-[11px] uppercase tracking-wide text-muted-foreground">
              Prize Pool &amp; Window
            </div>
            <div className="mt-0.5 font-mono text-sm font-bold text-emerald-700 dark:text-emerald-400">
              {match.winnerPayoutUsd > 0 ? formatUsd(match.winnerPayoutUsd) : "Ranked ELO"}
            </div>
            <div className="text-muted-foreground">
              {match.entryFeeUsd > 0 ? `$${match.entryFeeUsd} entry stake` : "Zero entry fee"} ·{" "}
              {match.durationLabel}
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs font-medium">Select Your Competing Account</Label>
          <Select value={selectedAccountId} onValueChange={setSelectedAccountId}>
            <SelectTrigger className="h-9 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {accounts.map((acc) => (
                <SelectItem key={acc.id} value={acc.id}>
                  {acc.programName} · {acc.id} ({acc.status})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div
          className={cn(
            "rounded-lg border p-3",
            validation.ok
              ? "border-emerald-500/30 bg-emerald-500/5"
              : "border-destructive/30 bg-destructive/5",
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              {validation.ok ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              )}
              <div>
                <div className="font-semibold text-foreground">
                  {validation.compatibilityTag}
                </div>
                <p className="mt-0.5 text-muted-foreground">
                  {validation.ok
                    ? `Verified: ${selectedAccount.id} (${selectedAccount.programName}) qualifies for this ${match.durationLabel}.`
                    : validation.reason}
                </p>
              </div>
            </div>
            {!validation.ok && matchingAccount && (
              <Button
                size="sm"
                variant="outline"
                className="h-7 shrink-0 text-xs"
                onClick={() => setSelectedAccountId(matchingAccount.id)}
              >
                Use {matchingAccount.id}
              </Button>
            )}
          </div>
        </div>
      </div>

      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button disabled={!validation.ok} onClick={handleAccept}>
          Lock Stake &amp; Start Duel
        </Button>
      </DialogFooter>
    </>
  );
}

export function AcceptBattleDialog({
  match,
  onOpenChange,
  accounts,
  activeAccount,
  traderId,
  traderName,
  policy,
}: {
  match: BattleMatch | null;
  onOpenChange: (next: boolean) => void;
  accounts: TraderAccount[];
  activeAccount: TraderAccount;
  traderId: string;
  traderName: string;
  policy: EffectiveArenaPolicy;
}) {
  return (
    <Dialog open={!!match} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {match && (
          <AcceptBattleBody
            key={`${match.id}-${activeAccount.id}`}
            match={match}
            accounts={accounts}
            activeAccount={activeAccount}
            traderId={traderId}
            traderName={traderName}
            policy={policy}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* 3. Head-to-Head Match Inspector Dialog                             */
/* ------------------------------------------------------------------ */

function BattleInspectorBody({
  match,
  normalizationWeights,
  onClose,
}: {
  match: BattleMatch;
  normalizationWeights?: { returnWeight: number; drawdownPenalty: number; winRateBonus: number };
  onClose: () => void;
}) {
  const { toast } = useToast();
  const [flagMode, setFlagMode] = useState(false);
  const [flagReason, setFlagReason] = useState("");

  const challenger = match.challenger;
  const opponent = match.opponent;
  const totalScore =
    Math.max(1, Math.abs(challenger.normalizedScore) + Math.abs(opponent?.normalizedScore ?? 0));
  const challengerShare = opponent
    ? Math.min(85, Math.max(15, Math.round((Math.max(1, challenger.normalizedScore) / totalScore) * 100)))
    : 100;

  const handleTick = () => {
    const updated = simulateBattleSessionTick(match.id, 0.74, 0.51);
    if (updated) {
      toast({
        title: "Live Session Updated",
        description: `${updated.challenger.traderName} (${updated.challenger.normalizedScore.toFixed(1)} pts) vs ${updated.opponent?.traderName ?? "Open"} (${updated.opponent?.normalizedScore.toFixed(1) ?? "0"} pts)`,
      });
    }
  };

  const handleSettle = () => {
    const settled = settleBattleMatch(match.id);
    if (settled) {
      toast({
        title: `Match Settled (${settled.id})`,
        description: settled.resolutionNote,
      });
      onClose();
    }
  };

  const handleFlag = () => {
    flagBattleForReview(
      match.id,
      flagReason || "Participant requested Integrity Desk correlation check.",
    );
    toast({
      title: `Escrow Frozen (${match.id})`,
      description: "Dispute escalated to Prop Firm Risk & Integrity Desk.",
    });
    setFlagMode(false);
    onClose();
  };

  const weights = normalizationWeights ?? {
    returnWeight: 10,
    drawdownPenalty: 3,
    winRateBonus: 0.15,
  };

  const samplePreview = computeNormalizedBattleScore(
    {
      returnPct: challenger.returnPct,
      maxDrawdownUsedPct: challenger.maxDrawdownUsedPct,
      winRatePct: challenger.winRatePct,
    },
    weights,
  );

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex flex-wrap items-center gap-2">
          <span>{match.title}</span>
          <span className="font-mono text-xs font-normal text-muted-foreground">
            {match.id}
          </span>
        </DialogTitle>
        <DialogDescription>
          {match.compatibilityMode === "same_challenge"
            ? "Same-Challenge Mirror Duel"
            : "Cross-Challenge Open Duel (Risk-Normalized)"}{" "}
          · {match.durationLabel} · {match.timeRemainingLabel}
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-4 py-1 text-xs">
        {opponent && (
          <div className="space-y-2 rounded-xl border bg-muted/20 p-3.5">
            <div className="flex items-center justify-between font-semibold">
              <span className="text-foreground">
                {challenger.traderName} · {challenger.normalizedScore.toFixed(1)} pts
              </span>
              <span className="text-muted-foreground">Normalized Score Lead</span>
              <span className="text-foreground">
                {opponent.normalizedScore.toFixed(1)} pts · {opponent.traderName}
              </span>
            </div>
            <Progress value={challengerShare} className="h-2" />
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border p-4">
            <div className="text-[11px] uppercase tracking-wide text-muted-foreground">
              Challenger · {challenger.challengeTierLabel}
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-base font-semibold text-foreground">
                {challenger.traderName}
              </span>
              <span className="font-mono text-muted-foreground">{challenger.eloRating} ELO</span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 border-t pt-3 tabular-nums">
              <div>
                <div className="text-muted-foreground">Net Return</div>
                <div
                  className={cn(
                    "font-mono text-sm font-bold",
                    challenger.returnPct >= 0
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-destructive",
                  )}
                >
                  {challenger.returnPct >= 0 ? "+" : ""}
                  {challenger.returnPct.toFixed(2)}%
                </div>
              </div>
              <div>
                <div className="text-muted-foreground">Max DD Used</div>
                <div className="font-mono text-sm font-bold text-foreground">
                  {challenger.maxDrawdownUsedPct.toFixed(2)}%
                </div>
              </div>
              <div>
                <div className="text-muted-foreground">Win Rate</div>
                <div className="font-mono font-medium text-foreground">
                  {challenger.winRatePct}% ({challenger.tradesCount} trades)
                </div>
              </div>
              <div>
                <div className="text-muted-foreground">Arena Score</div>
                <div className="font-mono font-bold text-primary">
                  {challenger.normalizedScore.toFixed(1)} pts
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-xl border p-4">
            {opponent ? (
              <>
                <div className="text-[11px] uppercase tracking-wide text-muted-foreground">
                  Opponent · {opponent.challengeTierLabel}
                </div>
                <div className="mt-1 flex items-baseline justify-between">
                  <span className="text-base font-semibold text-foreground">
                    {opponent.traderName}
                  </span>
                  <span className="font-mono text-muted-foreground">{opponent.eloRating} ELO</span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 border-t pt-3 tabular-nums">
                  <div>
                    <div className="text-muted-foreground">Net Return</div>
                    <div
                      className={cn(
                        "font-mono text-sm font-bold",
                        opponent.returnPct >= 0
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "text-destructive",
                      )}
                    >
                      {opponent.returnPct >= 0 ? "+" : ""}
                      {opponent.returnPct.toFixed(2)}%
                    </div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">Max DD Used</div>
                    <div className="font-mono text-sm font-bold text-foreground">
                      {opponent.maxDrawdownUsedPct.toFixed(2)}%
                    </div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">Win Rate</div>
                    <div className="font-mono font-medium text-foreground">
                      {opponent.winRatePct}% ({opponent.tradesCount} trades)
                    </div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">Arena Score</div>
                    <div className="font-mono font-bold text-primary">
                      {opponent.normalizedScore.toFixed(1)} pts
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <div className="flex h-full flex-col justify-center text-center text-muted-foreground">
                <Swords className="mx-auto mb-2 h-6 w-6 opacity-60" />
                <p className="font-medium text-foreground">Open Challenger Slot</p>
                <p className="mt-1">
                  {match.compatibilityMode === "same_challenge"
                    ? `Requires ${match.challenger.challengeTierLabel}`
                    : "Any active account tier ($25K–$200K) can accept."}
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/20 px-3.5 py-2.5 text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-primary" />
            Normalized Score Formula: (ROI% &times; {weights.returnWeight}) &minus; (MaxDD% &times;{" "}
            {weights.drawdownPenalty}) + (Win% &times; {weights.winRateBonus})
            <span className="hidden font-mono text-[11px] sm:inline">
              [{samplePreview.toFixed(1)}]
            </span>
          </span>
          <span className="font-mono font-semibold text-foreground">
            Winner Payout: {match.winnerPayoutUsd > 0 ? formatUsd(match.winnerPayoutUsd) : "+28 ELO"}
          </span>
        </div>

        {match.resolutionNote && (
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 text-foreground">
            {match.resolutionNote}
          </div>
        )}

        {match.flagReason && (
          <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-destructive">
            Flagged: {match.flagReason}
          </div>
        )}

        {flagMode && (
          <div className="space-y-2 rounded-lg border p-3">
            <Label className="text-xs">Flag Suspicious Execution for Integrity Review</Label>
            <Textarea
              rows={2}
              placeholder="Describe mirror hedging or abnormal execution timing..."
              value={flagReason}
              onChange={(e) => setFlagReason(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={() => setFlagMode(false)}>
                Cancel
              </Button>
              <Button size="sm" variant="destructive" onClick={handleFlag}>
                Submit Flag &amp; Freeze Escrow
              </Button>
            </div>
          </div>
        )}
      </div>

      <DialogFooter className="flex-wrap gap-2">
        {match.status === "live" && (
          <>
            <Button variant="ghost" size="sm" onClick={() => setFlagMode((v) => !v)}>
              <Flag className="mr-1.5 h-3.5 w-3.5" />
              Report / Flag
            </Button>
            <Button variant="outline" size="sm" onClick={handleTick}>
              <Play className="mr-1.5 h-3.5 w-3.5" />
              Simulate Session Tick
            </Button>
            <Button size="sm" onClick={handleSettle}>
              <Trophy className="mr-1.5 h-3.5 w-3.5" />
              Close &amp; Settle Duel
            </Button>
          </>
        )}
        <Button variant="outline" size="sm" onClick={onClose}>
          Close
        </Button>
      </DialogFooter>
    </>
  );
}

export function BattleInspectorDialog({
  match,
  normalizationWeights,
  onOpenChange,
}: {
  match: BattleMatch | null;
  normalizationWeights?: { returnWeight: number; drawdownPenalty: number; winRateBonus: number };
  onOpenChange: (next: boolean) => void;
}) {
  return (
    <Dialog open={!!match} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        {match && (
          <BattleInspectorBody
            key={match.id}
            match={match}
            normalizationWeights={normalizationWeights}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
