/**
 * Battle Arena — Cross-App Governance, Matchmaking & Scoring Engine
 *
 * Implements the three-tier prop-firm PvP Battle Arena model:
 *   1. Platform Admin configures global safety guardrails (kill-switch, max
 *      stakes, rake caps, normalization formula weights) and per-tenant
 *      module provisioning (including Cross-Challenge Open Battle clearance).
 *   2. Prop Firm Admin enables Battle Arena for traders, toggles Same-Challenge
 *      vs Cross-Challenge duels, sets duration/rake/stake limits, launches
 *      firm-sponsored showdown bounties, and moderates flagged matches.
 *   3. Trader Dashboard lets traders create open/direct 1v1 battles, accept
 *      Same-Challenge mirror duels or Cross-Challenge open duels across any
 *      challenge tier, inspect live normalized battle scores, simulate live
 *      session ticks, and settle payouts.
 */

export type BattleCompatibilityMode = "same_challenge" | "cross_challenge";

export type BattleDurationId = "24h_blitz" | "3d_sprint" | "5d_showdown" | "7d_championship";

export type BattleStakeMode = "cash_escrow" | "free_reset_bounty" | "bragging_elo";

export type BattleScoringMetric = "normalized_score" | "net_return_pct" | "risk_adjusted_sharpe";

export type BattleMatchStatus =
  | "open"
  | "live"
  | "settled"
  | "flagged"
  | "voided";

export interface BattleDurationSpec {
  id: BattleDurationId;
  label: string;
  hours: number;
  summary: string;
}

export const BATTLE_DURATION_CATALOG: BattleDurationSpec[] = [
  { id: "24h_blitz", label: "24h Blitz", hours: 24, summary: "Intraday sprint · NY/London overlap" },
  { id: "3d_sprint", label: "3-Day Sprint", hours: 72, summary: "Multi-session swing & risk discipline" },
  { id: "5d_showdown", label: "5-Day Showdown", hours: 120, summary: "Full trading week consistency test" },
  { id: "7d_championship", label: "7-Day Championship", hours: 168, summary: "Extended funded-grade duel" },
];

export interface BattleNormalizationWeights {
  returnWeight: number;
  drawdownPenalty: number;
  winRateBonus: number;
}

export interface BattleArenaGlobalPolicy {
  globalKillSwitch: boolean;
  allowCrossChallengeGlobally: boolean;
  defaultMaxEntryFeeUsd: number;
  maxPlatformRakePct: number;
  minTradesRequired: number;
  minHoldSeconds: number;
  normalizationWeights: BattleNormalizationWeights;
  updatedAt: string;
}

export interface TenantBattleArenaConfig {
  tenantId: string;
  tenantName: string;
  /* Platform Admin controls */
  platformProvisioned: boolean;
  platformLocked: boolean;
  lockReason?: string;
  allowCrossChallengeByPlatform: boolean;
  maxEntryFeeUsdCap: number;
  allowedStakeModes: BattleStakeMode[];
  platformRevSharePct: number;
  updatedByPlatformAt: string;
  /* Prop Firm Admin controls */
  firmEnabledForTraders: boolean;
  allowSameChallenge: boolean;
  allowCrossChallenge: boolean;
  enabledDurations: BattleDurationId[];
  defaultScoringMetric: BattleScoringMetric;
  defaultRakePct: number;
  maxEntryFeeUsd: number;
  minAccountAgeDays: number;
  allowDirectInvites: boolean;
  featuredArenaHeadline: string;
  updatedByFirmAt: string;
}

export interface ArenaCompetitorSide {
  traderId: string;
  traderName: string;
  handle: string;
  eloRating: number;
  accountId: string;
  challengeTierLabel: string;
  accountSizeUsd: number;
  accountPhase: "phase_1" | "phase_2" | "funded";
  returnPct: number;
  dailyDrawdownUsedPct: number;
  maxDrawdownUsedPct: number;
  winRatePct: number;
  tradesCount: number;
  avgHoldSeconds: number;
  normalizedScore: number;
}

export interface BattleMatch {
  id: string;
  tenantId: string;
  tenantName: string;
  title: string;
  compatibilityMode: BattleCompatibilityMode;
  durationId: BattleDurationId;
  durationLabel: string;
  stakeMode: BattleStakeMode;
  scoringMetric: BattleScoringMetric;
  entryFeeUsd: number;
  firmBonusUsd: number;
  rakePct: number;
  prizePoolUsd: number;
  winnerPayoutUsd: number;
  bountyLabel?: string;
  status: BattleMatchStatus;
  sponsored: boolean;
  directTargetTraderId?: string;
  requiredTierLabel?: string;
  requiredAccountSizeUsd?: number;
  createdAt: string;
  startsAt: string;
  endsAt: string;
  timeRemainingLabel: string;
  challenger: ArenaCompetitorSide;
  opponent?: ArenaCompetitorSide;
  winnerTraderId?: string;
  flagReason?: string;
  resolutionNote?: string;
}

export interface BattleEscrowEntry {
  id: string;
  tenantId: string;
  battleId: string;
  type: "stake_locked" | "payout_released" | "rake_collected" | "escrow_refunded" | "firm_bounty";
  traderName: string;
  amountUsd: number;
  status: "settled" | "held" | "refunded";
  at: string;
  note: string;
}

export interface ArenaAccessRequest {
  id: string;
  tenantId: string;
  tenantName: string;
  requestedCapability: "provision_module" | "unlock_cross_challenge" | "raise_stake_cap";
  requestedCapUsd?: number;
  justification: string;
  requestedBy: string;
  requestedAt: string;
  status: "pending" | "approved" | "declined";
  decidedAt?: string;
  decidedBy?: string;
  decisionNote?: string;
}

export interface ArenaChallengerProfile {
  traderId: string;
  name: string;
  handle: string;
  eloRating: number;
  winStreak: number;
  preferredTierLabel: string;
  accountSizeUsd: number;
  accountPhase: "phase_1" | "phase_2" | "funded";
  region: string;
  avgReturnPct: number;
}

export interface EffectiveArenaPolicy {
  arenaAvailable: boolean;
  unavailableReason?: string;
  sameChallengeEnabled: boolean;
  crossChallengeEnabled: boolean;
  effectiveMaxEntryFeeUsd: number;
  effectiveRakePct: number;
  allowedStakeModes: BattleStakeMode[];
  enabledDurations: BattleDurationId[];
  allowDirectInvites: boolean;
  featuredArenaHeadline: string;
  minTradesRequired: number;
  minHoldSeconds: number;
}

export interface BattleJoinValidationResult {
  ok: boolean;
  compatibilityTag: "Same-Tier Match" | "Cross-Challenge Normalized" | "Blocked";
  reason?: string;
}

export interface BattleEscrowSummary {
  grossPoolUsd: number;
  rakeUsd: number;
  winnerPayoutUsd: number;
  platformCutUsd: number;
  firmNetRakeUsd: number;
}

export interface BattleArenaStoreState {
  globalPolicy: BattleArenaGlobalPolicy;
  tenantConfigs: Record<string, TenantBattleArenaConfig>;
  matches: BattleMatch[];
  escrowLedger: BattleEscrowEntry[];
  accessRequests: ArenaAccessRequest[];
}

export const BATTLE_ARENA_STORAGE_KEY = "pfaas:battle-arena:v1";
export const BATTLE_ARENA_EVENT = "pfaas:battle-arena-updated";

export const ARENA_CHALLENGERS_DIRECTORY: ArenaChallengerProfile[] = [
  {
    traderId: "TRD-8812",
    name: "Marcus Chen",
    handle: "@mchen_fx",
    eloRating: 1840,
    winStreak: 4,
    preferredTierLabel: "$100K 2-Step Evaluation",
    accountSizeUsd: 100000,
    accountPhase: "phase_1",
    region: "APAC",
    avgReturnPct: 4.85,
  },
  {
    traderId: "TRD-7403",
    name: "Elena Vance",
    handle: "@evance_macro",
    eloRating: 1795,
    winStreak: 2,
    preferredTierLabel: "$50K 1-Step Express",
    accountSizeUsd: 50000,
    accountPhase: "phase_1",
    region: "EMEA",
    avgReturnPct: 4.12,
  },
  {
    traderId: "TRD-6190",
    name: "Soren Lindqvist",
    handle: "@nordic_flow",
    eloRating: 1810,
    winStreak: 3,
    preferredTierLabel: "$200K Prime Funded",
    accountSizeUsd: 200000,
    accountPhase: "funded",
    region: "EMEA",
    avgReturnPct: 3.92,
  },
  {
    traderId: "TRD-5501",
    name: "Kenji Sato",
    handle: "@ksato_scalp",
    eloRating: 1720,
    winStreak: 1,
    preferredTierLabel: "$25K 2-Step Standard",
    accountSizeUsd: 25000,
    accountPhase: "phase_2",
    region: "APAC",
    avgReturnPct: 5.4,
  },
  {
    traderId: "TRD-9044",
    name: "Camila Duarte",
    handle: "@cduarte_gold",
    eloRating: 1765,
    winStreak: 2,
    preferredTierLabel: "$100K 2-Step Evaluation",
    accountSizeUsd: 100000,
    accountPhase: "phase_2",
    region: "LATAM",
    avgReturnPct: 4.35,
  },
];

