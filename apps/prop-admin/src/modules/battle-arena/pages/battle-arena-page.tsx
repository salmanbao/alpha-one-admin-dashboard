"use client";

/**
 * Battle Arena Console — Prop Firm Admin
 *
 * Allows Prop Firm operators to:
 *   1. Monitor Live Duels, Open Challenges, and Settled matches for their firm
 *   2. Configure trader-facing Battle Arena rules (Same-Challenge Mirror vs
 *      Cross-Challenge Open, durations, scoring metric, rake %, max entry cap)
 *   3. Launch Firm-Sponsored Showdown Bounties directly into the Trader Lobby
 *   4. Audit Escrow Stakes & Rake Revenue Splits (Firm vs Platform)
 *   5. Moderate Integrity Flags and Escalate Access / Cap Requests to Platform Admin
 */

import { useMemo, useState } from "react";
import {
  ARENA_CHALLENGERS_DIRECTORY,
  BATTLE_DURATION_CATALOG,
  createBattleChallenge,
  flagBattleForReview,
  resolveBattleDispute,
  settleBattleMatch,
  simulateBattleSessionTick,
  submitArenaAccessRequest,
  updateFirmArenaSettings,
  type BattleCompatibilityMode,
  type BattleDurationId,
  type BattleMatch,
  type BattleScoringMetric,
  type BattleStakeMode,
} from "@pfaas/platform-core";
import { usePlatform } from "@/lib/platform/platform-context";
import {
  useFirmArenaAccessRequests,
  usePropArenaPolicy,
  useTenantBattleEscrow,
  useTenantBattleMatches,
} from "@/lib/platform/battle-arena-hook";
import { recordAudit } from "@/lib/audit";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge } from "@/components/platform/status";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Flag,
  Lock,
  Play,
  Plus,
  Scale,
  ShieldAlert,
  Sparkles,
  Swords,
} from "lucide-react";

