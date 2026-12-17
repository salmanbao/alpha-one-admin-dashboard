"use client";

/**
 * Battle Arena Console — Prop Firm Admin
 *
 * Allows Prop Firm operators to:
 *   1. Monitor Live Duels, Open Challenges, Flagged Matches, and Settled matches
 *   2. Configure trader-facing Battle Arena rules (Same-Challenge Mirror vs
 *      Cross-Challenge Open, durations, scoring metric, rake %, max entry cap)
 *   3. Launch Firm-Sponsored Showdown Bounties directly into the Trader Lobby
 *   4. Audit Escrow & Rake Reconciliation Splits (Firm vs Platform)
 *   5. Moderate Integrity Flags with Anti-Collusion Evidence & Mandatory-Reason Adjudication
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
import { hasPermission } from "@/lib/platform/permission-engine";
import { hashStr } from "@/lib/platform/mock-data";
import {
  useFirmArenaAccessRequests,
  usePropArenaPolicy,
  useTenantBattleEscrow,
  useTenantBattleMatches,
} from "@/lib/platform/battle-arena-hook";
import { recordAudit } from "@/lib/audit";
import { Page, PageContent, PageHeader, MetricCard } from "@/components/platform/page";
import { StatusBadge, formatCurrency } from "@/components/platform/status";
import { Badge } from "@/components/ui/badge";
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
  Fingerprint,
  Flag,
  Lock,
  Network,
  Play,
  Plus,
  Scale,
  ShieldAlert,
  Sparkles,
  Swords,
  XCircle,
} from "lucide-react";

type AdjudicationAction =
  | "void_refund"
  | "clear_resume"
  | "award_challenger"
  | "award_opponent";

interface AntiCollusionEvidence {
  ipOverlap: "Same /24 Subnet" | "Shared VPN Exit" | "Distinct Geo/ASN";
  ipRisk: "high" | "medium" | "low";
  deviceSimilarityPct: number;
  oppositeTradeOverlapPct: number;
  medianSyncDeltaMs: number;
  holdComplianceOk: boolean;
}

function buildCollusionEvidence(
  match: BattleMatch,
  minHoldSeconds: number,
): AntiCollusionEvidence {
  const seed = hashStr(`${match.id}:${match.challenger.traderId}:${match.opponent?.traderId ?? "open"}`);
  const isFlagged = match.status === "flagged";

  const ipOverlap: AntiCollusionEvidence["ipOverlap"] = isFlagged
    ? seed % 2 === 0
      ? "Same /24 Subnet"
      : "Shared VPN Exit"
    : "Distinct Geo/ASN";
  const ipRisk: AntiCollusionEvidence["ipRisk"] =
    ipOverlap === "Same /24 Subnet"
      ? "high"
      : ipOverlap === "Shared VPN Exit"
        ? "medium"
        : "low";

  const deviceSimilarityPct = isFlagged ? 74 + (seed % 23) : 6 + (seed % 18);
  const oppositeTradeOverlapPct = isFlagged ? 78 + ((seed >>> 2) % 19) : 4 + ((seed >>> 2) % 15);
  const medianSyncDeltaMs = isFlagged ? 180 + ((seed >>> 4) % 920) : 14500 + ((seed >>> 4) % 45000);
  const minObservedHold = Math.min(
    match.challenger.avgHoldSeconds || minHoldSeconds,
    match.opponent?.avgHoldSeconds || minHoldSeconds,
  );
  const holdComplianceOk = match.status === "open" ? true : minObservedHold >= minHoldSeconds;

  return {
    ipOverlap,
    ipRisk,
    deviceSimilarityPct,
    oppositeTradeOverlapPct,
    medianSyncDeltaMs,
    holdComplianceOk,
  };
}

export function PropBattleArenaPage() {
  const { runtime, user } = usePlatform();
  const tenantId = runtime.tenant?.id ?? "tenant-alpha";
  const tenantName = runtime.tenant?.name ?? "Alpha Capital";
  const currency = runtime.tenant?.currency ?? "USD";
  const actor = user?.name ?? "Prop Firm Admin";
  const fmt = (v: number) => formatCurrency(v, currency);

  const canManage = hasPermission(user, "battle_arena.manage");
  const canModerate = hasPermission(user, "battle_arena.moderate");

  const { globalPolicy, tenantConfig, effectivePolicy } = usePropArenaPolicy(
    tenantId,
    tenantName,
  );
  const matches = useTenantBattleMatches(tenantId);
  const escrowLedger = useTenantBattleEscrow(tenantId);
  const requests = useFirmArenaAccessRequests(tenantId);

  const [matchFilter, setMatchFilter] = useState<
    "all" | "live" | "open" | "flagged" | "settled"
  >("all");
  const [inspectMatch, setInspectMatch] = useState<BattleMatch | null>(null);
  const [flagDialogMatch, setFlagDialogMatch] = useState<BattleMatch | null>(null);
  const [flagReasonDraft, setFlagReasonDraft] = useState("");

  // Mandatory-audit-reason adjudication dialog (covers Integrity Desk rulings & Cancel/Refund Open Duel)
  const [adjudication, setAdjudication] = useState<{
    match: BattleMatch;
    action: AdjudicationAction;
    label: string;
    isOpenCancel?: boolean;
  } | null>(null);
  const [adjudicationReason, setAdjudicationReason] = useState("");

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
    "500 Firm Bonus + 100K Eval Reset Seat",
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

  // Escrow & Rake Reconciliation totals
  const reconciliation = useMemo(() => {
    const stakesLocked = escrowLedger
      .filter((e) => e.type === "stake_locked")
      .reduce((s, e) => s + e.amountUsd, 0);
    const heldNow = escrowLedger
      .filter((e) => e.status === "held")
      .reduce((s, e) => s + e.amountUsd, 0);
    const payoutsReleased = escrowLedger
      .filter((e) => e.type === "payout_released")
      .reduce((s, e) => s + e.amountUsd, 0);
    const refunded = escrowLedger
      .filter((e) => e.type === "escrow_refunded")
      .reduce((s, e) => s + e.amountUsd, 0);
    const grossRake = escrowLedger
      .filter((e) => e.type === "rake_collected")
      .reduce((s, e) => s + e.amountUsd, 0);
    const platformSharePct = tenantConfig.platformRevSharePct;
    const platformCut = Math.round(grossRake * (platformSharePct / 100) * 100) / 100;
    const firmNetRake = Math.round((grossRake - platformCut) * 100) / 100;
    const totalAccounted = heldNow + payoutsReleased + refunded + grossRake;
    const balanced = totalAccounted >= stakesLocked;
    return {
      stakesLocked,
      heldNow,
      payoutsReleased,
      refunded,
      grossRake,
      platformSharePct,
      platformCut,
      firmNetRake,
      balanced,
    };
  }, [escrowLedger, tenantConfig.platformRevSharePct]);

  const filteredMatches = useMemo(() => {
    if (matchFilter === "all") return matches;
    return matches.filter((m) => m.status === matchFilter);
  }, [matches, matchFilter]);

  const flaggedMatches = useMemo(
    () => matches.filter((m) => m.status === "flagged"),
    [matches],
  );

  const handleToggleFirmEnabled = (nextEnabled: boolean) => {
    if (!canManage) {
      toast({
        title: "Permission required",
        description: "Requires battle_arena.manage to toggle trader lobby availability.",
        variant: "destructive",
      });
      return;
    }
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
      module: "battle-arena",
    });
    toast({
      title: nextEnabled ? "Battle Arena live for traders" : "Battle Arena paused for traders",
      description: nextEnabled
        ? "Traders can now create and join PvP battles."
        : "Trader lobby has been paused cleanly.",
    });
  };

  const handleSaveRules = () => {
    if (!canManage) {
      toast({
        title: "Permission required",
        description: "Requires battle_arena.manage to save Arena rules.",
        variant: "destructive",
      });
      return;
    }
    if (!rulesDraft.allowSameChallenge && !rulesDraft.allowCrossChallenge) {
      toast({
        title: "At least one matchmaking mode required",
        description:
          "Enable either Same-Challenge Mirror Duels or Cross-Challenge Open Battles before saving.",
        variant: "destructive",
      });
      return;
    }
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
        featuredArenaHeadline:
          rulesDraft.featuredArenaHeadline.trim() || tenantConfig.featuredArenaHeadline,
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
    // Reset controlled draft so future tenantConfig updates stay cleanly in sync
    setRulesEdit(null);
    recordAudit({
      action: "Updated Battle Arena rules",
      entity: "battle_arena_config",
      entityId: tenantId,
      summary: `Saved Same-Challenge (${res.config.allowSameChallenge}), Cross-Challenge (${res.config.allowCrossChallenge}), ${res.config.defaultRakePct}% rake, ${fmt(res.config.maxEntryFeeUsd)} max entry.`,
      severity: "info",
      module: "battle-arena",
    });
    toast({
      title: "Arena rules updated",
      description: "Changes are live in the Trader Battle Arena lobby.",
    });
  };

  const handleCreateSponsoredDuel = () => {
    if (!canManage) {
      toast({
        title: "Permission required",
        description: "Requires battle_arena.manage to publish sponsored showdowns.",
        variant: "destructive",
      });
      return;
    }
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
      summary: `Published ${res.match.title} (${fmt(res.match.firmBonusUsd)} bonus) into ${tenantName} lobby.`,
      severity: "info",
      module: "battle-arena",
    });
    toast({
      title: `Sponsored showdown published (${res.match.id})`,
      description: `${res.match.title} is now open for traders to challenge.`,
    });
  };

  const handleSimulateTick = (m: BattleMatch) => {
    if (!canModerate) return;
    simulateBattleSessionTick(m.id, 0.68, 0.54);
    toast({
      title: `Session tick simulated (${m.id})`,
      description: "Live P&L and normalized battle scores refreshed.",
    });
  };

  const handleSettle = (m: BattleMatch) => {
    if (!canModerate) return;
    const settled = settleBattleMatch(m.id);
    if (settled) {
      recordAudit({
        action: "Settled Battle Arena duel",
        entity: "battle_match",
        entityId: m.id,
        summary: settled.resolutionNote ?? `Settled ${m.id}.`,
        severity: "info",
        module: "battle-arena",
      });
      toast({
        title: `Match settled (${m.id})`,
        description: settled.resolutionNote,
      });
    }
  };

  const handleConfirmFlag = () => {
    if (!flagDialogMatch || !canModerate) return;
    if (flagReasonDraft.trim().length < 5) {
      toast({
        title: "Flag reason required",
        description: "Enter at least 5 characters explaining the integrity trigger.",
        variant: "destructive",
      });
      return;
    }
    flagBattleForReview(flagDialogMatch.id, flagReasonDraft.trim());
    recordAudit({
      action: "Flagged Battle Arena match",
      entity: "battle_match",
      entityId: flagDialogMatch.id,
      summary: `Froze escrow on ${flagDialogMatch.id}: ${flagReasonDraft.trim()}`,
      severity: "warning",
      module: "battle-arena",
    });
    toast({
      title: `Escrow frozen on ${flagDialogMatch.id}`,
      description: "Moved to Integrity & Dispute Desk for adjudication.",
    });
    setFlagDialogMatch(null);
    setFlagReasonDraft("");
  };

  const openAdjudicationDialog = (
    match: BattleMatch,
    action: AdjudicationAction,
    label: string,
    isOpenCancel = false,
  ) => {
    if (!canModerate && !(isOpenCancel && canManage)) {
      toast({
        title: "Permission required",
        description: isOpenCancel
          ? "Requires battle_arena.manage or battle_arena.moderate."
          : "Requires battle_arena.moderate to adjudicate disputes.",
        variant: "destructive",
      });
      return;
    }
    setAdjudicationReason("");
    setAdjudication({ match, action, label, isOpenCancel });
  };

  const handleConfirmAdjudication = () => {
    if (!adjudication) return;
    const trimmed = adjudicationReason.trim();
    if (trimmed.length < 8) {
      toast({
        title: "Mandatory audit reason required",
        description: "Provide at least 8 characters documenting the adjudication rationale.",
        variant: "destructive",
      });
      return;
    }
    const { match, action, isOpenCancel } = adjudication;
    const note = `[${actor}] ${trimmed}`;
    const updated = resolveBattleDispute(match.id, action, note);
    if (updated) {
      recordAudit({
        action: isOpenCancel
          ? "Cancelled & refunded open Battle Arena duel"
          : `Resolved Battle Arena dispute (${action})`,
        entity: "battle_match",
        entityId: match.id,
        summary: `${match.id} (${action}): ${trimmed}`,
        severity: action === "void_refund" ? "warning" : "info",
        module: "battle-arena",
      });
      toast({
        title: isOpenCancel
          ? `Open duel ${match.id} cancelled & refunded`
          : `Dispute adjudicated (${match.id})`,
        description: updated.resolutionNote,
      });
    }
    setAdjudication(null);
    setAdjudicationReason("");
  };

  const handleSubmitAccessRequest = () => {
    if (!canManage) return;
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
      module: "battle-arena",
    });
    toast({
      title: "Request sent to Platform Admin",
      description: `${req.id} queued for Platform review.`,
    });
    setRequestOpen(false);
    setRequestJustification("");
  };

  const pendingRequestCount = requests.filter((r) => r.status === "pending").length;
  const bothModesDisabled =
    !rulesDraft.allowSameChallenge && !rulesDraft.allowCrossChallenge;

  const inspectEvidence = useMemo(
    () =>
      inspectMatch
        ? buildCollusionEvidence(inspectMatch, effectivePolicy.minHoldSeconds)
        : null,
    [inspectMatch, effectivePolicy.minHoldSeconds],
  );

  return (
    <Page>
      <PageHeader
        title="Battle Arena Studio"
        description={`Manage ${tenantName}'s 1v1 PvP trading duels across Same-Challenge Mirror and Cross-Challenge Open tiers, sponsored bounties, escrow reconciliation, and anti-collusion moderation.`}
        icon={Swords}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2 rounded-lg border bg-card px-3 py-1.5">
              <Switch
                aria-label="Enable Battle Arena for Traders"
                disabled={
                  !canManage ||
                  !tenantConfig.platformProvisioned ||
                  globalPolicy.globalKillSwitch
                }
                checked={effectivePolicy.arenaAvailable}
                onCheckedChange={handleToggleFirmEnabled}
              />
              <span className="text-xs font-medium text-foreground">
                {effectivePolicy.arenaAvailable ? "Live for Traders" : "Paused for Traders"}
              </span>
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={!canManage}
              onClick={() => setRequestOpen(true)}
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              Request Cap / Unlock
              {pendingRequestCount > 0 ? ` (${pendingRequestCount})` : ""}
            </Button>
          </div>
        }
      />

      <PageContent>
        {/* Role Permission Scope Notice */}
        {(!canManage || !canModerate) && (
          <Card className="border-border bg-muted/30">
            <CardContent className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs text-muted-foreground">
              <span className="flex items-center gap-2">
                <Lock className="h-3.5 w-3.5 shrink-0" />
                Permission scope active:{" "}
                <strong className="text-foreground">
                  {!canManage && !canModerate
                    ? "Read-only observer (missing battle_arena.manage & battle_arena.moderate)"
                    : !canManage
                      ? "Moderation only (configuration locked — requires battle_arena.manage)"
                      : "Configuration only (dispute adjudication locked — requires battle_arena.moderate)"}
                </strong>
              </span>
              <div className="flex items-center gap-1.5">
                <Badge variant={canManage ? "secondary" : "outline"} className="text-[10px]">
                  manage: {canManage ? "granted" : "locked"}
                </Badge>
                <Badge variant={canModerate ? "secondary" : "outline"} className="text-[10px]">
                  moderate: {canModerate ? "granted" : "locked"}
                </Badge>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Platform Entitlement / Lock Banner */}
        {(globalPolicy.globalKillSwitch ||
          !tenantConfig.platformProvisioned ||
          tenantConfig.platformLocked) && (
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
              <Button
                size="sm"
                variant="outline"
                disabled={!canManage}
                onClick={() => setRequestOpen(true)}
              >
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
            value={fmt(kpis.heldEscrow)}
            icon={Scale}
            deltaLabel={`${fmt(kpis.rakeTotal)} gross rake collected`}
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
            deltaLabel={
              kpis.flagged > 0 ? "Frozen escrow awaiting decision" : "All active matches clean"
            }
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
                      Monitor live head-to-head battles, cancel/refund open duels, settle winners, or freeze suspicious matches.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(["all", "live", "open", "flagged", "settled"] as const).map((tab) => (
                      <Button
                        key={tab}
                        size="sm"
                        variant={matchFilter === tab ? "default" : "outline"}
                        className="h-7 text-xs capitalize"
                        onClick={() => setMatchFilter(tab)}
                      >
                        {tab}
                        {tab === "flagged" && kpis.flagged > 0 ? ` (${kpis.flagged})` : ""}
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
                    {filteredMatches.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-4 py-8 text-center text-xs text-muted-foreground"
                        >
                          No {matchFilter === "all" ? "" : `${matchFilter} `}arena duels found for{" "}
                          {tenantName}.
                        </td>
                      </tr>
                    ) : (
                      filteredMatches.map((m) => (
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
                              {fmt(m.prizePoolUsd)} pool
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              {m.entryFeeUsd > 0 ? `${fmt(m.entryFeeUsd)} entry` : "Free / Firm Bounty"}
                            </div>
                          </td>

                          <td className="px-4 py-3 align-top">
                            <StatusBadge
                              tone={
                                m.status === "live"
                                  ? "success"
                                  : m.status === "flagged"
                                    ? "danger"
                                    : m.status === "settled" || m.status === "voided"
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
                                    disabled={!canModerate}
                                    onClick={() => handleSimulateTick(m)}
                                  >
                                    <Play className="mr-1 h-3 w-3" />
                                    Tick
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-7 px-2 text-xs"
                                    disabled={!canModerate}
                                    onClick={() => handleSettle(m)}
                                  >
                                    <CheckCircle2 className="mr-1 h-3 w-3" />
                                    Settle
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-7 px-2 text-xs text-destructive"
                                    disabled={!canModerate}
                                    aria-label={`Flag ${m.id} for review`}
                                    onClick={() => {
                                      setFlagReasonDraft("");
                                      setFlagDialogMatch(m);
                                    }}
                                  >
                                    <Flag className="h-3.5 w-3.5" />
                                  </Button>
                                </>
                              )}
                              {m.status === "open" && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 px-2 text-xs text-rose-700 hover:text-rose-800 dark:text-rose-400"
                                  disabled={!canManage && !canModerate}
                                  onClick={() =>
                                    openAdjudicationDialog(
                                      m,
                                      "void_refund",
                                      "Cancel & Refund Open Duel",
                                      true,
                                    )
                                  }
                                >
                                  <XCircle className="mr-1 h-3 w-3" />
                                  Cancel &amp; Refund Open Duel
                                </Button>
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
                      ))
                    )}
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
                      100K 2-Step vs 100K 2-Step, 200K Funded vs 200K Funded — identical rules and buying power.
                    </p>
                  </div>
                  <Switch
                    disabled={!canManage}
                    checked={rulesDraft.allowSameChallenge}
                    onCheckedChange={(v) => {
                      if (!v && !rulesDraft.allowCrossChallenge) {
                        toast({
                          title: "Cannot disable both modes",
                          description:
                            "Enable Cross-Challenge Open Battles before turning off Same-Challenge Mirror Duels.",
                          variant: "destructive",
                        });
                        return;
                      }
                      setRulesDraft({ ...rulesDraft, allowSameChallenge: v });
                    }}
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
                      Allows any challenger tier (25K eval vs 200K funded) to battle using normalized ROI &amp; drawdown scoring.
                    </p>
                  </div>
                  <Switch
                    disabled={!canManage || !tenantConfig.allowCrossChallengeByPlatform}
                    checked={rulesDraft.allowCrossChallenge}
                    onCheckedChange={(v) => {
                      if (!v && !rulesDraft.allowSameChallenge) {
                        toast({
                          title: "Cannot disable both modes",
                          description:
                            "At least one matchmaking mode must stay enabled for traders.",
                          variant: "destructive",
                        });
                        return;
                      }
                      setRulesDraft({ ...rulesDraft, allowCrossChallenge: v });
                    }}
                  />
                </div>

                {bothModesDisabled && (
                  <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                    At least one matchmaking mode must be enabled before saving rules.
                  </p>
                )}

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
                            disabled={!canManage}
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
                      disabled={!canManage}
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
                      disabled={!canManage}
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
                      Max Entry Fee (Cap {fmt(tenantConfig.maxEntryFeeUsdCap)})
                    </Label>
                    <Input
                      disabled={!canManage}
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
                    disabled={!canManage}
                    value={rulesDraft.featuredArenaHeadline}
                    onChange={(e) =>
                      setRulesDraft({ ...rulesDraft, featuredArenaHeadline: e.target.value })
                    }
                  />
                </div>

                <div className="flex items-center justify-end gap-2">
                  {rulesEdit !== null && (
                    <Button size="sm" variant="ghost" onClick={() => setRulesEdit(null)}>
                      Discard edits
                    </Button>
                  )}
                  <Button
                    size="sm"
                    disabled={!canManage || bothModesDisabled}
                    onClick={handleSaveRules}
                  >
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
                    {fmt(effectivePolicy.effectiveMaxEntryFeeUsd)}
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
                      disabled={!canManage}
                      value={sponsorTitle}
                      onChange={(e) => setSponsorTitle(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">House Challenger / House Anchor</Label>
                    <Select
                      disabled={!canManage}
                      value={sponsorChallengerId}
                      onValueChange={setSponsorChallengerId}
                    >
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
                      disabled={!canManage}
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
                      disabled={!canManage}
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
                    <Label className="text-xs">Firm Cash Bonus ({currency})</Label>
                    <Input
                      disabled={!canManage}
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
                    disabled={!canManage}
                    value={sponsorBountyLabel}
                    onChange={(e) => setSponsorBountyLabel(e.target.value)}
                  />
                </div>

                <div className="flex justify-end">
                  <Button size="sm" disabled={!canManage} onClick={handleCreateSponsoredDuel}>
                    <Award className="mr-1.5 h-3.5 w-3.5" />
                    Publish to Trader Lobby
                  </Button>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* ───────── Tab 4: Escrow & Rake Ledger ───────── */}
          <TabsContent value="escrow" className="space-y-4">
            {/* Escrow & Rake Reconciliation Bar */}
            <Card>
              <CardContent className="p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-foreground">
                      Escrow &amp; Rake Reconciliation Bar ({currency})
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Real-time accounting of locked stakes, held escrow, released payouts, refunds, and firm/platform rake splits.
                    </p>
                  </div>
                  <StatusBadge tone={reconciliation.balanced ? "success" : "warning"}>
                    {reconciliation.balanced ? "Ledger Reconciled" : "Check Variance"}
                  </StatusBadge>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                  <div className="rounded-md border bg-muted/20 p-2.5">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Stakes Locked</p>
                    <p className="mt-1 font-mono text-sm font-bold tabular-nums text-foreground">
                      {fmt(reconciliation.stakesLocked)}
                    </p>
                  </div>
                  <div className="rounded-md border bg-amber-500/5 border-amber-500/30 p-2.5">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Currently Held</p>
                    <p className="mt-1 font-mono text-sm font-bold tabular-nums text-amber-700 dark:text-amber-400">
                      {fmt(reconciliation.heldNow)}
                    </p>
                  </div>
                  <div className="rounded-md border bg-emerald-500/5 border-emerald-500/30 p-2.5">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Payouts Released</p>
                    <p className="mt-1 font-mono text-sm font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                      {fmt(reconciliation.payoutsReleased)}
                    </p>
                  </div>
                  <div className="rounded-md border bg-muted/20 p-2.5">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Refunds Issued</p>
                    <p className="mt-1 font-mono text-sm font-bold tabular-nums text-foreground">
                      {fmt(reconciliation.refunded)}
                    </p>
                  </div>
                  <div className="rounded-md border bg-teal-500/5 border-teal-500/30 p-2.5">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      Firm Net Rake ({100 - reconciliation.platformSharePct}%)
                    </p>
                    <p className="mt-1 font-mono text-sm font-bold tabular-nums text-teal-700 dark:text-teal-400">
                      {fmt(reconciliation.firmNetRake)}
                    </p>
                  </div>
                  <div className="rounded-md border bg-muted/20 p-2.5">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      Platform Cut ({reconciliation.platformSharePct}%)
                    </p>
                    <p className="mt-1 font-mono text-sm font-bold tabular-nums text-foreground">
                      {fmt(reconciliation.platformCut)}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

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
                          {fmt(entry.amountUsd)}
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
              flaggedMatches.map((m) => {
                const ev = buildCollusionEvidence(m, effectivePolicy.minHoldSeconds);
                return (
                  <Card key={m.id} className="border-destructive/30">
                    <CardContent className="space-y-4 p-4">
                      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <AlertTriangle className="h-4 w-4 text-destructive" />
                            <span className="text-sm font-semibold text-foreground">
                              {m.id} — {m.title}
                            </span>
                            <StatusBadge tone="danger">
                              Escrow Frozen ({fmt(m.prizePoolUsd)})
                            </StatusBadge>
                          </div>
                          <p className="text-xs text-destructive">{m.flagReason}</p>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={!canModerate}
                            onClick={() =>
                              openAdjudicationDialog(m, "void_refund", "Void & Refund Escrow")
                            }
                          >
                            Void &amp; Refund
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={!canModerate}
                            onClick={() =>
                              openAdjudicationDialog(m, "clear_resume", "Clear Flag & Resume")
                            }
                          >
                            Clear &amp; Resume
                          </Button>
                          <Button
                            size="sm"
                            disabled={!canModerate}
                            onClick={() =>
                              openAdjudicationDialog(
                                m,
                                "award_challenger",
                                `Award Challenger (${m.challenger.traderName})`,
                              )
                            }
                          >
                            Award {m.challenger.traderName.split(" ")[0]}
                          </Button>
                          {m.opponent && (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={!canModerate}
                              onClick={() =>
                                openAdjudicationDialog(
                                  m,
                                  "award_opponent",
                                  `Award Opponent (${m.opponent!.traderName})`,
                                )
                              }
                            >
                              Award Opponent ({m.opponent.traderName.split(" ")[0]})
                            </Button>
                          )}
                        </div>
                      </div>

                      {/* Competitor side comparison */}
                      <div className="grid gap-2 text-xs sm:grid-cols-2">
                        <div className="rounded border bg-muted/20 p-2.5">
                          <span className="font-semibold text-foreground">
                            {m.challenger.traderName}
                          </span>{" "}
                          ({m.challenger.challengeTierLabel}) ·{" "}
                          {m.challenger.returnPct >= 0 ? "+" : ""}
                          {m.challenger.returnPct}% · Avg hold {m.challenger.avgHoldSeconds}s
                        </div>
                        {m.opponent && (
                          <div className="rounded border bg-muted/20 p-2.5">
                            <span className="font-semibold text-foreground">
                              {m.opponent.traderName}
                            </span>{" "}
                            ({m.opponent.challengeTierLabel}) ·{" "}
                            {m.opponent.returnPct >= 0 ? "+" : ""}
                            {m.opponent.returnPct}% · Avg hold {m.opponent.avgHoldSeconds}s
                          </div>
                        )}
                      </div>

                      {/* Anti-Collusion Evidence Strip */}
                      <div className="rounded-md border border-amber-500/30 bg-amber-500/5 p-3">
                        <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                          <Fingerprint className="h-3.5 w-3.5" />
                          Anti-Collusion Telemetry Evidence
                        </p>
                        <div className="grid gap-2 text-xs sm:grid-cols-4">
                          <div className="rounded border bg-background/80 p-2">
                            <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
                              <Network className="h-3 w-3" /> IP / Network
                            </span>
                            <span className="font-semibold text-rose-600 dark:text-rose-400">
                              {ev.ipOverlap}
                            </span>
                          </div>
                          <div className="rounded border bg-background/80 p-2">
                            <span className="block text-[10px] text-muted-foreground">
                              Device Fingerprint Match
                            </span>
                            <span className="font-mono font-semibold text-rose-600 dark:text-rose-400">
                              {ev.deviceSimilarityPct}% similarity
                            </span>
                          </div>
                          <div className="rounded border bg-background/80 p-2">
                            <span className="block text-[10px] text-muted-foreground">
                              Opposite-Trade Overlap
                            </span>
                            <span className="font-mono font-semibold text-rose-600 dark:text-rose-400">
                              {ev.oppositeTradeOverlapPct}% ({ev.medianSyncDeltaMs}ms lag)
                            </span>
                          </div>
                          <div className="rounded border bg-background/80 p-2">
                            <span className="block text-[10px] text-muted-foreground">
                              Min Hold Floor ({effectivePolicy.minHoldSeconds}s)
                            </span>
                            <span
                              className={
                                ev.holdComplianceOk
                                  ? "font-semibold text-emerald-600"
                                  : "font-semibold text-rose-600"
                              }
                            >
                              {ev.holdComplianceOk ? "Compliant" : "Breached floor"}
                            </span>
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })
            )}
          </TabsContent>
        </Tabs>
      </PageContent>

      {/* Mandatory Audit-Reason Adjudication Dialog */}
      <Dialog open={!!adjudication} onOpenChange={(o) => !o && setAdjudication(null)}>
        <DialogContent className="sm:max-w-md">
          {adjudication && (
            <>
              <DialogHeader>
                <DialogTitle>{adjudication.label}</DialogTitle>
                <DialogDescription>
                  {adjudication.match.id} — {adjudication.match.title} (Escrow:{" "}
                  {fmt(adjudication.match.prizePoolUsd)}). All integrity adjudications require a written audit reason.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-2 py-2">
                <Label htmlFor="adjudication-reason" className="text-xs">
                  Mandatory Audit Reason
                </Label>
                <Textarea
                  id="adjudication-reason"
                  rows={3}
                  placeholder="Document evidence reviewed (e.g. confirmed opposite-side XAUUSD hedge within 420ms on shared /24 subnet; awarding clean opponent)..."
                  value={adjudicationReason}
                  onChange={(e) => setAdjudicationReason(e.target.value)}
                />
                <p className="text-[11px] text-muted-foreground">
                  Recorded permanently under actor <strong className="text-foreground">{actor}</strong> in the immutable Audit Trail.
                </p>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setAdjudication(null)}>
                  Cancel
                </Button>
                <Button
                  variant={adjudication.action === "void_refund" ? "destructive" : "default"}
                  disabled={adjudicationReason.trim().length < 8}
                  onClick={handleConfirmAdjudication}
                >
                  Confirm &amp; Record Ruling
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Flag Match Dialog */}
      <Dialog open={!!flagDialogMatch} onOpenChange={(o) => !o && setFlagDialogMatch(null)}>
        <DialogContent className="sm:max-w-md">
          {flagDialogMatch && (
            <>
              <DialogHeader>
                <DialogTitle>Flag {flagDialogMatch.id} for Review</DialogTitle>
                <DialogDescription>
                  Freezes the {fmt(flagDialogMatch.prizePoolUsd)} escrow pool and routes this match to the Integrity Desk.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-2 py-2">
                <Label className="text-xs">Flag Reason (Required)</Label>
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
                <Button
                  variant="destructive"
                  disabled={flagReasonDraft.trim().length < 5}
                  onClick={handleConfirmFlag}
                >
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
                  · {inspectMatch.durationLabel} · Pool {fmt(inspectMatch.prizePoolUsd)}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 py-2 text-xs">
                <div className="grid gap-3 sm:grid-cols-2">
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
                      {inspectMatch.challenger.maxDrawdownUsedPct}% ·{" "}
                      {inspectMatch.challenger.tradesCount} trades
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
                          {inspectMatch.opponent.maxDrawdownUsedPct}% ·{" "}
                          {inspectMatch.opponent.tradesCount} trades
                        </div>
                      </>
                    ) : (
                      <div className="text-muted-foreground">
                        Open challenger slot waiting for accept.
                      </div>
                    )}
                  </div>
                </div>

                {inspectEvidence && (
                  <div className="rounded-md border bg-muted/30 p-3">
                    <p className="mb-1.5 font-semibold text-foreground">
                      Anti-Collusion Check
                    </p>
                    <div className="grid grid-cols-3 gap-2 text-[11px]">
                      <div>
                        <span className="block text-muted-foreground">IP Overlap</span>
                        <span
                          className={
                            inspectEvidence.ipRisk === "high"
                              ? "font-semibold text-rose-600"
                              : inspectEvidence.ipRisk === "medium"
                                ? "font-semibold text-amber-600"
                                : "font-medium text-emerald-600"
                          }
                        >
                          {inspectEvidence.ipOverlap}
                        </span>
                      </div>
                      <div>
                        <span className="block text-muted-foreground">Device Match</span>
                        <span className="font-mono font-semibold text-foreground">
                          {inspectEvidence.deviceSimilarityPct}%
                        </span>
                      </div>
                      <div>
                        <span className="block text-muted-foreground">Opposite Trades</span>
                        <span className="font-mono font-semibold text-foreground">
                          {inspectEvidence.oppositeTradeOverlapPct}%
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {inspectMatch.resolutionNote && (
                  <div className="rounded-md border border-dashed bg-muted/20 p-2.5 text-[11px] text-muted-foreground">
                    <strong className="text-foreground">Resolution Note:</strong>{" "}
                    {inspectMatch.resolutionNote}
                  </div>
                )}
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
                <Label className="text-xs">Target Entry Fee Cap ({currency})</Label>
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