/* ------------------------------------------------------------------ */
/* Pure Math, Scoring & Governance Rules                              */
/* ------------------------------------------------------------------ */

export function computeNormalizedBattleScore(
  input: {
    returnPct: number;
    maxDrawdownUsedPct: number;
    winRatePct: number;
  },
  weights: BattleNormalizationWeights = {
    returnWeight: 10,
    drawdownPenalty: 3,
    winRateBonus: 0.15,
  },
): number {
  const raw =
    input.returnPct * weights.returnWeight -
    Math.max(0, input.maxDrawdownUsedPct) * weights.drawdownPenalty +
    Math.max(0, Math.min(100, input.winRatePct)) * weights.winRateBonus;
  return Number(raw.toFixed(1));
}

export function computeBattleEscrowSettlement(params: {
  entryFeeUsd: number;
  firmBonusUsd?: number;
  rakePct: number;
  platformRevSharePct?: number;
  participantsCount?: number;
}): BattleEscrowSummary {
  const entrants = Math.max(1, params.participantsCount ?? 2);
  const feePool = Math.max(0, params.entryFeeUsd) * entrants;
  const bonus = Math.max(0, params.firmBonusUsd ?? 0);
  const grossPoolUsd = Number((feePool + bonus).toFixed(2));
  const clampedRakePct = Math.max(0, Math.min(25, params.rakePct));
  const rakeUsd = Number(((feePool * clampedRakePct) / 100).toFixed(2));
  const winnerPayoutUsd = Number(Math.max(0, grossPoolUsd - rakeUsd).toFixed(2));
  const platformSharePct = Math.max(0, Math.min(100, params.platformRevSharePct ?? 25));
  const platformCutUsd = Number(((rakeUsd * platformSharePct) / 100).toFixed(2));
  const firmNetRakeUsd = Number((rakeUsd - platformCutUsd).toFixed(2));
  return {
    grossPoolUsd,
    rakeUsd,
    winnerPayoutUsd,
    platformCutUsd,
    firmNetRakeUsd,
  };
}

export function resolveEffectiveArenaPolicy(
  globalPolicy: BattleArenaGlobalPolicy,
  tenantConfig: TenantBattleArenaConfig,
): EffectiveArenaPolicy {
  if (globalPolicy.globalKillSwitch) {
    return {
      arenaAvailable: false,
      unavailableReason: "Platform Admin has paused all Battle Arena matches for maintenance.",
      sameChallengeEnabled: false,
      crossChallengeEnabled: false,
      effectiveMaxEntryFeeUsd: 0,
      effectiveRakePct: 0,
      allowedStakeModes: [],
      enabledDurations: [],
      allowDirectInvites: false,
      featuredArenaHeadline: tenantConfig.featuredArenaHeadline,
      minTradesRequired: globalPolicy.minTradesRequired,
      minHoldSeconds: globalPolicy.minHoldSeconds,
    };
  }
  if (!tenantConfig.platformProvisioned) {
    return {
      arenaAvailable: false,
      unavailableReason: "Battle Arena is not provisioned for this prop firm by Platform Admin.",
      sameChallengeEnabled: false,
      crossChallengeEnabled: false,
      effectiveMaxEntryFeeUsd: 0,
      effectiveRakePct: 0,
      allowedStakeModes: [],
      enabledDurations: [],
      allowDirectInvites: false,
      featuredArenaHeadline: tenantConfig.featuredArenaHeadline,
      minTradesRequired: globalPolicy.minTradesRequired,
      minHoldSeconds: globalPolicy.minHoldSeconds,
    };
  }
  if (!tenantConfig.firmEnabledForTraders) {
    return {
      arenaAvailable: false,
      unavailableReason: "Prop Firm Admin has temporarily paused trader Battle Arena registration.",
      sameChallengeEnabled: false,
      crossChallengeEnabled: false,
      effectiveMaxEntryFeeUsd: 0,
      effectiveRakePct: 0,
      allowedStakeModes: [],
      enabledDurations: [],
      allowDirectInvites: false,
      featuredArenaHeadline: tenantConfig.featuredArenaHeadline,
      minTradesRequired: globalPolicy.minTradesRequired,
      minHoldSeconds: globalPolicy.minHoldSeconds,
    };
  }

  const crossChallengeEnabled =
    globalPolicy.allowCrossChallengeGlobally &&
    tenantConfig.allowCrossChallengeByPlatform &&
    tenantConfig.allowCrossChallenge;

  const sameChallengeEnabled = tenantConfig.allowSameChallenge;

  return {
    arenaAvailable: sameChallengeEnabled || crossChallengeEnabled,
    unavailableReason:
      sameChallengeEnabled || crossChallengeEnabled
        ? undefined
        : "No duel modes are currently enabled by Prop Firm Admin.",
    sameChallengeEnabled,
    crossChallengeEnabled,
    effectiveMaxEntryFeeUsd: Math.min(
      globalPolicy.defaultMaxEntryFeeUsd,
      tenantConfig.maxEntryFeeUsdCap,
      tenantConfig.maxEntryFeeUsd,
    ),
    effectiveRakePct: Math.min(globalPolicy.maxPlatformRakePct, tenantConfig.defaultRakePct),
    allowedStakeModes: tenantConfig.allowedStakeModes,
    enabledDurations: tenantConfig.enabledDurations,
    allowDirectInvites: tenantConfig.allowDirectInvites,
    featuredArenaHeadline: tenantConfig.featuredArenaHeadline,
    minTradesRequired: globalPolicy.minTradesRequired,
    minHoldSeconds: globalPolicy.minHoldSeconds,
  };
}

export function validateBattleJoin(params: {
  match: BattleMatch;
  policy: EffectiveArenaPolicy;
  joinerTraderId: string;
  joinerAccount: {
    id: string;
    status: string;
    programName: string;
    startingBalance: number;
    phase: string;
  };
}): BattleJoinValidationResult {
  const { match, policy, joinerTraderId, joinerAccount } = params;
  if (!policy.arenaAvailable) {
    return {
      ok: false,
      compatibilityTag: "Blocked",
      reason: policy.unavailableReason ?? "Battle Arena is currently unavailable.",
    };
  }
  if (match.status !== "open") {
    return {
      ok: false,
      compatibilityTag: "Blocked",
      reason: `This duel is already ${match.status}.`,
    };
  }
  if (match.challenger.traderId === joinerTraderId) {
    return {
      ok: false,
      compatibilityTag: "Blocked",
      reason: "You cannot accept your own battle challenge.",
    };
  }
  if (match.directTargetTraderId && match.directTargetTraderId !== joinerTraderId) {
    return {
      ok: false,
      compatibilityTag: "Blocked",
      reason: "This private duel invitation is reserved for a specific opponent.",
    };
  }
  if (joinerAccount.status !== "active" || joinerAccount.phase === "breached" || joinerAccount.phase === "locked") {
    return {
      ok: false,
      compatibilityTag: "Blocked",
      reason: `Account ${joinerAccount.id} is ${joinerAccount.status}. Select an active challenge or funded account.`,
    };
  }

  if (match.compatibilityMode === "same_challenge") {
    if (!policy.sameChallengeEnabled) {
      return {
        ok: false,
        compatibilityTag: "Blocked",
        reason: "Same-Challenge mirror duels are disabled by firm rules.",
      };
    }
    const reqSize = match.requiredAccountSizeUsd ?? match.challenger.accountSizeUsd;
    const reqTier = (match.requiredTierLabel ?? match.challenger.challengeTierLabel).toLowerCase();
    const joinerTier = joinerAccount.programName.toLowerCase();
    const sameSize = joinerAccount.startingBalance === reqSize;
    const sameModelHint =
      reqTier.includes("funded")
        ? joinerAccount.phase === "funded"
        : joinerTier.includes("2-step") === reqTier.includes("2-step");

    if (!sameSize || !sameModelHint) {
      return {
        ok: false,
        compatibilityTag: "Blocked",
        reason: `Requires ${match.challenger.challengeTierLabel} ($${(reqSize / 1000).toFixed(0)}K). Your ${joinerAccount.id} is ${joinerAccount.programName} ($${(joinerAccount.startingBalance / 1000).toFixed(0)}K).`,
      };
    }
    return {
      ok: true,
      compatibilityTag: "Same-Tier Match",
    };
  }

  // Cross-Challenge Open Battle
  if (!policy.crossChallengeEnabled) {
    return {
      ok: false,
      compatibilityTag: "Blocked",
      reason: "Cross-Challenge Open Battles are restricted by Platform or Firm policy.",
    };
  }
  return {
    ok: true,
    compatibilityTag: "Cross-Challenge Normalized",
  };
}

