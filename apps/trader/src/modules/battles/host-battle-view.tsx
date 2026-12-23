"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Check, Copy, ExternalLink, Lock, PlusCircle, Sparkles, Users } from "lucide-react";
import {
  BATTLE_MARKET_QUOTES,
  launchScheduledTournament,
  type EffectiveBattlesPolicy,
  type ScheduledTournament,
  type TenantBattlesSuiteConfig,
  type TraderBattleProfile,
} from "@pfaas/platform-core";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { formatUsd } from "@/components/trader/shared";

export function HostBattleView({
  tenantId,
  tournaments,
  traderProfile,
  tenantConfig,
  policy,
}: {
  tenantId: string;
  tournaments: ScheduledTournament[];
  traderProfile: TraderBattleProfile;
  tenantConfig: TenantBattlesSuiteConfig;
  policy: EffectiveBattlesPolicy;
}) {
  const { toast } = useToast();
  const [title, setTitle] = useState("Community Gold London Showdown");
  const [description, setDescription] = useState(
    "Invite-only community tournament with synchronized $10,000 battle accounts and top-3 prize split.",
  );
  const [format, setFormat] = useState<"ffa" | "1v1_invite" | "squad_clash">("ffa");
  const [durationLabel, setDurationLabel] = useState("2 Hours");
  const [scheduledStartLabel, setScheduledStartLabel] = useState("Today · 14:00 UTC (NY Open)");
  const [marketScope, setMarketScope] = useState("XAUUSD");
  const [maxCapacity, setMaxCapacity] = useState(Math.min(100, policy.maxHostedCapacity));
  const [entryFeeUsd, setEntryFeeUsd] = useState(10);
  const [prizeSplitPreset, setPrizeSplitPreset] = useState<
    "winner_all" | "top3_60_30_10" | "top10_tiered"
  >("top3_60_30_10");
  const [isPrivate, setIsPrivate] = useState(true);
  const [passwordProtected, setPasswordProtected] = useState(false);
  const [lastCreated, setLastCreated] = useState<ScheduledTournament | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const hostedBattles = useMemo(
    () => tournaments.filter((t) => t.isCommunityHosted),
    [tournaments],
  );

  if (!policy.subModules.community_host_battles) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center gap-3 py-14 text-center">
          <Lock className="h-8 w-8 text-muted-foreground" />
          <h3 className="text-base font-semibold text-foreground">
            Host a Battle Creator Disabled
          </h3>
          <p className="max-w-md text-sm text-muted-foreground">
            Self-serve community battle hosting is currently disabled by your prop firm.
          </p>
        </CardContent>
      </Card>
    );
  }

  const clampedEntry = Math.min(policy.maxEntryFeeUsd, Math.max(0, entryFeeUsd));
  const clampedCap = Math.min(policy.maxHostedCapacity, Math.max(2, maxCapacity));
  const estimatedPrizePool =
    clampedEntry === 0
      ? 250
      : Math.round(clampedEntry * clampedCap * (1 - policy.rakePct / 100));

  const handlePublish = () => {
    if (!title.trim()) return;
    const created = launchScheduledTournament({
      tenantId,
      title,
      subtitle: `${description} (${format === "ffa" ? "FFA Tournament" : format === "1v1_invite" ? "1v1 Invite Duel" : "Squad Clash"})`,
      tier: marketScope === "ALL" ? "weekly_grand_prix" : "sprint",
      status: "live",
      entryFeeUsd: clampedEntry,
      prizePoolUsd: estimatedPrizePool,
      startingBalanceUsd: policy.startingBalanceUsd,
      maxDrawdownPct: policy.maxDrawdownPct,
      leverage: policy.leverage,
      minTradesRequired: policy.antiAbuse.minTradesRequired,
      allowedSymbols: marketScope === "ALL" ? "ALL" : [marketScope],
      durationLabel,
      scheduledStartLabel,
      maxCapacity: clampedCap,
      isCommunityHosted: true,
      hostHandle: traderProfile.handle,
      isPrivate,
      passwordProtected,
      prizeSplitPreset,
    });
    setLastCreated(created);
    toast({
      title: "Custom Battle Published!",
      description: `Share invite link /battles/join/${created.inviteCode} with your community.`,
    });
  };

  const copyInviteUrl = (code: string) => {
    const url =
      typeof window !== "undefined"
        ? `${window.location.origin}/battles/join/${code}`
        : `/battles/join/${code}`;
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(url).catch(() => undefined);
    }
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 1800);
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Left: Self-Serve Battle Creation Wizard */}
      <Card className="lg:col-span-7">
        <CardHeader className="border-b border-border pb-3">
          <div className="flex items-center gap-2">
            <PlusCircle className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-semibold text-foreground">
              Host a Battle — Self-Serve Community Creator
            </h2>
          </div>
          <p className="text-xs text-muted-foreground">
            Create public or invite-only custom tournaments for your trading group, Discord, or stream.
            Earn {tenantConfig.hostRevSharePct}% affiliate share on paid entries.
          </p>
        </CardHeader>

        <CardContent className="space-y-4 pt-4">
          <div className="space-y-1.5">
            <Label className="text-xs">Battle Title</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Description &amp; Community Notes</Label>
              <Input value={description} onChange={(e) => setDescription(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Scheduled Start Time</Label>
              <Input
                value={scheduledStartLabel}
                onChange={(e) => setScheduledStartLabel(e.target.value)}
                placeholder="e.g. Today · 14:00 UTC"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Format</Label>
              <select
                value={format}
                onChange={(e) =>
                  setFormat(e.target.value as "ffa" | "1v1_invite" | "squad_clash")
                }
                className="h-9 w-full rounded-md border border-border bg-background px-2.5 text-xs text-foreground"
              >
                <option value="ffa">Free-For-All Tournament</option>
                <option value="1v1_invite">1v1 Invite Duel</option>
                <option value="squad_clash">Squad Clash (2v2/4v4)</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Duration</Label>
              <select
                value={durationLabel}
                onChange={(e) => setDurationLabel(e.target.value)}
                className="h-9 w-full rounded-md border border-border bg-background px-2.5 text-xs text-foreground"
              >
                <option value="1 Hour">1 Hour Sprint</option>
                <option value="2 Hours">2 Hours</option>
                <option value="4 Hours">4 Hours</option>
                <option value="24 Hours">24 Hours</option>
                <option value="7 Days">7 Days</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Allowed Markets</Label>
              <select
                value={marketScope}
                onChange={(e) => setMarketScope(e.target.value)}
                className="h-9 w-full rounded-md border border-border bg-background px-2.5 text-xs text-foreground"
              >
                <option value="ALL">All Markets</option>
                {BATTLE_MARKET_QUOTES.map((q) => (
                  <option key={q.symbol} value={q.symbol}>
                    {q.symbol} Only
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label className="text-xs">
                Max Seats (10 - {policy.maxHostedCapacity})
              </Label>
              <Input
                type="number"
                className="font-mono tabular-nums"
                min={2}
                max={policy.maxHostedCapacity}
                value={maxCapacity}
                onChange={(e) => setMaxCapacity(Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">
                Entry Fee $ (Max ${policy.maxEntryFeeUsd})
              </Label>
              <Input
                type="number"
                className="font-mono tabular-nums"
                min={0}
                max={policy.maxEntryFeeUsd}
                value={entryFeeUsd}
                onChange={(e) => setEntryFeeUsd(Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Prize Split</Label>
              <select
                value={prizeSplitPreset}
                onChange={(e) =>
                  setPrizeSplitPreset(
                    e.target.value as "winner_all" | "top3_60_30_10" | "top10_tiered",
                  )
                }
                className="h-9 w-full rounded-md border border-border bg-background px-2.5 text-xs text-foreground"
              >
                <option value="winner_all">100% Winner Takes All</option>
                <option value="top3_60_30_10">60% / 30% / 10% (Top 3)</option>
                <option value="top10_tiered">Top 10 Tiered Split</option>
              </select>
            </div>
          </div>

          <div className="grid gap-3 rounded-lg border border-border/80 bg-muted/25 p-3 sm:grid-cols-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-foreground">Private Invite-Only</p>
                <p className="text-[11px] text-muted-foreground">
                  Hidden from public lobby; join via link only.
                </p>
              </div>
              <Switch
                disabled={!tenantConfig.allowPrivateHostedBattles}
                checked={isPrivate}
                onCheckedChange={setIsPrivate}
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-foreground">Password Gate</p>
                <p className="text-[11px] text-muted-foreground">
                  Require community room passcode on join.
                </p>
              </div>
              <Switch checked={passwordProtected} onCheckedChange={setPasswordProtected} />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
            <div className="text-xs font-mono tabular-nums text-muted-foreground">
              Projected Prize Pool:{" "}
              <strong className="text-emerald-600 dark:text-emerald-400">
                {formatUsd(estimatedPrizePool)}
              </strong>{" "}
              · $10,000 Demo Accounts
            </div>
            <Button onClick={handlePublish}>
              <Sparkles className="mr-1.5 h-4 w-4" />
              Publish & Generate Invite Link
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Right: Host Analytics KPIs, Social Share Card & Hosted Battles */}
      <div className="space-y-4 lg:col-span-5">
        {/* Host Analytics Summary */}
        <Card>
          <CardHeader className="border-b border-border pb-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Host Analytics &amp; Affiliate Earnings
            </h3>
          </CardHeader>
          <CardContent className="grid grid-cols-3 gap-2 p-4 text-center font-mono tabular-nums">
            <div className="rounded-md border border-border/70 bg-muted/25 p-2.5">
              <p className="font-sans text-[11px] text-muted-foreground">Participants</p>
              <p className="mt-0.5 text-base font-bold text-foreground">
                {hostedBattles.reduce((sum, t) => sum + t.participantsCount, 0) + 48}
              </p>
            </div>
            <div className="rounded-md border border-border/70 bg-muted/25 p-2.5">
              <p className="font-sans text-[11px] text-muted-foreground">Conversions</p>
              <p className="mt-0.5 text-base font-bold text-primary">
                {hostedBattles.length * 4 + 19}
              </p>
            </div>
            <div className="rounded-md border border-border/70 bg-muted/25 p-2.5">
              <p className="font-sans text-[11px] text-muted-foreground">Host Share</p>
              <p className="mt-0.5 text-base font-bold text-emerald-600 dark:text-emerald-400">
                {formatUsd(
                  hostedBattles.reduce(
                    (sum, t) =>
                      sum + Math.round(t.participantsCount * t.entryFeeUsd * (tenantConfig.hostRevSharePct / 100)),
                    0,
                  ) + 184,
                )}
              </p>
            </div>
          </CardContent>
        </Card>

        {lastCreated?.inviteCode && (
          <Card className="border-primary/40">
            <CardHeader className="pb-2">
              <h3 className="text-sm font-semibold text-foreground">
                Live Community Invite &amp; Social Share Card
              </h3>
              <p className="text-xs text-muted-foreground">{lastCreated.title}</p>
            </CardHeader>
            <CardContent className="space-y-3">
              {/* Crisp Social Share Card Preview */}
              <div className="rounded-lg border border-border bg-gradient-to-br from-primary/10 via-background to-emerald-500/10 p-3.5 text-xs">
                <div className="flex items-center justify-between text-[11px] font-mono text-primary">
                  <span>BYNIX BATTLES · COMMUNITY INVITE</span>
                  <span>{lastCreated.scheduledStartLabel ?? "Live Now"}</span>
                </div>
                <p className="mt-1.5 text-sm font-bold text-foreground">{lastCreated.title}</p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Hosted by {traderProfile.handle} · {lastCreated.durationLabel} ·{" "}
                  {lastCreated.allowedSymbols === "ALL" ? "All Markets" : lastCreated.allowedSymbols.join(", ")}
                </p>
                <div className="mt-2.5 flex items-center justify-between border-t border-border/60 pt-2 font-mono tabular-nums">
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                    Pool {formatUsd(lastCreated.prizePoolUsd)}
                  </span>
                  <span className="text-muted-foreground">
                    $10,000 Demo · {lastCreated.entryFeeUsd === 0 ? "Free" : formatUsd(lastCreated.entryFeeUsd)}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 font-mono text-xs">
                <span className="truncate text-foreground">
                  /battles/join/{lastCreated.inviteCode}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  className="ml-auto h-7 px-2"
                  onClick={() => copyInviteUrl(lastCreated.inviteCode!)}
                >
                  {copiedCode === lastCreated.inviteCode ? (
                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </Button>
              </div>
              <Link
                href={`/battles/join/${lastCreated.inviteCode}`}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
              >
                Preview Invite Landing Page
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader className="border-b border-border pb-3">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-muted-foreground" />
              <h3 className="text-sm font-semibold text-foreground">
                Your Hosted Battles ({hostedBattles.length})
              </h3>
            </div>
          </CardHeader>
          <CardContent className="divide-y divide-border p-0">
            {hostedBattles.length === 0 ? (
              <div className="px-4 py-10 text-center text-xs text-muted-foreground">
                Publish your first community battle to unlock shareable invite links and conversion analytics.
              </div>
            ) : (
              hostedBattles.map((tr) => (
                <div key={tr.id} className="space-y-1.5 px-4 py-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-foreground">{tr.title}</span>
                    <span className="font-mono text-muted-foreground tabular-nums">
                      {tr.participantsCount}/{tr.maxCapacity} seats
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                    <span>
                      {tr.isPrivate ? "Private Invite" : "Public Lobby"} ·{" "}
                      {tr.entryFeeUsd === 0 ? "Free" : formatUsd(tr.entryFeeUsd)}
                    </span>
                    {tr.inviteCode && (
                      <button
                        type="button"
                        onClick={() => copyInviteUrl(tr.inviteCode!)}
                        className="inline-flex items-center gap-1 font-mono text-primary hover:underline"
                      >
                        {copiedCode === tr.inviteCode ? "Copied!" : "Copy Invite"}
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