export function PropBattleArenaPage() {
  const { runtime, user } = usePlatform();
  const tenantId = runtime.tenant?.id ?? "tenant-alpha";
  const tenantName = runtime.tenant?.name ?? "Alpha Capital";
  const actor = user?.name ?? "Prop Firm Admin";

  const { globalPolicy, tenantConfig, effectivePolicy } = usePropArenaPolicy(
    tenantId,
    tenantName,
  );
  const matches = useTenantBattleMatches(tenantId);
  const escrowLedger = useTenantBattleEscrow(tenantId);
  const requests = useFirmArenaAccessRequests(tenantId);

  const [matchFilter, setMatchFilter] = useState<"all" | "live" | "open" | "settled">("all");
  const [inspectMatch, setInspectMatch] = useState<BattleMatch | null>(null);
  const [flagDialogMatch, setFlagDialogMatch] = useState<BattleMatch | null>(null);
  const [flagReasonDraft, setFlagReasonDraft] = useState("");

  // Rules studio controlled overrides keyed by tenantId so tenant switches stay clean
  const [rulesEdit, setRulesEdit] = useState<{
    tenantId: string;
    patch: Partial<{
      firmEnabledForTraders: boolean;
      allowSameChallenge: boolean;
      allowCrossChallenge: boolean;
      enabledDurations: BattleDurationId[];
      defaultScoringMetric: BattleScoringMetric;
      defaultRakePct: number;
      maxEntryFeeUsd: number;
      allowDirectInvites: boolean;
      featuredArenaHeadline: string;
    }>;
  } | null>(null);

  const rulesDraft = useMemo(() => {
    const patch = rulesEdit?.tenantId === tenantId ? rulesEdit.patch : {};
    return {
      firmEnabledForTraders: patch.firmEnabledForTraders ?? tenantConfig.firmEnabledForTraders,
      allowSameChallenge: patch.allowSameChallenge ?? tenantConfig.allowSameChallenge,
      allowCrossChallenge: patch.allowCrossChallenge ?? tenantConfig.allowCrossChallenge,
      enabledDurations: patch.enabledDurations ?? [...tenantConfig.enabledDurations],
      defaultScoringMetric: patch.defaultScoringMetric ?? tenantConfig.defaultScoringMetric,
      defaultRakePct: patch.defaultRakePct ?? tenantConfig.defaultRakePct,
      maxEntryFeeUsd: patch.maxEntryFeeUsd ?? tenantConfig.maxEntryFeeUsd,
      allowDirectInvites: patch.allowDirectInvites ?? tenantConfig.allowDirectInvites,
      featuredArenaHeadline: patch.featuredArenaHeadline ?? tenantConfig.featuredArenaHeadline,
    };
  }, [rulesEdit, tenantId, tenantConfig]);

  const setRulesDraft = (next: typeof rulesDraft) => {
    setRulesEdit({ tenantId, patch: next });
  };

  // Sponsored showdown form state
  const [sponsorTitle, setSponsorTitle] = useState("Weekend Prime Showdown: Any Tier");
  const [sponsorMode, setSponsorMode] = useState<BattleCompatibilityMode>("cross_challenge");
  const [sponsorDuration, setSponsorDuration] = useState<BattleDurationId>("3d_sprint");
  const [sponsorChallengerId, setSponsorChallengerId] = useState(
    ARENA_CHALLENGERS_DIRECTORY[0].traderId,
  );
  const [sponsorBonusUsd, setSponsorBonusUsd] = useState(500);
  const [sponsorBountyLabel, setSponsorBountyLabel] = useState(
    "$500 Firm Bonus + $100K Eval Reset Seat",
  );

  // Access request modal state
  const [requestOpen, setRequestOpen] = useState(false);
  const [requestCap, setRequestCap] = useState<
    "unlock_cross_challenge" | "raise_stake_cap" | "provision_module"
  >(tenantConfig.platformProvisioned ? "unlock_cross_challenge" : "provision_module");
  const [requestCapUsd, setRequestCapUsd] = useState(500);
  const [requestJustification, setRequestJustification] = useState("");

  const kpis = useMemo(() => {
    const live = matches.filter((m) => m.status === "live").length;
    const open = matches.filter((m) => m.status === "open").length;
    const flagged = matches.filter((m) => m.status === "flagged").length;
    const heldEscrow = escrowLedger
      .filter((e) => e.status === "held")
      .reduce((sum, e) => sum + e.amountUsd, 0);
    const rakeTotal = escrowLedger
      .filter((e) => e.type === "rake_collected")
      .reduce((sum, e) => sum + e.amountUsd, 0);
    const crossCount = matches.filter((m) => m.compatibilityMode === "cross_challenge").length;
    const crossShare =
      matches.length > 0 ? Math.round((crossCount / matches.length) * 100) : 0;
    return { live, open, flagged, heldEscrow, rakeTotal, crossShare };
  }, [matches, escrowLedger]);

  const filteredMatches = useMemo(() => {
    if (matchFilter === "all") return matches;
    return matches.filter((m) => m.status === matchFilter);
  }, [matches, matchFilter]);

  const flaggedMatches = useMemo(
    () => matches.filter((m) => m.status === "flagged"),
    [matches],
  );

  const handleToggleFirmEnabled = (nextEnabled: boolean) => {
    const res = updateFirmArenaSettings(
      tenantId,
      { firmEnabledForTraders: nextEnabled },
      tenantName,
    );
    if (!res.ok) {
      toast({
        title: "Cannot update Battle Arena status",
        description: res.message,
        variant: "destructive",
      });
      return;
    }
    recordAudit({
      action: nextEnabled ? "Enabled Battle Arena for traders" : "Paused Battle Arena for traders",
      entity: "battle_arena_config",
      entityId: tenantId,
      summary: `${nextEnabled ? "Enabled" : "Paused"} Battle Arena in ${tenantName} trader portal.`,
      severity: nextEnabled ? "info" : "warning",
    });
    toast({
      title: nextEnabled ? "Battle Arena live for traders" : "Battle Arena paused for traders",
      description: nextEnabled
        ? "Traders can now create and join PvP battles."
        : "Trader lobby has been paused cleanly.",
    });
  };

  const handleSaveRules = () => {
    const res = updateFirmArenaSettings(
      tenantId,
      {
        firmEnabledForTraders: rulesDraft.firmEnabledForTraders,
        allowSameChallenge: rulesDraft.allowSameChallenge,
        allowCrossChallenge: rulesDraft.allowCrossChallenge,
        enabledDurations:
          rulesDraft.enabledDurations.length > 0
            ? rulesDraft.enabledDurations
            : ["3d_sprint"],
        defaultScoringMetric: rulesDraft.defaultScoringMetric,
        defaultRakePct: Number(rulesDraft.defaultRakePct),
        maxEntryFeeUsd: Number(rulesDraft.maxEntryFeeUsd),
        allowDirectInvites: rulesDraft.allowDirectInvites,
        featuredArenaHeadline: rulesDraft.featuredArenaHeadline.trim() || tenantConfig.featuredArenaHeadline,
      },
      tenantName,
    );
    if (!res.ok) {
      toast({
        title: "Restricted by Platform Policy",
        description: res.message,
        variant: "destructive",
      });
      return;
    }
    recordAudit({
      action: "Updated Battle Arena rules",
      entity: "battle_arena_config",
      entityId: tenantId,
      summary: `Saved Same-Challenge (${res.config.allowSameChallenge}), Cross-Challenge (${res.config.allowCrossChallenge}), ${res.config.defaultRakePct}% rake, $${res.config.maxEntryFeeUsd} max entry.`,
      severity: "info",
    });
    toast({
      title: "Arena rules updated",
      description: "Changes are live in the Trader Battle Arena lobby.",
    });
  };

  const handleCreateSponsoredDuel = () => {
    const seed =
      ARENA_CHALLENGERS_DIRECTORY.find((c) => c.traderId === sponsorChallengerId) ??
      ARENA_CHALLENGERS_DIRECTORY[0];
    const modeToUse: BattleCompatibilityMode =
      sponsorMode === "cross_challenge" && !effectivePolicy.crossChallengeEnabled
        ? "same_challenge"
        : sponsorMode;

    const stakeMode: BattleStakeMode = "free_reset_bounty";
    const res = createBattleChallenge({
      tenantId,
      tenantName,
      title: sponsorTitle.trim() || `${tenantName} Sponsored Showdown`,
      compatibilityMode: modeToUse,
      durationId: sponsorDuration,
      stakeMode,
      scoringMetric: tenantConfig.defaultScoringMetric,
      entryFeeUsd: 0,
      firmBonusUsd: Math.max(0, Number(sponsorBonusUsd)),
      sponsored: true,
      bountyLabel: sponsorBountyLabel.trim() || undefined,
      challenger: {
        traderId: seed.traderId,
        traderName: seed.name,
        handle: seed.handle,
        eloRating: seed.eloRating,
        accountId: `ACC-${seed.traderId.slice(-4)}`,
        challengeTierLabel: seed.preferredTierLabel,
        accountSizeUsd: seed.accountSizeUsd,
        accountPhase: seed.accountPhase,
      },
    });
    if (!res.ok || !res.match) {
      toast({
        title: "Unable to publish sponsored showdown",
        description: res.message,
        variant: "destructive",
      });
      return;
    }
    recordAudit({
      action: "Published sponsored Battle Arena showdown",
      entity: "battle_match",
      entityId: res.match.id,
      summary: `Published ${res.match.title} ($${res.match.firmBonusUsd} bonus) into ${tenantName} lobby.`,
      severity: "info",
    });
    toast({
      title: `Sponsored showdown published (${res.match.id})`,
      description: `${res.match.title} is now open for traders to challenge.`,
    });
  };

  const handleSimulateTick = (m: BattleMatch) => {
    simulateBattleSessionTick(m.id, 0.68, 0.54);
    toast({
      title: `Session tick simulated (${m.id})`,
      description: "Live P&L and normalized battle scores refreshed.",
    });
  };

  const handleSettle = (m: BattleMatch) => {
    const settled = settleBattleMatch(m.id);
    if (settled) {
      recordAudit({
        action: "Settled Battle Arena duel",
        entity: "battle_match",
        entityId: m.id,
        summary: settled.resolutionNote ?? `Settled ${m.id}.`,
        severity: "info",
      });
      toast({
        title: `Match settled (${m.id})`,
        description: settled.resolutionNote,
      });
    }
  };

  const handleConfirmFlag = () => {
    if (!flagDialogMatch) return;
    flagBattleForReview(
      flagDialogMatch.id,
      flagReasonDraft || "Flagged by Prop Firm Admin for correlation audit.",
    );
    recordAudit({
      action: "Flagged Battle Arena match",
      entity: "battle_match",
      entityId: flagDialogMatch.id,
      summary: `Froze escrow on ${flagDialogMatch.id}: ${flagReasonDraft || "Correlation audit"}`,
      severity: "warning",
    });
    toast({
      title: `Escrow frozen on ${flagDialogMatch.id}`,
      description: "Moved to Integrity & Dispute Desk for adjudication.",
    });
    setFlagDialogMatch(null);
    setFlagReasonDraft("");
  };

  const handleResolveDispute = (
    match: BattleMatch,
    action: "void_refund" | "clear_resume" | "award_challenger" | "award_opponent",
  ) => {
    const updated = resolveBattleDispute(
      match.id,
      action,
      `Adjudicated (${action}) by ${actor} from Prop Firm Integrity Desk.`,
    );
    if (updated) {
      recordAudit({
        action: `Resolved Battle Arena dispute (${action})`,
        entity: "battle_match",
        entityId: match.id,
        summary: updated.resolutionNote ?? `Action ${action} on ${match.id}.`,
        severity: action === "void_refund" ? "warning" : "info",
      });
      toast({
        title: `Dispute resolved (${match.id})`,
        description: updated.resolutionNote,
      });
    }
  };

  const handleSubmitAccessRequest = () => {
    if (!requestJustification.trim()) {
      toast({
        title: "Justification required",
        description: "Provide a brief compliance or risk note for Platform Admin.",
        variant: "destructive",
      });
      return;
    }
    const req = submitArenaAccessRequest({
      tenantId,
      tenantName,
      requestedCapability: requestCap,
      requestedCapUsd: requestCap === "raise_stake_cap" ? requestCapUsd : undefined,
      justification: requestJustification,
      requestedBy: actor,
    });
    recordAudit({
      action: "Submitted Battle Arena capability request",
      entity: "arena_access_request",
      entityId: req.id,
      summary: `Requested ${requestCap} for ${tenantName}.`,
      severity: "info",
    });
    toast({
      title: "Request sent to Platform Admin",
      description: `${req.id} queued for Platform review.`,
    });
    setRequestOpen(false);
    setRequestJustification("");
  };

  const pendingRequestCount = requests.filter((r) => r.status === "pending").length;

  return (
    <Page>
      <PageHeader
        title="Battle Arena Studio"
        description={`Manage ${tenantName}'s 1v1 PvP trading duels across Same-Challenge Mirror and Cross-Challenge Open tiers, sponsored bounties, escrow, and integrity flags.`}
        icon={Swords}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2 rounded-lg border bg-card px-3 py-1.5">
              <Switch
                aria-label="Enable Battle Arena for Traders"
                disabled={!tenantConfig.platformProvisioned || globalPolicy.globalKillSwitch}
                checked={effectivePolicy.arenaAvailable}
                onCheckedChange={handleToggleFirmEnabled}
              />
              <span className="text-xs font-medium text-foreground">
                {effectivePolicy.arenaAvailable ? "Live for Traders" : "Paused for Traders"}
              </span>
            </div>
            <Button size="sm" variant="outline" onClick={() => setRequestOpen(true)}>
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              Request Cap / Unlock
              {pendingRequestCount > 0 ? ` (${pendingRequestCount})` : ""}
            </Button>
          </div>
        }
      />

      <PageContent>
        {/* Platform Entitlement / Lock Banner */}
        {(globalPolicy.globalKillSwitch || !tenantConfig.platformProvisioned || tenantConfig.platformLocked) && (
          <Card className="border-amber-500/40 bg-amber-50/40 dark:bg-amber-950/20">
            <CardContent className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <div>
                  <p className="text-xs font-semibold text-foreground">
                    {globalPolicy.globalKillSwitch
                      ? "Platform Maintenance Pause Active"
                      : !tenantConfig.platformProvisioned
                        ? "Module Not Provisioned by Platform Admin"
                        : "Platform Policy Restriction Active"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {globalPolicy.globalKillSwitch
                      ? "Platform Admin temporarily paused all Battle Arena lobbies across firms."
                      : !tenantConfig.platformProvisioned
                        ? "Submit an access request to Platform Admin to enable PvP Battle Arena."
                        : tenantConfig.lockReason ??
                          "Cross-Challenge Open Duels and higher stake caps require Platform Admin approval."}
                  </p>
                </div>
              </div>
              <Button size="sm" variant="outline" onClick={() => setRequestOpen(true)}>
                Request Platform Review
              </Button>
            </CardContent>
          </Card>
        )}

        {/* Top 4 KPIs */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Live PvP Duels"
            value={String(kpis.live)}
            tone="positive"
            icon={Swords}
            deltaLabel={`${kpis.open} open challenges in lobby`}
          />
          <MetricCard
            label="Held Escrow Pool"
            value={`$${kpis.heldEscrow.toLocaleString()}`}
            icon={Scale}
            deltaLabel={`$${kpis.rakeTotal.toLocaleString()} gross rake collected`}
          />
          <MetricCard
            label="Cross-Challenge Mix"
            value={`${kpis.crossShare}%`}
            icon={Sparkles}
            deltaLabel={
              effectivePolicy.crossChallengeEnabled
                ? "Cross-tier open duels enabled"
                : "Same-tier mirror duels only"
            }
          />
          <MetricCard
            label="Integrity Flags"
            value={String(kpis.flagged)}
            tone={kpis.flagged > 0 ? "warning" : "default"}
            icon={ShieldAlert}
            deltaLabel={kpis.flagged > 0 ? "Frozen escrow awaiting decision" : "All active matches clean"}
          />
        </div>

        <Tabs defaultValue="duels" className="space-y-4">
          <TabsList className="flex flex-wrap">
            <TabsTrigger value="duels">Live Duels &amp; Lobby</TabsTrigger>
            <TabsTrigger value="rules">Modes &amp; Rules Studio</TabsTrigger>
            <TabsTrigger value="sponsor">Sponsored Showdowns</TabsTrigger>
            <TabsTrigger value="escrow">Escrow &amp; Rake Ledger</TabsTrigger>
            <TabsTrigger value="integrity">
              Integrity Desk ({flaggedMatches.length})
            </TabsTrigger>
          </TabsList>

          {/* ───────── Tab 1: Live Duels & Lobby ───────── */}
          <TabsContent value="duels" className="space-y-4">
            <Card className="overflow-hidden">
              <CardHeader className="border-b bg-muted/30 px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-foreground">
                      {tenantName} Arena Matches
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Monitor live head-to-head battles, simulate session ticks, settle winners, or freeze suspicious matches.
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {(["all", "live", "open", "settled"] as const).map((tab) => (
                      <Button
                        key={tab}
                        size="sm"
                        variant={matchFilter === tab ? "default" : "outline"}
                        className="h-7 text-xs capitalize"
                        onClick={() => setMatchFilter(tab)}
                      >
                        {tab}
                      </Button>
                    ))}
                  </div>
                </div>
              </CardHeader>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b bg-muted/20 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3">Duel &amp; Tier Rule</th>
                      <th className="px-4 py-3">Challenger Side</th>
                      <th className="px-4 py-3">Opponent Side</th>
                      <th className="px-4 py-3">Escrow &amp; Stake</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {filteredMatches.map((m) => (
                      <tr key={m.id} className="transition-colors hover:bg-muted/20">
                        <td className="px-4 py-3 align-top">
                          <div className="font-semibold text-foreground">{m.title}</div>
                          <div className="mt-0.5 text-[11px] text-muted-foreground">
                            {m.id} ·{" "}
                            {m.compatibilityMode === "same_challenge"
                              ? "Same-Challenge Mirror"
                              : "Cross-Challenge Open"}{" "}
                            · {m.durationLabel}
                          </div>
                          {m.bountyLabel && (
                            <div className="mt-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                              {m.bountyLabel}
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3 align-top tabular-nums">
                          <div className="font-medium text-foreground">
                            {m.challenger.traderName}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {m.challenger.challengeTierLabel}
                          </div>
                          {m.status !== "open" && (
                            <div className="mt-0.5 font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                              {m.challenger.returnPct >= 0 ? "+" : ""}
                              {m.challenger.returnPct.toFixed(2)}% ·{" "}
                              {m.challenger.normalizedScore.toFixed(1)} pts
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3 align-top tabular-nums">
                          {m.opponent ? (
                            <>
                              <div className="font-medium text-foreground">
                                {m.opponent.traderName}
                              </div>
                              <div className="text-[11px] text-muted-foreground">
                                {m.opponent.challengeTierLabel}
                              </div>
                              <div className="mt-0.5 font-mono text-[11px] text-foreground">
                                {m.opponent.returnPct >= 0 ? "+" : ""}
                                {m.opponent.returnPct.toFixed(2)}% ·{" "}
                                {m.opponent.normalizedScore.toFixed(1)} pts
                              </div>
                            </>
                          ) : (
                            <span className="text-muted-foreground">
                              Waiting for challenger
                              {m.requiredTierLabel ? ` (${m.requiredTierLabel})` : " (Any Tier)"}
                            </span>
                          )}
                        </td>

                        <td className="px-4 py-3 align-top tabular-nums">
                          <div className="font-mono font-semibold text-foreground">
                            ${m.prizePoolUsd} pool
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {m.entryFeeUsd > 0 ? `$${m.entryFeeUsd} entry` : "Free / Firm Bounty"}
                          </div>
                        </td>

                        <td className="px-4 py-3 align-top">
                          <StatusBadge
                            tone={
                              m.status === "live"
                                ? "success"
                                : m.status === "flagged"
                                  ? "danger"
                                  : m.status === "settled"
                                    ? "muted"
                                    : "warning"
                            }
                          >
                            {m.status}
                          </StatusBadge>
                          <div className="mt-1 text-[11px] text-muted-foreground">
                            {m.timeRemainingLabel}
                          </div>
                        </td>

                        <td className="px-4 py-3 text-right align-top">
                          <div className="inline-flex flex-wrap justify-end gap-1">
                            {m.status === "live" && (
                              <>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 px-2 text-xs"
                                  onClick={() => handleSimulateTick(m)}
                                >
                                  <Play className="mr-1 h-3 w-3" />
                                  Tick
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 px-2 text-xs"
                                  onClick={() => handleSettle(m)}
                                >
                                  <CheckCircle2 className="mr-1 h-3 w-3" />
                                  Settle
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 px-2 text-xs text-destructive"
                                  onClick={() => {
                                    setFlagReasonDraft("");
                                    setFlagDialogMatch(m);
                                  }}
                                >
                                  <Flag className="h-3.5 w-3.5" />
                                </Button>
                              </>
                            )}
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2 text-xs"
                              onClick={() => setInspectMatch(m)}
                            >
                              Inspect
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </TabsContent>

          {/* ───────── Tab 2: Modes & Rules Studio ───────── */}
          <TabsContent value="rules" className="grid gap-4 lg:grid-cols-12">
            <Card className="lg:col-span-7">
              <CardHeader className="border-b bg-muted/30 px-4 py-3">
                <h2 className="text-sm font-semibold text-foreground">
                  Matchmaking Modes &amp; Duel Rules
                </h2>
                <p className="text-xs text-muted-foreground">
                  Choose whether traders duel strictly on identical challenge tiers or across any challenge tier with risk-normalized scoring.
                </p>
              </CardHeader>
              <CardContent className="space-y-4 p-4">
                <div className="flex items-center justify-between gap-4 rounded-md border p-3">
                  <div>
                    <p className="text-xs font-semibold text-foreground">
                      Same-Challenge Mirror Duels
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      $100K 2-Step vs $100K 2-Step, $200K Funded vs $200K Funded — identical rules and buying power.
                    </p>
                  </div>
                  <Switch
                    checked={rulesDraft.allowSameChallenge}
                    onCheckedChange={(v) =>
                      setRulesDraft({ ...rulesDraft, allowSameChallenge: v })
                    }
                  />
                </div>

                <div className="flex items-center justify-between gap-4 rounded-md border p-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-xs font-semibold text-foreground">
                        Cross-Challenge Open Battles
                      </p>
                      {!tenantConfig.allowCrossChallengeByPlatform && (
                        <StatusBadge tone="warning">
                          <Lock className="mr-1 h-3 w-3" />
                          Platform Locked
                        </StatusBadge>
                      )}
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Allows any challenger tier ($25K eval vs $200K funded) to battle using normalized ROI &amp; drawdown scoring.
                    </p>
                  </div>
                  <Switch
                    disabled={!tenantConfig.allowCrossChallengeByPlatform}
                    checked={rulesDraft.allowCrossChallenge}
                    onCheckedChange={(v) =>
                      setRulesDraft({ ...rulesDraft, allowCrossChallenge: v })
                    }
                  />
                </div>

                <div className="space-y-2">
                  <Label className="text-xs">Enabled Duel Windows</Label>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {BATTLE_DURATION_CATALOG.map((dur) => {
                      const checked = rulesDraft.enabledDurations.includes(dur.id);
                      return (
                        <label
                          key={dur.id}
                          className="flex cursor-pointer items-start gap-2 rounded-md border p-2.5 text-xs"
                        >
                          <Checkbox
                            checked={checked}
                            onCheckedChange={(v) => {
                              const next = v
                                ? [...rulesDraft.enabledDurations, dur.id]
                                : rulesDraft.enabledDurations.filter((d) => d !== dur.id);
                              setRulesDraft({
                                ...rulesDraft,
                                enabledDurations: next.length > 0 ? next : [dur.id],
                              });
                            }}
                          />
                          <div>
                            <div className="font-semibold text-foreground">{dur.label}</div>
                            <div className="text-[11px] text-muted-foreground">{dur.summary}</div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Scoring Formula</Label>
                    <Select
                      value={rulesDraft.defaultScoringMetric}
                      onValueChange={(v: BattleScoringMetric) =>
                        setRulesDraft({ ...rulesDraft, defaultScoringMetric: v })
                      }
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="normalized_score">Risk-Normalized Score</SelectItem>
                        <SelectItem value="net_return_pct">Net Return %</SelectItem>
                        <SelectItem value="risk_adjusted_sharpe">Sharpe Discipline</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">
                      Firm Rake % (Cap {globalPolicy.maxPlatformRakePct}%)
                    </Label>
                    <Input
                      type="number"
                      min={0}
                      max={globalPolicy.maxPlatformRakePct}
                      value={rulesDraft.defaultRakePct}
                      onChange={(e) =>
                        setRulesDraft({
                          ...rulesDraft,
                          defaultRakePct: Number(e.target.value || 0),
                        })
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">
                      Max Entry Fee (Cap ${tenantConfig.maxEntryFeeUsdCap})
                    </Label>
                    <Input
                      type="number"
                      min={0}
                      max={tenantConfig.maxEntryFeeUsdCap}
                      value={rulesDraft.maxEntryFeeUsd}
                      onChange={(e) =>
                        setRulesDraft({
                          ...rulesDraft,
                          maxEntryFeeUsd: Number(e.target.value || 0),
                        })
                      }
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">Trader Arena Hero Subheadline</Label>
                  <Input
                    value={rulesDraft.featuredArenaHeadline}
                    onChange={(e) =>
                      setRulesDraft({ ...rulesDraft, featuredArenaHeadline: e.target.value })
                    }
                  />
                </div>

                <div className="flex justify-end">
                  <Button size="sm" onClick={handleSaveRules}>
                    Save Battle Arena Rules
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card className="lg:col-span-5">
              <CardHeader className="border-b bg-muted/30 px-4 py-3">
                <h2 className="text-sm font-semibold text-foreground">
                  Effective Trader Policy Preview
                </h2>
                <p className="text-xs text-muted-foreground">
                  Live intersection of Platform Admin ceilings and your Prop Firm settings.
                </p>
              </CardHeader>
              <CardContent className="space-y-3 p-4 text-xs">
                <div className="flex items-center justify-between border-b pb-2">
                  <span className="text-muted-foreground">Trader Arena Access</span>
                  <StatusBadge tone={effectivePolicy.arenaAvailable ? "success" : "warning"}>
                    {effectivePolicy.arenaAvailable ? "Enabled" : "Unavailable"}
                  </StatusBadge>
                </div>
                <div className="flex items-center justify-between border-b pb-2">
                  <span className="text-muted-foreground">Same-Challenge Mirror</span>
                  <span className="font-semibold text-foreground">
                    {effectivePolicy.sameChallengeEnabled ? "Allowed" : "Disabled"}
                  </span>
                </div>
                <div className="flex items-center justify-between border-b pb-2">
                  <span className="text-muted-foreground">Cross-Challenge Open</span>
                  <span className="font-semibold text-foreground">
                    {effectivePolicy.crossChallengeEnabled ? "Allowed" : "Restricted"}
                  </span>
                </div>
                <div className="flex items-center justify-between border-b pb-2">
                  <span className="text-muted-foreground">Effective Max Entry</span>
                  <span className="font-mono font-semibold tabular-nums text-foreground">
                    ${effectivePolicy.effectiveMaxEntryFeeUsd}
                  </span>
                </div>
                <div className="flex items-center justify-between border-b pb-2">
                  <span className="text-muted-foreground">Platform Rev-Share Cut</span>
                  <span className="font-mono font-semibold tabular-nums text-foreground">
                    {tenantConfig.platformRevSharePct}% of {effectivePolicy.effectiveRakePct}% rake
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Anti-Wash Threshold</span>
                  <span className="font-mono text-foreground">
                    {effectivePolicy.minTradesRequired} trades · {effectivePolicy.minHoldSeconds}s hold
                  </span>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* ───────── Tab 3: Sponsored Showdown Creator ───────── */}
          <TabsContent value="sponsor">
            <Card>
              <CardHeader className="border-b bg-muted/30 px-4 py-3">
                <h2 className="text-sm font-semibold text-foreground">
                  Launch Firm-Sponsored Showdown Bounty
                </h2>
                <p className="text-xs text-muted-foreground">
                  Seed a featured 1v1 challenge directly into the Trader Battle Arena lobby with a cash bonus or free evaluation reset seat.
                </p>
              </CardHeader>
              <CardContent className="space-y-4 p-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Showdown Title</Label>
                    <Input
                      value={sponsorTitle}
                      onChange={(e) => setSponsorTitle(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">House Challenger / House Anchor</Label>
                    <Select value={sponsorChallengerId} onValueChange={setSponsorChallengerId}>
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ARENA_CHALLENGERS_DIRECTORY.map((c) => (
                          <SelectItem key={c.traderId} value={c.traderId}>
                            {c.name} ({c.preferredTierLabel} · {c.eloRating} ELO)
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Challenge Compatibility</Label>
                    <Select
                      value={sponsorMode}
                      onValueChange={(v: BattleCompatibilityMode) => setSponsorMode(v)}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="cross_challenge">
                          Cross-Challenge Open (Any Tier)
                        </SelectItem>
                        <SelectItem value="same_challenge">
                          Same-Challenge Mirror Only
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Duel Window</Label>
                    <Select
                      value={sponsorDuration}
                      onValueChange={(v: BattleDurationId) => setSponsorDuration(v)}
                    >
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {BATTLE_DURATION_CATALOG.map((d) => (
                          <SelectItem key={d.id} value={d.id}>
                            {d.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Firm Cash Bonus (USD)</Label>
                    <Input
                      type="number"
                      min={0}
                      value={sponsorBonusUsd}
                      onChange={(e) => setSponsorBonusUsd(Number(e.target.value || 0))}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">Bounty Reward Description</Label>
                  <Input
                    value={sponsorBountyLabel}
                    onChange={(e) => setSponsorBountyLabel(e.target.value)}
                  />
                </div>

                <div className="flex justify-end">
                  <Button size="sm" onClick={handleCreateSponsoredDuel}>
                    <Award className="mr-1.5 h-3.5 w-3.5" />
                    Publish to Trader Lobby
                  </Button>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* ───────── Tab 4: Escrow & Rake Ledger ───────── */}
          <TabsContent value="escrow">
            <Card className="overflow-hidden">
              <CardHeader className="border-b bg-muted/30 px-4 py-3">
                <h2 className="text-sm font-semibold text-foreground">
                  Battle Escrow &amp; Rake Ledger
                </h2>
                <p className="text-xs text-muted-foreground">
                  Live escrow locks, winner settlements, refunds, and firm/platform rake splits.
                </p>
              </CardHeader>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b bg-muted/20 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3">Entry</th>
                      <th className="px-4 py-3">Duel</th>
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3">Party</th>
                      <th className="px-4 py-3">Amount</th>
                      <th className="px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {escrowLedger.map((entry) => (
                      <tr key={entry.id} className="hover:bg-muted/20">
                        <td className="px-4 py-3 font-mono text-[11px] text-muted-foreground">
                          {entry.id}
                        </td>
                        <td className="px-4 py-3 font-mono font-medium text-foreground">
                          {entry.battleId}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium capitalize text-foreground">
                            {entry.type.replace(/_/g, " ")}
                          </div>
                          <div className="text-[11px] text-muted-foreground">{entry.note}</div>
                        </td>
                        <td className="px-4 py-3 text-foreground">{entry.traderName}</td>
                        <td className="px-4 py-3 font-mono font-semibold tabular-nums">
                          ${entry.amountUsd.toLocaleString()}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge
                            tone={
                              entry.status === "settled"
                                ? "success"
                                : entry.status === "held"
                                  ? "warning"
                                  : "muted"
                            }
                          >
                            {entry.status}
                          </StatusBadge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </TabsContent>

          {/* ───────── Tab 5: Integrity & Dispute Desk ───────── */}
          <TabsContent value="integrity" className="space-y-3">
            {flaggedMatches.length === 0 ? (
              <Card>
                <CardContent className="p-8 text-center text-xs text-muted-foreground">
                  No flagged duels awaiting Risk &amp; Integrity moderation.
                </CardContent>
              </Card>
            ) : (
              flaggedMatches.map((m) => (
                <Card key={m.id} className="border-destructive/30">
                  <CardContent className="flex flex-col gap-4 p-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <AlertTriangle className="h-4 w-4 text-destructive" />
                        <span className="text-sm font-semibold text-foreground">
                          {m.id} — {m.title}
                        </span>
                        <StatusBadge tone="danger">Escrow Frozen (${m.prizePoolUsd})</StatusBadge>
                      </div>
                      <p className="text-xs text-destructive">{m.flagReason}</p>
                      <div className="grid gap-2 pt-1 text-xs sm:grid-cols-2">
                        <div className="rounded border bg-muted/20 p-2">
                          <span className="font-semibold">{m.challenger.traderName}</span> (
                          {m.challenger.challengeTierLabel}) · {m.challenger.returnPct >= 0 ? "+" : ""}
                          {m.challenger.returnPct}% · Avg hold {m.challenger.avgHoldSeconds}s
                        </div>
                        {m.opponent && (
                          <div className="rounded border bg-muted/20 p-2">
                            <span className="font-semibold">{m.opponent.traderName}</span> (
                            {m.opponent.challengeTierLabel}) · {m.opponent.returnPct >= 0 ? "+" : ""}
                            {m.opponent.returnPct}% · Avg hold {m.opponent.avgHoldSeconds}s
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleResolveDispute(m, "void_refund")}
                      >
                        Void &amp; Refund
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleResolveDispute(m, "clear_resume")}
                      >
                        Clear &amp; Resume
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => handleResolveDispute(m, "award_challenger")}
                      >
                        Award {m.challenger.traderName.split(" ")[0]}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))
            )}
          </TabsContent>
        </Tabs>
      </PageContent>

      {/* Flag Match Dialog */}
      <Dialog open={!!flagDialogMatch} onOpenChange={(o) => !o && setFlagDialogMatch(null)}>
        <DialogContent className="sm:max-w-md">
          {flagDialogMatch && (
            <>
              <DialogHeader>
                <DialogTitle>Flag {flagDialogMatch.id} for Review</DialogTitle>
                <DialogDescription>
                  Freezes the ${flagDialogMatch.prizePoolUsd} escrow pool and routes this match to the Integrity Desk.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-2 py-2">
                <Label className="text-xs">Flag Reason</Label>
                <Textarea
                  rows={3}
                  placeholder="e.g. Opposite-side XAUUSD hedging detected between challengers..."
                  value={flagReasonDraft}
                  onChange={(e) => setFlagReasonDraft(e.target.value)}
                />
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setFlagDialogMatch(null)}>
                  Cancel
                </Button>
                <Button variant="destructive" onClick={handleConfirmFlag}>
                  Freeze Escrow &amp; Flag
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Match Quick Inspector Dialog */}
      <Dialog open={!!inspectMatch} onOpenChange={(o) => !o && setInspectMatch(null)}>
        <DialogContent className="sm:max-w-lg">
          {inspectMatch && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {inspectMatch.id} — {inspectMatch.title}
                </DialogTitle>
                <DialogDescription>
                  {inspectMatch.compatibilityMode === "same_challenge"
                    ? "Same-Challenge Mirror Duel"
                    : "Cross-Challenge Open Duel"}{" "}
                  · {inspectMatch.durationLabel}
                </DialogDescription>
              </DialogHeader>
              <div className="grid gap-3 py-2 text-xs sm:grid-cols-2">
                <div className="rounded-md border p-3">
                  <div className="font-semibold text-foreground">
                    {inspectMatch.challenger.traderName}
                  </div>
                  <div className="text-muted-foreground">
                    {inspectMatch.challenger.challengeTierLabel}
                  </div>
                  <div className="mt-2 font-mono text-sm font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {inspectMatch.challenger.normalizedScore.toFixed(1)} pts
                  </div>
                  <div className="text-muted-foreground">
                    Return {inspectMatch.challenger.returnPct}% · Max DD{" "}
                    {inspectMatch.challenger.maxDrawdownUsedPct}% · {inspectMatch.challenger.tradesCount}{" "}
                    trades
                  </div>
                </div>
                <div className="rounded-md border p-3">
                  {inspectMatch.opponent ? (
                    <>
                      <div className="font-semibold text-foreground">
                        {inspectMatch.opponent.traderName}
                      </div>
                      <div className="text-muted-foreground">
                        {inspectMatch.opponent.challengeTierLabel}
                      </div>
                      <div className="mt-2 font-mono text-sm font-bold tabular-nums text-foreground">
                        {inspectMatch.opponent.normalizedScore.toFixed(1)} pts
                      </div>
                      <div className="text-muted-foreground">
                        Return {inspectMatch.opponent.returnPct}% · Max DD{" "}
                        {inspectMatch.opponent.maxDrawdownUsedPct}% · {inspectMatch.opponent.tradesCount}{" "}
                        trades
                      </div>
                    </>
                  ) : (
                    <div className="text-muted-foreground">Open challenger slot waiting for accept.</div>
                  )}
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setInspectMatch(null)}>
                  Close
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Request Capability / Cap Increase Dialog */}
      <Dialog open={requestOpen} onOpenChange={setRequestOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Request Platform Arena Unlock</DialogTitle>
            <DialogDescription>
              Send a request to Platform Admin to provision Battle Arena, unlock Cross-Challenge battles, or increase entry fee caps.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Requested Capability</Label>
              <Select
                value={requestCap}
                onValueChange={(
                  v: "unlock_cross_challenge" | "raise_stake_cap" | "provision_module",
                ) => setRequestCap(v)}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="unlock_cross_challenge">
                    Unlock Cross-Challenge Open Duels
                  </SelectItem>
                  <SelectItem value="raise_stake_cap">Raise Max Entry Fee Cap</SelectItem>
                  <SelectItem value="provision_module">Provision Battle Arena Module</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {requestCap === "raise_stake_cap" && (
              <div className="space-y-1.5">
                <Label className="text-xs">Target Entry Fee Cap (USD)</Label>
                <Input
                  type="number"
                  min={100}
                  value={requestCapUsd}
                  onChange={(e) => setRequestCapUsd(Number(e.target.value || 100))}
                />
              </div>
            )}
            <div className="space-y-1.5">
              <Label className="text-xs">Compliance &amp; Volume Justification</Label>
              <Textarea
                rows={3}
                placeholder="Describe trader demand, risk desk controls, or compliance sign-off..."
                value={requestJustification}
                onChange={(e) => setRequestJustification(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRequestOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleSubmitAccessRequest}>Submit Request</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Page>
  );
}