/* ------------------------------------------------------------------ */
/* Seed Builder                                                       */
/* ------------------------------------------------------------------ */

function buildDefaultState(): BattleArenaStoreState {
  const weights: BattleNormalizationWeights = {
    returnWeight: 10,
    drawdownPenalty: 3,
    winRateBonus: 0.15,
  };

  const globalPolicy: BattleArenaGlobalPolicy = {
    globalKillSwitch: false,
    allowCrossChallengeGlobally: true,
    defaultMaxEntryFeeUsd: 500,
    maxPlatformRakePct: 12,
    minTradesRequired: 3,
    minHoldSeconds: 90,
    normalizationWeights: weights,
    updatedAt: "2026-12-07T08:00:00Z",
  };

  const tenantConfigs: Record<string, TenantBattleArenaConfig> = {
    "tenant-alpha": {
      tenantId: "tenant-alpha",
      tenantName: "Alpha Capital",
      platformProvisioned: true,
      platformLocked: false,
      allowCrossChallengeByPlatform: true,
      maxEntryFeeUsdCap: 500,
      allowedStakeModes: ["cash_escrow", "free_reset_bounty", "bragging_elo"],
      platformRevSharePct: 25,
      updatedByPlatformAt: "2026-12-06T14:20:00Z",
      firmEnabledForTraders: true,
      allowSameChallenge: true,
      allowCrossChallenge: true,
      enabledDurations: ["24h_blitz", "3d_sprint", "5d_showdown", "7d_championship"],
      defaultScoringMetric: "normalized_score",
      defaultRakePct: 10,
      maxEntryFeeUsd: 250,
      minAccountAgeDays: 0,
      allowDirectInvites: true,
      featuredArenaHeadline: "Any Challenge Tier. Head-to-Head Normalized ROI.",
      updatedByFirmAt: "2026-12-07T09:15:00Z",
    },
    "tenant-beta": {
      tenantId: "tenant-beta",
      tenantName: "Beta Trading",
      platformProvisioned: true,
      platformLocked: false,
      allowCrossChallengeByPlatform: true,
      maxEntryFeeUsdCap: 250,
      allowedStakeModes: ["cash_escrow", "free_reset_bounty", "bragging_elo"],
      platformRevSharePct: 30,
      updatedByPlatformAt: "2026-12-05T11:00:00Z",
      firmEnabledForTraders: true,
      allowSameChallenge: true,
      allowCrossChallenge: true,
      enabledDurations: ["24h_blitz", "3d_sprint", "5d_showdown"],
      defaultScoringMetric: "normalized_score",
      defaultRakePct: 10,
      maxEntryFeeUsd: 200,
      minAccountAgeDays: 1,
      allowDirectInvites: true,
      featuredArenaHeadline: "Beta Express PvP Pit — Same-Tier & Open Duels",
      updatedByFirmAt: "2026-12-06T16:45:00Z",
    },
    "tenant-gamma": {
      tenantId: "tenant-gamma",
      tenantName: "Gamma Futures",
      platformProvisioned: true,
      platformLocked: true,
      lockReason: "Cash escrow and cross-challenge capped pending Q4 compliance sign-off.",
      allowCrossChallengeByPlatform: false,
      maxEntryFeeUsdCap: 100,
      allowedStakeModes: ["free_reset_bounty", "bragging_elo"],
      platformRevSharePct: 20,
      updatedByPlatformAt: "2026-12-04T15:10:00Z",
      firmEnabledForTraders: true,
      allowSameChallenge: true,
      allowCrossChallenge: false,
      enabledDurations: ["3d_sprint", "5d_showdown"],
      defaultScoringMetric: "net_return_pct",
      defaultRakePct: 8,
      maxEntryFeeUsd: 100,
      minAccountAgeDays: 3,
      allowDirectInvites: false,
      featuredArenaHeadline: "Gamma Same-Tier Quant Duels",
      updatedByFirmAt: "2026-12-05T08:00:00Z",
    },
  };

  const makeSide = (
    partial: Omit<ArenaCompetitorSide, "normalizedScore">,
  ): ArenaCompetitorSide => ({
    ...partial,
    normalizedScore: computeNormalizedBattleScore(partial, weights),
  });

  const matches: BattleMatch[] = [
    {
      id: "BTL-4820",
      tenantId: "tenant-alpha",
      tenantName: "Alpha Capital",
      title: "Cross-Tier NY Session Showdown",
      compatibilityMode: "cross_challenge",
      durationId: "3d_sprint",
      durationLabel: "3-Day Sprint",
      stakeMode: "cash_escrow",
      scoringMetric: "normalized_score",
      entryFeeUsd: 100,
      firmBonusUsd: 0,
      rakePct: 10,
      prizePoolUsd: 200,
      winnerPayoutUsd: 180,
      status: "live",
      sponsored: false,
      createdAt: "2026-12-06T13:00:00Z",
      startsAt: "2026-12-06T13:30:00Z",
      endsAt: "2026-12-09T13:30:00Z",
      timeRemainingLabel: "1d 14h left",
      challenger: makeSide({
        traderId: "TRD-40821",
        traderName: "Alex Rivera",
        handle: "@arivera_fx",
        eloRating: 1742,
        accountId: "ACC-90210",
        challengeTierLabel: "$200K Prime Funded",
        accountSizeUsd: 200000,
        accountPhase: "funded",
        returnPct: 3.45,
        dailyDrawdownUsedPct: 12,
        maxDrawdownUsedPct: 1.15,
        winRatePct: 68,
        tradesCount: 7,
        avgHoldSeconds: 3840,
      }),
      opponent: makeSide({
        traderId: "TRD-7403",
        traderName: "Elena Vance",
        handle: "@evance_macro",
        eloRating: 1795,
        accountId: "ACC-51904",
        challengeTierLabel: "$50K 1-Step Express",
        accountSizeUsd: 50000,
        accountPhase: "phase_1",
        returnPct: 3.18,
        dailyDrawdownUsedPct: 18,
        maxDrawdownUsedPct: 1.85,
        winRatePct: 62,
        tradesCount: 9,
        avgHoldSeconds: 2940,
      }),
    },
    {
      id: "BTL-4825",
      tenantId: "tenant-alpha",
      tenantName: "Alpha Capital",
      title: "$100K 2-Step London Open Mirror",
      compatibilityMode: "same_challenge",
      durationId: "24h_blitz",
      durationLabel: "24h Blitz",
      stakeMode: "cash_escrow",
      scoringMetric: "normalized_score",
      entryFeeUsd: 75,
      firmBonusUsd: 0,
      rakePct: 10,
      prizePoolUsd: 150,
      winnerPayoutUsd: 135,
      status: "open",
      sponsored: false,
      requiredTierLabel: "$100K 2-Step Evaluation",
      requiredAccountSizeUsd: 100000,
      createdAt: "2026-12-07T18:20:00Z",
      startsAt: "Upon Accept",
      endsAt: "24h after start",
      timeRemainingLabel: "24h window",
      challenger: makeSide({
        traderId: "TRD-8812",
        traderName: "Marcus Chen",
        handle: "@mchen_fx",
        eloRating: 1840,
        accountId: "ACC-81209",
        challengeTierLabel: "$100K 2-Step Evaluation",
        accountSizeUsd: 100000,
        accountPhase: "phase_1",
        returnPct: 0,
        dailyDrawdownUsedPct: 0,
        maxDrawdownUsedPct: 0,
        winRatePct: 66,
        tradesCount: 0,
        avgHoldSeconds: 0,
      }),
    },
    {
      id: "BTL-4828",
      tenantId: "tenant-alpha",
      tenantName: "Alpha Capital",
      title: "Prime Funded $200K Mirror + Reset Bounty",
      compatibilityMode: "same_challenge",
      durationId: "5d_showdown",
      durationLabel: "5-Day Showdown",
      stakeMode: "free_reset_bounty",
      scoringMetric: "normalized_score",
      entryFeeUsd: 0,
      firmBonusUsd: 250,
      rakePct: 0,
      prizePoolUsd: 250,
      winnerPayoutUsd: 250,
      bountyLabel: "Free $100K Reset Voucher + $250 Bonus",
      status: "open",
      sponsored: false,
      requiredTierLabel: "$200K Prime Funded",
      requiredAccountSizeUsd: 200000,
      createdAt: "2026-12-07T19:10:00Z",
      startsAt: "Upon Accept",
      endsAt: "5 days after start",
      timeRemainingLabel: "5-day window",
      challenger: makeSide({
        traderId: "TRD-6190",
        traderName: "Soren Lindqvist",
        handle: "@nordic_flow",
        eloRating: 1810,
        accountId: "ACC-90455",
        challengeTierLabel: "$200K Prime Funded",
        accountSizeUsd: 200000,
        accountPhase: "funded",
        returnPct: 0,
        dailyDrawdownUsedPct: 0,
        maxDrawdownUsedPct: 0,
        winRatePct: 64,
        tradesCount: 0,
        avgHoldSeconds: 0,
      }),
    },
    {
      id: "BTL-4831",
      tenantId: "tenant-alpha",
      tenantName: "Alpha Capital",
      title: "Open Any-Challenge Cross-Tier Clash",
      compatibilityMode: "cross_challenge",
      durationId: "3d_sprint",
      durationLabel: "3-Day Sprint",
      stakeMode: "cash_escrow",
      scoringMetric: "normalized_score",
      entryFeeUsd: 50,
      firmBonusUsd: 0,
      rakePct: 10,
      prizePoolUsd: 100,
      winnerPayoutUsd: 90,
      status: "open",
      sponsored: false,
      createdAt: "2026-12-07T20:05:00Z",
      startsAt: "Upon Accept",
      endsAt: "72h after start",
      timeRemainingLabel: "72h window",
      challenger: makeSide({
        traderId: "TRD-5501",
        traderName: "Kenji Sato",
        handle: "@ksato_scalp",
        eloRating: 1720,
        accountId: "ACC-25811",
        challengeTierLabel: "$25K 2-Step Standard",
        accountSizeUsd: 25000,
        accountPhase: "phase_2",
        returnPct: 0,
        dailyDrawdownUsedPct: 0,
        maxDrawdownUsedPct: 0,
        winRatePct: 61,
        tradesCount: 0,
        avgHoldSeconds: 0,
      }),
    },
    {
      id: "BTL-4834",
      tenantId: "tenant-alpha",
      tenantName: "Alpha Capital",
      title: "Alpha Desk Sponsored: Any-Challenge Gauntlet",
      compatibilityMode: "cross_challenge",
      durationId: "7d_championship",
      durationLabel: "7-Day Championship",
      stakeMode: "free_reset_bounty",
      scoringMetric: "normalized_score",
      entryFeeUsd: 0,
      firmBonusUsd: 500,
      rakePct: 0,
      prizePoolUsd: 500,
      winnerPayoutUsd: 500,
      bountyLabel: "$500 Cash Bonus + $50K Eval Seat",
      status: "open",
      sponsored: true,
      createdAt: "2026-12-07T21:00:00Z",
      startsAt: "Upon Accept",
      endsAt: "7 days after start",
      timeRemainingLabel: "7-day window",
      challenger: makeSide({
        traderId: "TRD-9044",
        traderName: "Camila Duarte",
        handle: "@cduarte_gold",
        eloRating: 1765,
        accountId: "ACC-10984",
        challengeTierLabel: "$100K 2-Step Evaluation",
        accountSizeUsd: 100000,
        accountPhase: "phase_2",
        returnPct: 0,
        dailyDrawdownUsedPct: 0,
        maxDrawdownUsedPct: 0,
        winRatePct: 63,
        tradesCount: 0,
        avgHoldSeconds: 0,
      }),
    },
    {
      id: "BTL-4812",
      tenantId: "tenant-alpha",
      tenantName: "Alpha Capital",
      title: "NY Gold Scalping Escrow Duel",
      compatibilityMode: "cross_challenge",
      durationId: "24h_blitz",
      durationLabel: "24h Blitz",
      stakeMode: "cash_escrow",
      scoringMetric: "normalized_score",
      entryFeeUsd: 150,
      firmBonusUsd: 0,
      rakePct: 10,
      prizePoolUsd: 300,
      winnerPayoutUsd: 270,
      status: "flagged",
      sponsored: false,
      flagReason: "Sub-60s tick hold overlap & opposite-side XAUUSD hedge correlation (94% match).",
      createdAt: "2026-12-05T14:00:00Z",
      startsAt: "2026-12-05T14:15:00Z",
      endsAt: "2026-12-06T14:15:00Z",
      timeRemainingLabel: "Escrow frozen",
      challenger: makeSide({
        traderId: "TRD-3091",
        traderName: "Dario Rossi",
        handle: "@drossi_gold",
        eloRating: 1680,
        accountId: "ACC-44102",
        challengeTierLabel: "$50K 1-Step Express",
        accountSizeUsd: 50000,
        accountPhase: "phase_1",
        returnPct: 6.8,
        dailyDrawdownUsedPct: 45,
        maxDrawdownUsedPct: 3.4,
        winRatePct: 78,
        tradesCount: 14,
        avgHoldSeconds: 41,
      }),
      opponent: makeSide({
        traderId: "TRD-3099",
        traderName: "Nadia Kovač",
        handle: "@nkovac_eu",
        eloRating: 1690,
        accountId: "ACC-44890",
        challengeTierLabel: "$100K 2-Step Evaluation",
        accountSizeUsd: 100000,
        accountPhase: "phase_1",
        returnPct: -2.9,
        dailyDrawdownUsedPct: 58,
        maxDrawdownUsedPct: 3.8,
        winRatePct: 29,
        tradesCount: 14,
        avgHoldSeconds: 43,
      }),
    },
    {
      id: "BTL-4790",
      tenantId: "tenant-alpha",
      tenantName: "Alpha Capital",
      title: "Cross-Tier EURUSD Discipline Clash",
      compatibilityMode: "cross_challenge",
      durationId: "3d_sprint",
      durationLabel: "3-Day Sprint",
      stakeMode: "cash_escrow",
      scoringMetric: "normalized_score",
      entryFeeUsd: 100,
      firmBonusUsd: 0,
      rakePct: 10,
      prizePoolUsd: 200,
      winnerPayoutUsd: 180,
      status: "settled",
      sponsored: false,
      winnerTraderId: "TRD-40821",
      resolutionNote: "Alex Rivera won on Normalized Score (49.7 vs 26.9) with 0.9% max DD.",
      createdAt: "2026-11-28T09:00:00Z",
      startsAt: "2026-11-28T09:15:00Z",
      endsAt: "2026-12-01T09:15:00Z",
      timeRemainingLabel: "Settled",
      challenger: makeSide({
        traderId: "TRD-40821",
        traderName: "Alex Rivera",
        handle: "@arivera_fx",
        eloRating: 1720,
        accountId: "ACC-88412",
        challengeTierLabel: "$100K 2-Step Evaluation",
        accountSizeUsd: 100000,
        accountPhase: "phase_2",
        returnPct: 4.2,
        dailyDrawdownUsedPct: 9,
        maxDrawdownUsedPct: 0.9,
        winRatePct: 69,
        tradesCount: 8,
        avgHoldSeconds: 4120,
      }),
      opponent: makeSide({
        traderId: "TRD-8812",
        traderName: "Marcus Chen",
        handle: "@mchen_fx",
        eloRating: 1848,
        accountId: "ACC-81209",
        challengeTierLabel: "$200K Prime Funded",
        accountSizeUsd: 200000,
        accountPhase: "funded",
        returnPct: 2.5,
        dailyDrawdownUsedPct: 24,
        maxDrawdownUsedPct: 2.2,
        winRatePct: 56,
        tradesCount: 11,
        avgHoldSeconds: 2650,
      }),
    },
    {
      id: "BTL-4762",
      tenantId: "tenant-alpha",
      tenantName: "Alpha Capital",
      title: "Same-Challenge $100K Blitz",
      compatibilityMode: "same_challenge",
      durationId: "24h_blitz",
      durationLabel: "24h Blitz",
      stakeMode: "bragging_elo",
      scoringMetric: "normalized_score",
      entryFeeUsd: 0,
      firmBonusUsd: 0,
      rakePct: 0,
      prizePoolUsd: 0,
      winnerPayoutUsd: 0,
      bountyLabel: "+28 Arena ELO Ranked Match",
      status: "settled",
      sponsored: false,
      winnerTraderId: "TRD-9044",
      resolutionNote: "Camila Duarte led +3.10% net return across 5 XAUUSD tickets.",
      createdAt: "2026-11-22T12:00:00Z",
      startsAt: "2026-11-22T12:20:00Z",
      endsAt: "2026-11-23T12:20:00Z",
      timeRemainingLabel: "Settled",
      challenger: makeSide({
        traderId: "TRD-40821",
        traderName: "Alex Rivera",
        handle: "@arivera_fx",
        eloRating: 1732,
        accountId: "ACC-88412",
        challengeTierLabel: "$100K 2-Step Evaluation",
        accountSizeUsd: 100000,
        accountPhase: "phase_2",
        returnPct: -0.6,
        dailyDrawdownUsedPct: 14,
        maxDrawdownUsedPct: 1.4,
        winRatePct: 40,
        tradesCount: 5,
        avgHoldSeconds: 1920,
      }),
      opponent: makeSide({
        traderId: "TRD-9044",
        traderName: "Camila Duarte",
        handle: "@cduarte_gold",
        eloRating: 1751,
        accountId: "ACC-10984",
        challengeTierLabel: "$100K 2-Step Evaluation",
        accountSizeUsd: 100000,
        accountPhase: "phase_2",
        returnPct: 3.1,
        dailyDrawdownUsedPct: 11,
        maxDrawdownUsedPct: 1.1,
        winRatePct: 72,
        tradesCount: 5,
        avgHoldSeconds: 3200,
      }),
    },
    {
      id: "BTL-9104",
      tenantId: "tenant-beta",
      tenantName: "Beta Trading",
      title: "Beta Cross-Tier Tokyo Session Duel",
      compatibilityMode: "cross_challenge",
      durationId: "24h_blitz",
      durationLabel: "24h Blitz",
      stakeMode: "cash_escrow",
      scoringMetric: "normalized_score",
      entryFeeUsd: 120,
      firmBonusUsd: 0,
      rakePct: 10,
      prizePoolUsd: 240,
      winnerPayoutUsd: 216,
      status: "live",
      sponsored: false,
      createdAt: "2026-12-07T01:00:00Z",
      startsAt: "2026-12-07T01:15:00Z",
      endsAt: "2026-12-08T01:15:00Z",
      timeRemainingLabel: "6h 20m left",
      challenger: makeSide({
        traderId: "TRD-BT-11",
        traderName: "Liam O'Connor",
        handle: "@liam_fx",
        eloRating: 1804,
        accountId: "ACC-BT-50K",
        challengeTierLabel: "$50K Rapid Challenge",
        accountSizeUsd: 50000,
        accountPhase: "phase_1",
        returnPct: 2.9,
        dailyDrawdownUsedPct: 16,
        maxDrawdownUsedPct: 1.2,
        winRatePct: 65,
        tradesCount: 6,
        avgHoldSeconds: 2710,
      }),
      opponent: makeSide({
        traderId: "TRD-BT-29",
        traderName: "Tariq Al-Mansoor",
        handle: "@tariq_indices",
        eloRating: 1788,
        accountId: "ACC-BT-100K",
        challengeTierLabel: "$100K Pro Funded",
        accountSizeUsd: 100000,
        accountPhase: "funded",
        returnPct: 2.4,
        dailyDrawdownUsedPct: 19,
        maxDrawdownUsedPct: 1.5,
        winRatePct: 60,
        tradesCount: 5,
        avgHoldSeconds: 3100,
      }),
    },
  ];

  const escrowLedger: BattleEscrowEntry[] = [
    {
      id: "ESC-301",
      tenantId: "tenant-alpha",
      battleId: "BTL-4820",
      type: "stake_locked",
      traderName: "Alex Rivera & Elena Vance",
      amountUsd: 200,
      status: "held",
      at: "2026-12-06T13:30:00Z",
      note: "$100 entry per side held in Arena escrow until 3-Day Sprint closes.",
    },
    {
      id: "ESC-302",
      tenantId: "tenant-alpha",
      battleId: "BTL-4812",
      type: "stake_locked",
      traderName: "Dario Rossi & Nadia Kovač",
      amountUsd: 300,
      status: "held",
      at: "2026-12-05T14:15:00Z",
      note: "Frozen pending Risk & Integrity Desk review of mirror hedge flag.",
    },
    {
      id: "ESC-303",
      tenantId: "tenant-alpha",
      battleId: "BTL-4790",
      type: "payout_released",
      traderName: "Alex Rivera",
      amountUsd: 180,
      status: "settled",
      at: "2026-12-01T09:16:00Z",
      note: "Winner payout released from $200 gross pool after 10% Arena rake.",
    },
    {
      id: "ESC-304",
      tenantId: "tenant-alpha",
      battleId: "BTL-4790",
      type: "rake_collected",
      traderName: "Alpha Capital / PFaaS",
      amountUsd: 20,
      status: "settled",
      at: "2026-12-01T09:16:00Z",
      note: "10% arena rake ($15 firm net · $5 platform rev-share).",
    },
  ];

  const accessRequests: ArenaAccessRequest[] = [
    {
      id: "AREQ-201",
      tenantId: "tenant-gamma",
      tenantName: "Gamma Futures",
      requestedCapability: "unlock_cross_challenge",
      requestedCapUsd: 250,
      justification:
        "Gamma Futures completed Q4 Risk Compliance sign-off and requests Cross-Challenge normalized battles plus a $250 cash escrow cap.",
      requestedBy: "Ops Director (Gamma Futures)",
      requestedAt: "2026-12-07T10:15:00Z",
      status: "pending",
    },
  ];

  return {
    globalPolicy,
    tenantConfigs,
    matches,
    escrowLedger,
    accessRequests,
  };
}

