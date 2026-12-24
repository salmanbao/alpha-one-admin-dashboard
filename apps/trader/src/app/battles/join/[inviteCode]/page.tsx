"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, KeyRound, Play, ShieldCheck, Trophy } from "lucide-react";
import { joinScheduledTournament } from "@pfaas/platform-core";
import { TRADER_ARENA_TENANT_ID, useTraderBattlesSuite } from "@/lib/battle-arena-hook";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader, formatUsd } from "@/components/trader/shared";
import { useToast } from "@/hooks/use-toast";

export default function JoinInvitedBattlePage({
  params,
}: {
  params: Promise<{ inviteCode: string }>;
}) {
  const { inviteCode } = use(params);
  const router = useRouter();
  const { toast } = useToast();
  const { state, policy } = useTraderBattlesSuite(TRADER_ARENA_TENANT_ID);
  const [passcode, setPasscode] = useState("");

  const invited = state.tournaments.find(
    (t) => t.inviteCode?.toLowerCase() === inviteCode.toLowerCase(),
  );

  const handleJoin = () => {
    if (!invited) return;
    if (invited.passwordProtected && passcode.trim().length < 4) {
      toast({
        title: "Room Passcode Required",
        description: "Enter the host's room passcode (min 4 characters) to unlock this private battle.",
        variant: "destructive",
      });
      return;
    }
    const res = joinScheduledTournament(invited.id);
    if (!res.ok) {
      toast({ title: "Unable to join", description: res.error, variant: "destructive" });
      return;
    }
    if (res.account) {
      toast({
        title: `Joined ${invited.title}`,
        description: `Auto-provisioned ${res.account.accountCode} ($10,000 Demo).`,
      });
      router.push(
        policy.subModules.battle_web_terminal
          ? `/terminal/${res.account.accountCode}`
          : "/battles",
      );
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Community Battle Invite"
        description={`Invite code: ${inviteCode}`}
        actions={
          <Link href="/battles">
            <Button size="sm" variant="outline">
              <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
              Back to Battles Lobby
            </Button>
          </Link>
        }
      />

      {!invited ? (
        <Card>
          <CardContent className="space-y-3 py-12 text-center">
            <Trophy className="mx-auto h-8 w-8 text-muted-foreground" />
            <h2 className="text-base font-semibold text-foreground">
              Invite Code Not Found or Expired
            </h2>
            <p className="text-xs text-muted-foreground">
              Ask the battle host for a fresh invite URL or browse live public battles in the lobby.
            </p>
            <Link href="/battles">
              <Button size="sm">Browse Battles Lobby</Button>
            </Link>
          </CardContent>
        </Card>
      ) : (
        <Card className="max-w-xl">
          <CardHeader className="border-b border-border pb-3">
            <p className="text-xs font-semibold text-primary">
              Hosted by {invited.hostHandle ?? "Community Creator"} · {invited.durationLabel} ·{" "}
              {invited.isPrivate ? "Private Invite Room" : "Public Community Room"}
            </p>
            <h2 className="text-lg font-bold text-foreground">{invited.title}</h2>
            <p className="text-xs text-muted-foreground">{invited.subtitle}</p>
          </CardHeader>
          <CardContent className="space-y-4 pt-4">
            <div className="grid grid-cols-3 gap-3 rounded-lg border border-border bg-muted/30 p-3 text-xs font-mono tabular-nums">
              <div>
                <span className="font-sans text-muted-foreground">Prize Pool</span>
                <p className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                  {formatUsd(invited.prizePoolUsd)}
                </p>
              </div>
              <div>
                <span className="font-sans text-muted-foreground">Entry</span>
                <p className="text-sm font-bold text-foreground">
                  {invited.entryFeeUsd === 0 ? "Free" : formatUsd(invited.entryFeeUsd)}
                </p>
              </div>
              <div>
                <span className="font-sans text-muted-foreground">Seats</span>
                <p className="text-sm font-bold text-foreground">
                  {invited.participantsCount} / {invited.maxCapacity}
                </p>
              </div>
            </div>

            {invited.prizeBreakdown.length > 0 && (
              <div className="divide-y divide-border rounded-lg border border-border text-xs font-mono tabular-nums">
                {invited.prizeBreakdown.map((row) => (
                  <div key={row.place} className="flex items-center justify-between px-3 py-2">
                    <span className="font-sans font-medium text-foreground">{row.place}</span>
                    <span className="text-muted-foreground">{row.pct}%</span>
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                      {formatUsd(row.amountUsd)}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {invited.passwordProtected && (
              <div className="space-y-1.5 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3">
                <Label className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <KeyRound className="h-3.5 w-3.5 text-amber-500" />
                  Room Passcode Required
                </Label>
                <Input
                  type="password"
                  placeholder="Enter host passcode..."
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                />
              </div>
            )}

            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <ShieldCheck className="h-4 w-4 text-primary" />
              Clicking Join auto-provisions your $10,000 BTL demo account and launches the zero-install terminal.
            </p>
            <Button className="w-full" onClick={handleJoin}>
              <Play className="mr-1.5 h-4 w-4" />
              Accept Invite &amp; Join Battle
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