/* ------------------------------------------------------------------ */
/* Browser Storage + Reactive Subscription Layer                      */
/* ------------------------------------------------------------------ */

let memoryState: BattleArenaStoreState | null = null;
let storeVersion = 0;
const listeners = new Set<() => void>();
let storageBound = false;

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function readState(): BattleArenaStoreState {
  if (typeof window === "undefined") {
    if (!memoryState) memoryState = buildDefaultState();
    return memoryState;
  }

  if (!storageBound) {
    storageBound = true;
    window.addEventListener("storage", (e) => {
      if (e.key === BATTLE_ARENA_STORAGE_KEY) {
        memoryState = null;
        storeVersion += 1;
        for (const l of listeners) l();
      }
    });
  }

  if (memoryState) return memoryState;

  try {
    const raw = window.localStorage.getItem(BATTLE_ARENA_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as BattleArenaStoreState;
      if (parsed && parsed.globalPolicy && parsed.tenantConfigs && Array.isArray(parsed.matches)) {
        memoryState = parsed;
        return memoryState;
      }
    }
  } catch {
    // ignore corrupted localStorage and reseed cleanly
  }

  memoryState = buildDefaultState();
  persistState(memoryState);
  return memoryState;
}

function persistState(next: BattleArenaStoreState) {
  memoryState = next;
  storeVersion += 1;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(BATTLE_ARENA_STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(BATTLE_ARENA_EVENT));
    } catch {
      // ignore storage quota errors
    }
  }
  for (const l of listeners) l();
}

export function subscribeBattleArena(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getBattleArenaVersion(): number {
  return storeVersion;
}

export function getBattleArenaSnapshot(): BattleArenaStoreState {
  return readState();
}

export function resetBattleArenaStore() {
  const fresh = buildDefaultState();
  persistState(fresh);
  return fresh;
}

export function ensureTenantArenaConfig(
  state: BattleArenaStoreState,
  tenantId: string,
  tenantName?: string,
): TenantBattleArenaConfig {
  if (state.tenantConfigs[tenantId]) {
    return state.tenantConfigs[tenantId];
  }
  const fallback: TenantBattleArenaConfig = {
    tenantId,
    tenantName: tenantName ?? tenantId,
    platformProvisioned: false,
    platformLocked: false,
    allowCrossChallengeByPlatform: false,
    maxEntryFeeUsdCap: 250,
    allowedStakeModes: ["free_reset_bounty", "bragging_elo"],
    platformRevSharePct: 25,
    updatedByPlatformAt: new Date().toISOString(),
    firmEnabledForTraders: false,
    allowSameChallenge: true,
    allowCrossChallenge: false,
    enabledDurations: ["24h_blitz", "3d_sprint"],
    defaultScoringMetric: "normalized_score",
    defaultRakePct: 10,
    maxEntryFeeUsd: 100,
    minAccountAgeDays: 0,
    allowDirectInvites: true,
    featuredArenaHeadline: `${tenantName ?? tenantId} Head-to-Head Trading Arena`,
    updatedByFirmAt: new Date().toISOString(),
  };
  return fallback;
}

/* ------------------------------------------------------------------ */
/* Tier 1 — Platform Admin Mutations                                  */
/* ------------------------------------------------------------------ */

export function updatePlatformArenaGlobalPolicy(
  patch: Partial<BattleArenaGlobalPolicy>,
): BattleArenaGlobalPolicy {
  const cur = clone(readState());
  const nextPolicy: BattleArenaGlobalPolicy = {
    ...cur.globalPolicy,
    ...patch,
    normalizationWeights: patch.normalizationWeights
      ? { ...cur.globalPolicy.normalizationWeights, ...patch.normalizationWeights }
      : cur.globalPolicy.normalizationWeights,
    updatedAt: new Date().toISOString(),
  };
  cur.globalPolicy = nextPolicy;
  persistState(cur);
  return nextPolicy;
}

export function updatePlatformTenantArenaConfig(
  tenantId: string,
  patch: Partial<TenantBattleArenaConfig>,
  tenantName?: string,
): TenantBattleArenaConfig {
  const cur = clone(readState());
  const existing = ensureTenantArenaConfig(cur, tenantId, tenantName);
  const next: TenantBattleArenaConfig = {
    ...existing,
    ...patch,
    updatedByPlatformAt: new Date().toISOString(),
  };
  if (!next.platformProvisioned) {
    next.firmEnabledForTraders = false;
  }
  if (!next.allowCrossChallengeByPlatform) {
    next.allowCrossChallenge = false;
  }
  if (next.maxEntryFeeUsd > next.maxEntryFeeUsdCap) {
    next.maxEntryFeeUsd = next.maxEntryFeeUsdCap;
  }
  cur.tenantConfigs[tenantId] = next;
  persistState(cur);
  return next;
}

export function decideArenaAccessRequest(
  requestId: string,
  decision: "approved" | "declined",
  decidedBy: string,
  decisionNote?: string,
): ArenaAccessRequest | null {
  const cur = clone(readState());
  const idx = cur.accessRequests.findIndex((r) => r.id === requestId);
  if (idx === -1) return null;
  const req = cur.accessRequests[idx];
  req.status = decision;
  req.decidedAt = new Date().toISOString();
  req.decidedBy = decidedBy;
  req.decisionNote = decisionNote;

  if (decision === "approved") {
    const cfg = ensureTenantArenaConfig(cur, req.tenantId, req.tenantName);
    cfg.platformProvisioned = true;
    cfg.platformLocked = false;
    cfg.lockReason = undefined;
    if (req.requestedCapability === "unlock_cross_challenge") {
      cfg.allowCrossChallengeByPlatform = true;
      cfg.allowCrossChallenge = true;
      if (!cfg.allowedStakeModes.includes("cash_escrow")) {
        cfg.allowedStakeModes = ["cash_escrow", ...cfg.allowedStakeModes];
      }
    }
    if (req.requestedCapUsd && req.requestedCapUsd > cfg.maxEntryFeeUsdCap) {
      cfg.maxEntryFeeUsdCap = req.requestedCapUsd;
    }
    cfg.updatedByPlatformAt = new Date().toISOString();
    cur.tenantConfigs[req.tenantId] = cfg;
  }

  persistState(cur);
  return req;
}

/* ------------------------------------------------------------------ */
/* Tier 2 — Prop Firm Admin Mutations                                 */
/* ------------------------------------------------------------------ */

export function updateFirmArenaSettings(
  tenantId: string,
  patch: Partial<
    Pick<
      TenantBattleArenaConfig,
      | "firmEnabledForTraders"
      | "allowSameChallenge"
      | "allowCrossChallenge"
      | "enabledDurations"
      | "defaultScoringMetric"
      | "defaultRakePct"
      | "maxEntryFeeUsd"
      | "minAccountAgeDays"
      | "allowDirectInvites"
      | "featuredArenaHeadline"
    >
  >,
  tenantName?: string,
): { ok: boolean; config: TenantBattleArenaConfig; message?: string } {
  const cur = clone(readState());
  const cfg = ensureTenantArenaConfig(cur, tenantId, tenantName);

  if (!cfg.platformProvisioned) {
    return {
      ok: false,
      config: cfg,
      message: "Battle Arena must be provisioned by Platform Admin first.",
    };
  }
  if (cfg.platformLocked && patch.allowCrossChallenge === true && !cfg.allowCrossChallengeByPlatform) {
    return {
      ok: false,
      config: cfg,
      message: cfg.lockReason ?? "Cross-Challenge battles are locked by Platform Admin.",
    };
  }

  const nextRake =
    patch.defaultRakePct !== undefined
      ? Math.max(0, Math.min(cur.globalPolicy.maxPlatformRakePct, patch.defaultRakePct))
      : cfg.defaultRakePct;
  const nextMaxEntry =
    patch.maxEntryFeeUsd !== undefined
      ? Math.max(0, Math.min(cfg.maxEntryFeeUsdCap, cur.globalPolicy.defaultMaxEntryFeeUsd, patch.maxEntryFeeUsd))
      : cfg.maxEntryFeeUsd;

  const next: TenantBattleArenaConfig = {
    ...cfg,
    ...patch,
    allowCrossChallenge:
      patch.allowCrossChallenge !== undefined
        ? patch.allowCrossChallenge && cfg.allowCrossChallengeByPlatform
        : cfg.allowCrossChallenge,
    defaultRakePct: nextRake,
    maxEntryFeeUsd: nextMaxEntry,
    updatedByFirmAt: new Date().toISOString(),
  };

  cur.tenantConfigs[tenantId] = next;
  persistState(cur);
  return { ok: true, config: next };
}

export function submitArenaAccessRequest(input: {
  tenantId: string;
  tenantName: string;
  requestedCapability: ArenaAccessRequest["requestedCapability"];
  requestedCapUsd?: number;
  justification: string;
  requestedBy: string;
}): ArenaAccessRequest {
  const cur = clone(readState());
  const req: ArenaAccessRequest = {
    id: `AREQ-${Math.floor(200 + Math.random() * 799)}`,
    tenantId: input.tenantId,
    tenantName: input.tenantName,
    requestedCapability: input.requestedCapability,
    requestedCapUsd: input.requestedCapUsd,
    justification: input.justification.trim(),
    requestedBy: input.requestedBy,
    requestedAt: new Date().toISOString(),
    status: "pending",
  };
  cur.accessRequests = [req, ...cur.accessRequests];
  persistState(cur);
  return req;
}

/* ------------------------------------------------------------------ */
/* Tier 3 & Shared — Match Creation, Acceptance, Tick & Settlement    */
/* ------------------------------------------------------------------ */

export function createBattleChallenge(input: {
  tenantId: string;
  tenantName?: string;
  title: string;
  compatibilityMode: BattleCompatibilityMode;
  durationId: BattleDurationId;
  stakeMode: BattleStakeMode;
  scoringMetric: BattleScoringMetric;
  entryFeeUsd: number;
  firmBonusUsd?: number;
  sponsored?: boolean;
  bountyLabel?: string;
  directTargetTraderId?: string;
  challenger: {
    traderId: string;
    traderName: string;
    handle: string;
    eloRating: number;
    accountId: string;
    challengeTierLabel: string;
    accountSizeUsd: number;
    accountPhase: "phase_1" | "phase_2" | "funded";
  };
}): { ok: boolean; match?: BattleMatch; message?: string } {
  const cur = clone(readState());
  const cfg = ensureTenantArenaConfig(cur, input.tenantId, input.tenantName);
  const policy = resolveEffectiveArenaPolicy(cur.globalPolicy, cfg);

  if (!policy.arenaAvailable && !input.sponsored) {
    return { ok: false, message: policy.unavailableReason ?? "Battle Arena is unavailable." };
  }
  if (input.compatibilityMode === "cross_challenge" && !policy.crossChallengeEnabled) {
    return {
      ok: false,
      message: "Cross-Challenge Open Battles are not enabled for this firm.",
    };
  }
  if (input.compatibilityMode === "same_challenge" && !policy.sameChallengeEnabled) {
    return {
      ok: false,
      message: "Same-Challenge Mirror Duels are not enabled for this firm.",
    };
  }

  const fee = input.stakeMode === "cash_escrow" ? Math.max(0, input.entryFeeUsd) : 0;
  if (!input.sponsored && fee > policy.effectiveMaxEntryFeeUsd) {
    return {
      ok: false,
      message: `Entry fee exceeds firm/platform cap of $${policy.effectiveMaxEntryFeeUsd}.`,
    };
  }

  const dur =
    BATTLE_DURATION_CATALOG.find((d) => d.id === input.durationId) ?? BATTLE_DURATION_CATALOG[1];
  const rakePct = input.stakeMode === "cash_escrow" ? policy.effectiveRakePct : 0;
  const escrow = computeBattleEscrowSettlement({
    entryFeeUsd: fee,
    firmBonusUsd: input.firmBonusUsd ?? 0,
    rakePct,
    platformRevSharePct: cfg.platformRevSharePct,
  });

  const nextIdNum =
    cur.matches.reduce((m, item) => {
      const n = Number(item.id.replace(/\D/g, ""));
      return Number.isFinite(n) ? Math.max(m, n) : m;
    }, 4834) + 1;
  const battleId = `BTL-${nextIdNum}`;

  const challengerSide: ArenaCompetitorSide = {
    ...input.challenger,
    returnPct: 0,
    dailyDrawdownUsedPct: 0,
    maxDrawdownUsedPct: 0,
    winRatePct: 60,
    tradesCount: 0,
    avgHoldSeconds: 0,
    normalizedScore: computeNormalizedBattleScore(
      { returnPct: 0, maxDrawdownUsedPct: 0, winRatePct: 60 },
      cur.globalPolicy.normalizationWeights,
    ),
  };

  const match: BattleMatch = {
    id: battleId,
    tenantId: input.tenantId,
    tenantName: cfg.tenantName,
    title: input.title.trim() || `${dur.label} ${input.compatibilityMode === "same_challenge" ? "Mirror Duel" : "Cross-Tier Clash"}`,
    compatibilityMode: input.compatibilityMode,
    durationId: dur.id,
    durationLabel: dur.label,
    stakeMode: input.stakeMode,
    scoringMetric: input.scoringMetric,
    entryFeeUsd: fee,
    firmBonusUsd: input.firmBonusUsd ?? 0,
    rakePct,
    prizePoolUsd: escrow.grossPoolUsd,
    winnerPayoutUsd: escrow.winnerPayoutUsd,
    bountyLabel:
      input.bountyLabel ??
      (input.stakeMode === "free_reset_bounty"
        ? "Free Challenge Reset Voucher"
        : input.stakeMode === "bragging_elo"
          ? "+25 Arena ELO Ranked Match"
          : undefined),
    status: "open",
    sponsored: Boolean(input.sponsored),
    directTargetTraderId: input.directTargetTraderId,
    requiredTierLabel:
      input.compatibilityMode === "same_challenge" ? input.challenger.challengeTierLabel : undefined,
    requiredAccountSizeUsd:
      input.compatibilityMode === "same_challenge" ? input.challenger.accountSizeUsd : undefined,
    createdAt: new Date().toISOString(),
    startsAt: "Upon Accept",
    endsAt: `${dur.hours}h after start`,
    timeRemainingLabel: `${dur.label} window`,
    challenger: challengerSide,
  };

  cur.matches = [match, ...cur.matches];

  if (fee > 0) {
    cur.escrowLedger = [
      {
        id: `ESC-${Math.floor(400 + Math.random() * 599)}`,
        tenantId: input.tenantId,
        battleId,
        type: "stake_locked",
        traderName: input.challenger.traderName,
        amountUsd: fee,
        status: "held",
        at: new Date().toISOString(),
        note: `Challenger entry stake locked for ${battleId}.`,
      },
      ...cur.escrowLedger,
    ];
  } else if ((input.firmBonusUsd ?? 0) > 0) {
    cur.escrowLedger = [
      {
        id: `ESC-${Math.floor(400 + Math.random() * 599)}`,
        tenantId: input.tenantId,
        battleId,
        type: "firm_bounty",
        traderName: cfg.tenantName,
        amountUsd: input.firmBonusUsd ?? 0,
        status: "held",
        at: new Date().toISOString(),
        note: `Firm-sponsored prize bounty committed for ${battleId}.`,
      },
      ...cur.escrowLedger,
    ];
  }

  persistState(cur);
  return { ok: true, match };
}

export function acceptBattleChallenge(input: {
  battleId: string;
  joiner: {
    traderId: string;
    traderName: string;
    handle: string;
    eloRating: number;
    accountId: string;
    challengeTierLabel: string;
    accountSizeUsd: number;
    accountPhase: "phase_1" | "phase_2" | "funded";
    accountStatus: string;
  };
}): { ok: boolean; match?: BattleMatch; message?: string } {
  const cur = clone(readState());
  const idx = cur.matches.findIndex((m) => m.id === input.battleId);
  if (idx === -1) return { ok: false, message: "Battle match not found." };
  const match = cur.matches[idx];
  const cfg = ensureTenantArenaConfig(cur, match.tenantId, match.tenantName);
  const policy = resolveEffectiveArenaPolicy(cur.globalPolicy, cfg);

  const check = validateBattleJoin({
    match,
    policy,
    joinerTraderId: input.joiner.traderId,
    joinerAccount: {
      id: input.joiner.accountId,
      status: input.joiner.accountStatus,
      programName: input.joiner.challengeTierLabel,
      startingBalance: input.joiner.accountSizeUsd,
      phase: input.joiner.accountPhase,
    },
  });

  if (!check.ok) {
    return { ok: false, message: check.reason };
  }

  const weights = cur.globalPolicy.normalizationWeights;
  const now = new Date();
  const dur = BATTLE_DURATION_CATALOG.find((d) => d.id === match.durationId) ?? BATTLE_DURATION_CATALOG[1];
  const ends = new Date(now.getTime() + dur.hours * 3600 * 1000);

  // Give both sides fresh realistic opening session telemetry so the live duel HUD pops immediately
  match.challenger = {
    ...match.challenger,
    returnPct: 0.45,
    dailyDrawdownUsedPct: 4,
    maxDrawdownUsedPct: 0.35,
    winRatePct: 64,
    tradesCount: 2,
    avgHoldSeconds: 1850,
    normalizedScore: computeNormalizedBattleScore(
      { returnPct: 0.45, maxDrawdownUsedPct: 0.35, winRatePct: 64 },
      weights,
    ),
  };

  match.opponent = {
    traderId: input.joiner.traderId,
    traderName: input.joiner.traderName,
    handle: input.joiner.handle,
    eloRating: input.joiner.eloRating,
    accountId: input.joiner.accountId,
    challengeTierLabel: input.joiner.challengeTierLabel,
    accountSizeUsd: input.joiner.accountSizeUsd,
    accountPhase: input.joiner.accountPhase,
    returnPct: 0.62,
    dailyDrawdownUsedPct: 5,
    maxDrawdownUsedPct: 0.28,
    winRatePct: 67,
    tradesCount: 2,
    avgHoldSeconds: 2140,
    normalizedScore: computeNormalizedBattleScore(
      { returnPct: 0.62, maxDrawdownUsedPct: 0.28, winRatePct: 67 },
      weights,
    ),
  };

  match.status = "live";
  match.startsAt = now.toISOString();
  match.endsAt = ends.toISOString();
  match.timeRemainingLabel = `${dur.hours}h left`;

  if (match.entryFeeUsd > 0) {
    cur.escrowLedger = [
      {
        id: `ESC-${Math.floor(400 + Math.random() * 599)}`,
        tenantId: match.tenantId,
        battleId: match.id,
        type: "stake_locked",
        traderName: input.joiner.traderName,
        amountUsd: match.entryFeeUsd,
        status: "held",
        at: now.toISOString(),
        note: `Opponent entry stake locked for ${match.id} (${check.compatibilityTag}).`,
      },
      ...cur.escrowLedger,
    ];
  }

  cur.matches[idx] = match;
  persistState(cur);
  return { ok: true, match };
}

export function simulateBattleSessionTick(
  battleId: string,
  challengerDeltaPct = 0.72,
  opponentDeltaPct = 0.48,
): BattleMatch | null {
  const cur = clone(readState());
  const idx = cur.matches.findIndex((m) => m.id === battleId);
  if (idx === -1) return null;
  const match = cur.matches[idx];
  if (match.status !== "live" || !match.opponent) return match;

  const weights = cur.globalPolicy.normalizationWeights;
  const nextChallengerReturn = Number((match.challenger.returnPct + challengerDeltaPct).toFixed(2));
  const nextOpponentReturn = Number((match.opponent.returnPct + opponentDeltaPct).toFixed(2));

  const nextChallengerDd = Number(
    Math.max(0.2, match.challenger.maxDrawdownUsedPct + (challengerDeltaPct < 0 ? Math.abs(challengerDeltaPct) : 0.12)).toFixed(2),
  );
  const nextOpponentDd = Number(
    Math.max(0.2, match.opponent.maxDrawdownUsedPct + (opponentDeltaPct < 0 ? Math.abs(opponentDeltaPct) : 0.18)).toFixed(2),
  );

  match.challenger = {
    ...match.challenger,
    returnPct: nextChallengerReturn,
    maxDrawdownUsedPct: nextChallengerDd,
    dailyDrawdownUsedPct: Math.min(95, Math.round(nextChallengerDd * 8)),
    tradesCount: match.challenger.tradesCount + 2,
    winRatePct: Math.min(88, match.challenger.winRatePct + (challengerDeltaPct >= 0 ? 2 : -3)),
    normalizedScore: computeNormalizedBattleScore(
      {
        returnPct: nextChallengerReturn,
        maxDrawdownUsedPct: nextChallengerDd,
        winRatePct: match.challenger.winRatePct + (challengerDeltaPct >= 0 ? 2 : -3),
      },
      weights,
    ),
  };

  match.opponent = {
    ...match.opponent,
    returnPct: nextOpponentReturn,
    maxDrawdownUsedPct: nextOpponentDd,
    dailyDrawdownUsedPct: Math.min(95, Math.round(nextOpponentDd * 8)),
    tradesCount: match.opponent.tradesCount + 2,
    winRatePct: Math.min(88, match.opponent.winRatePct + (opponentDeltaPct >= 0 ? 1 : -3)),
    normalizedScore: computeNormalizedBattleScore(
      {
        returnPct: nextOpponentReturn,
        maxDrawdownUsedPct: nextOpponentDd,
        winRatePct: match.opponent.winRatePct + (opponentDeltaPct >= 0 ? 1 : -3),
      },
      weights,
    ),
  };

  cur.matches[idx] = match;
  persistState(cur);
  return match;
}

export function settleBattleMatch(
  battleId: string,
  forcedWinnerTraderId?: string,
  note?: string,
): BattleMatch | null {
  const cur = clone(readState());
  const idx = cur.matches.findIndex((m) => m.id === battleId);
  if (idx === -1) return null;
  const match = cur.matches[idx];
  if (!match.opponent) return match;

  const cfg = ensureTenantArenaConfig(cur, match.tenantId, match.tenantName);
  const challengerWins =
    forcedWinnerTraderId !== undefined
      ? forcedWinnerTraderId === match.challenger.traderId
      : match.scoringMetric === "net_return_pct"
        ? match.challenger.returnPct >= match.opponent.returnPct
        : match.challenger.normalizedScore >= match.opponent.normalizedScore;

  const winner = challengerWins ? match.challenger : match.opponent;
  const loser = challengerWins ? match.opponent : match.challenger;

  match.status = "settled";
  match.winnerTraderId = winner.traderId;
  match.timeRemainingLabel = "Settled";
  match.resolutionNote =
    note ??
    `${winner.traderName} defeated ${loser.traderName} (${winner.normalizedScore.toFixed(1)} vs ${loser.normalizedScore.toFixed(1)} normalized score).`;

  const escrow = computeBattleEscrowSettlement({
    entryFeeUsd: match.entryFeeUsd,
    firmBonusUsd: match.firmBonusUsd,
    rakePct: match.rakePct,
    platformRevSharePct: cfg.platformRevSharePct,
  });

  if (escrow.winnerPayoutUsd > 0) {
    cur.escrowLedger = [
      {
        id: `ESC-${Math.floor(400 + Math.random() * 599)}`,
        tenantId: match.tenantId,
        battleId: match.id,
        type: "payout_released",
        traderName: winner.traderName,
        amountUsd: escrow.winnerPayoutUsd,
        status: "settled",
        at: new Date().toISOString(),
        note: `Duel settlement payout released to ${winner.traderName}.`,
      },
      ...(escrow.rakeUsd > 0
        ? [
            {
              id: `ESC-${Math.floor(400 + Math.random() * 599)}`,
              tenantId: match.tenantId,
              battleId: match.id,
              type: "rake_collected" as const,
              traderName: `${cfg.tenantName} / PFaaS`,
              amountUsd: escrow.rakeUsd,
              status: "settled" as const,
              at: new Date().toISOString(),
              note: `${match.rakePct}% rake ($${escrow.firmNetRakeUsd.toFixed(2)} firm · $${escrow.platformCutUsd.toFixed(2)} platform).`,
            },
          ]
        : []),
      ...cur.escrowLedger,
    ];
  }

  cur.matches[idx] = match;
  persistState(cur);
  return match;
}

export function flagBattleForReview(battleId: string, reason: string): BattleMatch | null {
  const cur = clone(readState());
  const idx = cur.matches.findIndex((m) => m.id === battleId);
  if (idx === -1) return null;
  const match = cur.matches[idx];
  match.status = "flagged";
  match.flagReason = reason.trim() || "Escalated by Risk & Integrity monitor.";
  match.timeRemainingLabel = "Escrow frozen";
  cur.matches[idx] = match;
  persistState(cur);
  return match;
}

export function resolveBattleDispute(
  battleId: string,
  action: "void_refund" | "clear_resume" | "award_challenger" | "award_opponent",
  note: string,
): BattleMatch | null {
  const cur = clone(readState());
  const idx = cur.matches.findIndex((m) => m.id === battleId);
  if (idx === -1) return null;
  const match = cur.matches[idx];

  if (action === "void_refund") {
    match.status = "voided";
    match.timeRemainingLabel = "Voided";
    match.resolutionNote = note || "Match voided and escrow refunded to both participants.";
    if (match.prizePoolUsd > 0) {
      cur.escrowLedger = [
        {
          id: `ESC-${Math.floor(400 + Math.random() * 599)}`,
          tenantId: match.tenantId,
          battleId: match.id,
          type: "escrow_refunded",
          traderName: match.opponent
            ? `${match.challenger.traderName} & ${match.opponent.traderName}`
            : match.challenger.traderName,
          amountUsd: match.prizePoolUsd,
          status: "refunded",
          at: new Date().toISOString(),
          note: match.resolutionNote,
        },
        ...cur.escrowLedger,
      ];
    }
    cur.matches[idx] = match;
    persistState(cur);
    return match;
  }

  if (action === "clear_resume") {
    match.status = match.opponent ? "live" : "open";
    match.flagReason = undefined;
    match.timeRemainingLabel = match.opponent ? "Resumed" : "Open lobby";
    match.resolutionNote = note || "Cleared after Risk Desk inspection.";
    cur.matches[idx] = match;
    persistState(cur);
    return match;
  }

  // award_challenger or award_opponent
  const winnerId =
    action === "award_challenger"
      ? match.challenger.traderId
      : match.opponent?.traderId ?? match.challenger.traderId;
  cur.matches[idx] = match;
  persistState(cur);
  return settleBattleMatch(battleId, winnerId, note || "Forfeit ruling applied by Integrity Desk.");
}
