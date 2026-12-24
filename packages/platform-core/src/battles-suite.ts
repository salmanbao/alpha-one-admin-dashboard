/**
 * Bynix Battles — Complete Modular Competitive Trading Engine
 *
 * Shared cross-app domain model, pure competitive/risk/scoring math, and
 * reactive localStorage + CustomEvent store connecting:
 *   1. Platform Super Admin (`apps/platform-admin`): global baselines, per-firm
 *      modular & sub-module provisioning, access request approvals, integrity desk.
 *   2. Prop Firm Admin (`apps/prop-admin`): sub-module enable/disable, access
 *      requests for locked sub-modules, 4-tier tournament launcher, PvP/Squad
 *      arena config, host-a-battle & wallet/referral policies, 5 anti-abuse rules.
 *   3. Trader Dashboard (`apps/trader`): dynamically gated 7-view Bynix Battles
 *      suite (Lobby, Trading Arena, Integrated Battle Web Terminal, My Battles &
 *      Demo Accounts, Season Leaders, Host a Battle, Wallet & Refer-and-Earn).
 */

export type BattleSubModuleId =
  | "scheduled_tournaments"
  | "pvp_arena_duels"
  | "squad_battles"
  | "battle_web_terminal"
  | "elo_season_leagues"
  | "community_host_battles"
  | "battle_wallet_referrals";

export interface BattleSubModuleMeta {
  id: BattleSubModuleId;
  name: string;
  shortName: string;
  category: "Competition" | "Execution" | "Progression" | "Community" | "Finance";
  description: string;
  traderSurface: string;
  defaultProvisioned: boolean;
}

export const BATTLE_SUB_MODULE_CATALOG: ReadonlyArray<BattleSubModuleMeta> = [
  {
    id: "scheduled_tournaments",
    name: "Multi-Tier Scheduled Tournaments",
    shortName: "Tournaments",
    category: "Competition",
    description:
      "4-tier competition ladder: Rookie Cup ($0 onboarding), 1-4h Single-Market Sprints, 7-Day Weekly Grand Prix, and 30-Day Championships (2x Season Points).",
    traderSurface: "Battles Lobby (/battles)",
    defaultProvisioned: true,
  },
  {
    id: "pvp_arena_duels",
    name: "Peer-to-Peer Trading Arena",
    shortName: "PvP Arena",
    category: "Competition",
    description:
      "On-demand 1v1 Head-to-Head duels and 3-Player / 4-Player Free-For-All matchmaking rooms with ELO skill bands and synchronized clocks.",
    traderSurface: "Trading Arena (/arena)",
    defaultProvisioned: true,
  },
  {
    id: "squad_battles",
    name: "Squad & Team Battles (2v2 / 4v4)",
    shortName: "Squad Battles",
    category: "Competition",
    description:
      "2v2 and 4v4 squad clashes with 6-character party codes, combined aggregate % Return scoring, and shared team drawdown impact.",
    traderSurface: "Trading Arena Squads (/arena)",
    defaultProvisioned: true,
  },
  {
    id: "battle_web_terminal",
    name: "Integrated Battle Web Terminal",
    shortName: "Battle Terminal",
    category: "Execution",
    description:
      "Zero-install browser trading terminal with auto-provisioned $10,000 BTL demo accounts, battle-filtered symbol watchlists, Arena HUD Bar, and Live Rank Pill.",
    traderSurface: "Battle Terminal (/battles/terminal/:accountId)",
    defaultProvisioned: true,
  },
  {
    id: "elo_season_leagues",
    name: "ELO Ratings & Season Leagues",
    shortName: "ELO & Seasons",
    category: "Progression",
    description:
      "1200-baseline ELO Duel Rating engine, live streaming % Return leaderboards, 4-step deterministic tie-breakers, and seasonal 2x Championships points.",
    traderSurface: "Season Leaders & Top Traders",
    defaultProvisioned: true,
  },
  {
    id: "community_host_battles",
    name: "Host a Battle (Community Creator)",
    shortName: "Host a Battle",
    category: "Community",
    description:
      "Self-serve tournament creator wizard for affiliates and influencers with custom market scope, 10-500 seat caps, custom prize splits, and /battles/join/:code links.",
    traderSurface: "Host a Battle Wizard",
    defaultProvisioned: true,
  },
  {
    id: "battle_wallet_referrals",
    name: "Battle Wallet & Refer-and-Earn",
    shortName: "Wallet & Referrals",
    category: "Finance",
    description:
      "Unified wallet for entry fee escrow, instant prize settlement, USDT/voucher withdrawals with KYC checks, and personal referral tracking links.",
    traderSurface: "Wallet & Refer-and-Earn",
    defaultProvisioned: true,
  },
] as const;

export const ALL_BATTLE_SUB_MODULE_IDS: ReadonlyArray<BattleSubModuleId> =
  BATTLE_SUB_MODULE_CATALOG.map((m) => m.id);

export type TournamentTierId =
  | "rookie_cup"
  | "sprint"
  | "weekly_grand_prix"
  | "monthly_championship";

export interface TournamentTierMeta {
  id: TournamentTierId;
  label: string;
  durationHint: string;
  defaultEntryUsd: number;
  pointsMultiplier: number;
  marketScopeHint: string;
  description: string;
}

export const TOURNAMENT_TIER_CATALOG: ReadonlyArray<TournamentTierMeta> = [
  {
    id: "rookie_cup",
    label: "Rookie Cup",
    durationHint: "2h - 24h",
    defaultEntryUsd: 0,
    pointsMultiplier: 1,
    marketScopeHint: "Multi-Asset Onboarding",
    description: "Zero-risk $0 free-entry onboarding cup with standardized $10,000 demo balance and wallet/ticket rewards.",
  },
  {
    id: "sprint",
    label: "Sprints",
    durationHint: "1h - 4h",
    defaultEntryUsd: 15,
    pointsMultiplier: 1,
    marketScopeHint: "Single Market (XAUUSD / US100 / BTCUSD)",
    description: "High-intensity single-instrument contests forcing direct skill comparison on identical price action.",
  },
  {
    id: "weekly_grand_prix",
    label: "Weekly Grand Prix / Pro Cup",
    durationHint: "7 Days",
    defaultEntryUsd: 50,
    pointsMultiplier: 1,
    marketScopeHint: "Full Multi-Asset",
    description: "Core 7-day flagship competition testing multi-session risk discipline with Top 10 / Top 25 prize tiers.",
  },
  {
    id: "monthly_championship",
    label: "30-Day Championships",
    durationHint: "30 Days",
    defaultEntryUsd: 100,
    pointsMultiplier: 2,
    marketScopeHint: "Full Multi-Asset · 2x Season Points",
    description: "Endurance monthly league with largest prize pools, stricter drawdown rules, and 2x Double Season Points.",
  },
] as const;

export type ArenaModeId = "1v1" | "3p_ffa" | "4p_ffa" | "2v2_squad" | "4v4_squad";
export type ArenaDurationId = "15m" | "30m" | "1h" | "4h";

export interface ArenaModeMeta {
  id: ArenaModeId;
  label: string;
  shortLabel: string;
  seats: number;
  isSquad: boolean;
  teamSize: number;
  subModule: "pvp_arena_duels" | "squad_battles";
  payoutStructure: string;
}

export const ARENA_MODE_CATALOG: ReadonlyArray<ArenaModeMeta> = [
  {
    id: "1v1",
    label: "1 vs 1 Head-to-Head",
    shortLabel: "1v1 Duel",
    seats: 2,
    isSquad: false,
    teamSize: 1,
    subModule: "pvp_arena_duels",
    payoutStructure: "Winner takes pot (minus rake)",
  },
  {
    id: "3p_ffa",
    label: "3-Player Free-For-All",
    shortLabel: "3P FFA",
    seats: 3,
    isSquad: false,
    teamSize: 1,
    subModule: "pvp_arena_duels",
    payoutStructure: "100% 1st or 75% / 25% split",
  },
  {
    id: "4p_ffa",
    label: "4-Player Free-For-All",
    shortLabel: "4P FFA",
    seats: 4,
    isSquad: false,
    teamSize: 1,
    subModule: "pvp_arena_duels",
    payoutStructure: "70% 1st / 30% 2nd split",
  },
  {
    id: "2v2_squad",
    label: "2 vs 2 Squad Clash",
    shortLabel: "2v2 Squad",
    seats: 4,
    isSquad: true,
    teamSize: 2,
    subModule: "squad_battles",
    payoutStructure: "Winning squad splits pot 50/50",
  },
  {
    id: "4v4_squad",
    label: "4 vs 4 Squad War",
    shortLabel: "4v4 Squad",
    seats: 8,
    isSquad: true,
    teamSize: 4,
    subModule: "squad_battles",
    payoutStructure: "Winning squad splits pot 25% each",
  },
] as const;

export const ARENA_DURATION_CATALOG: ReadonlyArray<{
  id: ArenaDurationId;
  label: string;
  minutes: number;
}> = [
  { id: "15m", label: "15 Min Blitz", minutes: 15 },
  { id: "30m", label: "30 Min Rapid", minutes: 30 },
  { id: "1h", label: "1 Hour Standard", minutes: 60 },
  { id: "4h", label: "4 Hour Session", minutes: 240 },
] as const;

export interface BattlesAntiAbuseConfig {
  crossAccountHedgingDetection: boolean;
  hedgingCorrelationThresholdPct: number;
  sybilOneEntryPerUserDeviceIp: boolean;
  latencyArbitrageTickScalpGuard: boolean;
  minHoldSeconds: number;
  minimumActivityRequirement: boolean;
  minTradesRequired: number;
  mandatoryEndOfMatchAutoFlatten: boolean;
}

export interface BattlesGlobalPolicy {
  globalBattlesEnabled: boolean;
  defaultMaxEntryFeeUsd: number;
  defaultMaxRakePct: number;
  defaultStartingBalanceUsd: number;
  eloBaseline: number;
  eloKFactor: number;
  defaultPlatformRevSharePct: number;
  defaultAntiAbuse: BattlesAntiAbuseConfig;
  updatedAt: string;
}

export interface TenantBattlesSuiteConfig {
  tenantId: string;
  tenantName: string;
  // Platform Super Admin provisioning layer
  moduleProvisioned: boolean;
  provisionedSubModules: Record<BattleSubModuleId, boolean>;
  maxEntryFeeCapUsd: number;
  maxRakeCapPct: number;
  platformRevSharePct: number;
  maxCustomCapacityCap: number;
  // Prop Firm Admin operational layer
  firmEnabledForTraders: boolean;
  firmEnabledSubModules: Record<BattleSubModuleId, boolean>;
  enabledTiers: Record<TournamentTierId, boolean>;
  enabledArenaModes: Record<ArenaModeId, boolean>;
  enabledArenaDurations: ArenaDurationId[];
  firmRakePct: number;
  firmMaxEntryFeeUsd: number;
  defaultStartingBalanceUsd: number;
  defaultMaxDrawdownPct: number;
  defaultLeverage: number;
  eloMatchmakingBand: number;
  allowPaidArenaStakes: boolean;
  allowFreeArenaPractice: boolean;
  championshipPointsMultiplier: number;
  // Host-a-Battle creator policies
  allowPublicHostedBattles: boolean;
  allowPrivateHostedBattles: boolean;
  maxHostedCapacity: number;
  hostRevSharePct: number;
  requireHostVerification: boolean;
  // Battle Wallet & Refer-and-Earn policies
  withdrawalKycThresholdUsd: number;
  allowUsdtWithdrawal: boolean;
  allowChallengeVoucherConversion: boolean;
  referralBonusUsd: number;
  referralFeeSharePct: number;
  // Anti-abuse overrides (cannot relax below platform baseline)
  antiAbuse: BattlesAntiAbuseConfig;
  headline: string;
  updatedAt: string;
}

export interface EffectiveBattlesPolicy {
  moduleEnabled: boolean;
  disabledReason: string | null;
  subModules: Record<BattleSubModuleId, boolean>;
  enabledTiers: Record<TournamentTierId, boolean>;
  enabledArenaModes: Record<ArenaModeId, boolean>;
  enabledArenaDurations: ArenaDurationId[];
  maxEntryFeeUsd: number;
  rakePct: number;
  startingBalanceUsd: number;
  maxDrawdownPct: number;
  leverage: number;
  eloMatchmakingBand: number;
  championshipPointsMultiplier: number;
  maxHostedCapacity: number;
  antiAbuse: BattlesAntiAbuseConfig;
}

export type BattlesRequestType =
  | "enable_module"
  | "enable_sub_module"
  | "raise_entry_cap"
  | "raise_capacity_cap";

export interface BattlesSubModuleRequest {
  id: string;
  tenantId: string;
  tenantName: string;
  requestedBy: string;
  requestType: BattlesRequestType;
  subModuleId?: BattleSubModuleId;
  requestedValue?: number;
  justification: string;
  status: "pending" | "approved" | "declined";
  createdAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  reviewNote?: string;
}

export type BattleStatus = "live" | "coming_soon" | "finished";

export interface TournamentPrizeRow {
  place: string;
  pct: number;
  amountUsd: number;
  seasonPoints: number;
}

export interface BattleLeaderboardEntry {
  traderId: string;
  handle: string;
  displayName: string;
  country: string;
  accountCode: string;
  startingBalance: number;
  currentEquity: number;
  returnPct: number;
  maxIntradayDrawdownPct: number;
  winRatePct: number;
  tradesCount: number;
  hwmTimestampMs: number;
  status: "ACTIVE" | "STANDBY" | "BREACHED" | "SETTLED";
  eloRating: number;
  squadName?: string;
  isCurrentUser?: boolean;
}

export interface ScheduledTournament {
  id: string;
  tenantId: string;
  title: string;
  subtitle: string;
  tier: TournamentTierId;
  status: BattleStatus;
  entryFeeUsd: number;
  prizePoolUsd: number;
  startingBalanceUsd: number;
  maxDrawdownPct: number;
  maxDailyDrawdownPct?: number;
  maxOverallDrawdownPct?: number;
  leverage: number;
  minTradesRequired: number;
  allowedSymbols: string[] | "ALL";
  durationLabel: string;
  scheduledStartLabel?: string;
  startsAtIso: string;
  endsAtIso: string;
  countdownSeconds: number;
  participantsCount: number;
  maxCapacity: number;
  seasonPointsMultiplier: number;
  prizeBreakdown: TournamentPrizeRow[];
  isCommunityHosted?: boolean;
  hostHandle?: string;
  isPrivate?: boolean;
  inviteCode?: string;
  passwordProtected?: boolean;
  leaderboard: BattleLeaderboardEntry[];
}

export interface ArenaParticipant {
  traderId: string;
  handle: string;
  displayName: string;
  eloRating: number;
  team: "A" | "B" | "FFA";
  ready: boolean;
  returnPct: number;
  equity: number;
  maxDrawdownPct: number;
  tradesCount: number;
  status: "ACTIVE" | "STANDBY" | "BREACHED" | "SETTLED";
}

export interface ArenaRoom {
  id: string;
  tenantId: string;
  title: string;
  mode: ArenaModeId;
  duration: ArenaDurationId;
  entryFeeUsd: number;
  potUsd: number;
  rakePct: number;
  startingBalanceUsd: number;
  maxDrawdownPct: number;
  allowedSymbols: string[] | "ALL";
  status: "open" | "ready_check" | "live" | "settled";
  partyCode: string;
  remainingSeconds: number;
  createdAt: string;
  participants: ArenaParticipant[];
  winnerLabel?: string;
}

export interface BattleMarketQuote {
  symbol: string;
  name: string;
  assetClass: "Forex" | "Metals" | "Indices" | "Crypto";
  bid: number;
  ask: number;
  spreadPips: number;
  pipValuePerLot: number;
  tickSize: number;
  changePct24h: number;
  candles: number[];
}

export const BATTLE_MARKET_QUOTES: ReadonlyArray<BattleMarketQuote> = [
  {
    symbol: "XAUUSD",
    name: "Gold Spot / USD",
    assetClass: "Metals",
    bid: 2648.4,
    ask: 2648.75,
    spreadPips: 3.5,
    pipValuePerLot: 100,
    tickSize: 0.1,
    changePct24h: 1.18,
    candles: [2618, 2624, 2621, 2630, 2628, 2635, 2639, 2634, 2642, 2645, 2644, 2648.4],
  },
  {
    symbol: "US100",
    name: "NASDAQ 100 Index",
    assetClass: "Indices",
    bid: 20842.5,
    ask: 20844.0,
    spreadPips: 1.5,
    pipValuePerLot: 20,
    tickSize: 0.5,
    changePct24h: 0.94,
    candles: [20650, 20690, 20675, 20720, 20710, 20755, 20780, 20760, 20805, 20825, 20815, 20842.5],
  },
  {
    symbol: "BTCUSD",
    name: "Bitcoin / USD",
    assetClass: "Crypto",
    bid: 96420.0,
    ask: 96448.0,
    spreadPips: 28.0,
    pipValuePerLot: 1,
    tickSize: 10,
    changePct24h: 2.64,
    candles: [93900, 94350, 94100, 94800, 95150, 94900, 95400, 95820, 95600, 96050, 96280, 96420],
  },
  {
    symbol: "EURUSD",
    name: "Euro / US Dollar",
    assetClass: "Forex",
    bid: 1.0862,
    ask: 1.08632,
    spreadPips: 1.2,
    pipValuePerLot: 100000,
    tickSize: 0.0001,
    changePct24h: -0.24,
    candles: [1.0892, 1.0888, 1.089, 1.0882, 1.0879, 1.0884, 1.0875, 1.0871, 1.0868, 1.0865, 1.0867, 1.0862],
  },
  {
    symbol: "GBPUSD",
    name: "British Pound / USD",
    assetClass: "Forex",
    bid: 1.2741,
    ask: 1.27426,
    spreadPips: 1.6,
    pipValuePerLot: 100000,
    tickSize: 0.0001,
    changePct24h: 0.31,
    candles: [1.2702, 1.271, 1.2708, 1.2718, 1.2724, 1.2719, 1.2728, 1.2732, 1.2729, 1.2736, 1.2739, 1.2741],
  },
  {
    symbol: "USDJPY",
    name: "US Dollar / Japanese Yen",
    assetClass: "Forex",
    bid: 153.82,
    ask: 153.835,
    spreadPips: 1.5,
    pipValuePerLot: 650,
    tickSize: 0.01,
    changePct24h: 0.42,
    candles: [153.18, 153.25, 153.2, 153.36, 153.44, 153.4, 153.55, 153.62, 153.58, 153.7, 153.77, 153.82],
  },
  {
    symbol: "ETHUSD",
    name: "Ethereum / USD",
    assetClass: "Crypto",
    bid: 3428.5,
    ask: 3430.2,
    spreadPips: 1.7,
    pipValuePerLot: 10,
    tickSize: 0.5,
    changePct24h: 1.85,
    candles: [3365, 3380, 3372, 3392, 3405, 3396, 3410, 3418, 3412, 3420, 3425, 3428.5],
  },
  {
    symbol: "US500",
    name: "S&P 500 Index",
    assetClass: "Indices",
    bid: 6014.25,
    ask: 6014.75,
    spreadPips: 0.5,
    pipValuePerLot: 50,
    tickSize: 0.25,
    changePct24h: 0.58,
    candles: [5979, 5984, 5982, 5990, 5994, 5992, 6001, 6005, 6002, 6008, 6011, 6014.25],
  },
] as const;

export interface BattleTerminalPosition {
  id: string;
  symbol: string;
  side: "BUY" | "SELL";
  orderType: "MARKET" | "LIMIT" | "STOP";
  volumeLots: number;
  entryPrice: number;
  currentPrice: number;
  stopLoss?: number;
  takeProfit?: number;
  floatingPnlUsd: number;
  openedAtIso: string;
  holdSeconds: number;
}

export interface BattleClosedTrade {
  id: string;
  symbol: string;
  side: "BUY" | "SELL";
  volumeLots: number;
  entryPrice: number;
  exitPrice: number;
  realizedPnlUsd: number;
  holdSeconds: number;
  closedAtIso: string;
  closeReason: "manual" | "sl_hit" | "tp_hit" | "auto_flatten" | "breach_liquidation";
}

export interface OhlcCandle {
  index: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

export interface BattleSquadMember {
  traderId: string;
  handle: string;
  displayName: string;
  returnPct: number;
  equityUsd: number;
  status: "ACTIVE" | "BREACHED" | "SETTLED";
  isCurrentUser?: boolean;
}

export interface BattleSquadContext {
  squadName: string;
  rivalSquadName: string;
  rivalSquadReturnPct: number;
  members: BattleSquadMember[];
}

export interface BattleDemoAccount {
  accountCode: string; // e.g. BTL-849201
  tenantId: string;
  traderId: string;
  battleType: "tournament" | "arena";
  battleId: string;
  battleTitle: string;
  modeLabel: string;
  status: "STANDBY" | "ACTIVE" | "BREACHED" | "SETTLED";
  startingBalanceUsd: number;
  balanceUsd: number;
  equityUsd: number;
  peakEquityUsd: number;
  hwmTimestampMs: number;
  maxIntradayDrawdownPct: number;
  maxAllowedDrawdownPct: number;
  maxDailyDrawdownPct?: number;
  maxOverallDrawdownPct?: number;
  leverage: number;
  minTradesRequired: number;
  allowedSymbols: string[] | "ALL";
  remainingSeconds: number;
  opponentHandle?: string;
  opponentReturnPct?: number;
  squadContext?: BattleSquadContext;
  currentRank: number;
  totalParticipants: number;
  positions: BattleTerminalPosition[];
  closedTrades: BattleClosedTrade[];
  createdAtIso: string;
  settlementSummary?: {
    finalRank: number;
    finalReturnPct: number;
    payoutUsd: number;
    eloBefore: number;
    eloAfter: number;
    eloDelta: number;
    seasonPointsEarned: number;
    autoFlattenedCount: number;
    settledAtIso: string;
  };
}

export interface BattleWalletTransaction {
  id: string;
  type: "deposit" | "entry_escrow" | "prize_payout" | "withdrawal" | "referral_bonus" | "refund";
  amountUsd: number;
  status: "completed" | "pending" | "approved" | "paid";
  rail?: "USDT_TRC20" | "USDT_ERC20" | "CARD" | "CHALLENGE_VOUCHER" | "INTERNAL";
  description: string;
  createdAtIso: string;
}

export interface BattleWalletState {
  availableUsd: number;
  escrowedUsd: number;
  withdrawableUsd: number;
  lifetimeWinningsUsd: number;
  kycVerified: boolean;
  transactions: BattleWalletTransaction[];
}

export interface BattleReferralEntry {
  id: string;
  referredHandle: string;
  joinedAtIso: string;
  battlesPlayed: number;
  bonusEarnedUsd: number;
  status: "active" | "qualified";
}

export interface BattleReferralState {
  referralCode: string;
  invitedCount: number;
  qualifiedCount: number;
  totalEarnedUsd: number;
  entries: BattleReferralEntry[];
}

export interface SeasonStandingRow {
  traderId: string;
  handle: string;
  displayName: string;
  country: string;
  seasonPoints: number;
  eloRating: number;
  wins: number;
  losses: number;
  winRatePct: number;
  bestReturnPct: number;
  championshipsPlayed: number;
  hasDoublePointsBoost: boolean;
  isCurrentUser?: boolean;
}

export interface IntegrityFlagItem {
  id: string;
  tenantId: string;
  battleTitle: string;
  accountCode: string;
  traderHandle: string;
  ruleTriggered:
    | "cross_account_hedging"
    | "sybil_duplicate_entry"
    | "latency_tick_scalp"
    | "min_activity_unmet";
  severity: "high" | "medium";
  evidenceSummary: string;
  status: "open" | "cleared" | "disqualified";
  detectedAtIso: string;
}

export interface TraderBattleProfile {
  traderId: string;
  handle: string;
  displayName: string;
  eloRating: number;
  eloPeak: number;
  wins: number;
  losses: number;
  seasonPoints: number;
  seasonRank: number;
}

export interface BattlesSuiteStoreState {
  version: number;
  globalPolicy: BattlesGlobalPolicy;
  tenantConfigs: Record<string, TenantBattlesSuiteConfig>;
  requests: BattlesSubModuleRequest[];
  tournaments: ScheduledTournament[];
  arenaRooms: ArenaRoom[];
  demoAccounts: BattleDemoAccount[];
  wallet: BattleWalletState;
  referrals: BattleReferralState;
  traderProfile: TraderBattleProfile;
  seasonLeaderboard: SeasonStandingRow[];
  integrityFlags: IntegrityFlagItem[];
  quotes: Record<string, BattleMarketQuote>;
}

// ============================================================================
// PURE DOMAIN MATH & VALIDATORS (UNIT-TESTABLE)
// ============================================================================

export function computeReturnPct(equityUsd: number, startingBalanceUsd: number): number {
  if (startingBalanceUsd <= 0) return 0;
  const raw = ((equityUsd - startingBalanceUsd) / startingBalanceUsd) * 100;
  return Math.round(raw * 100) / 100;
}

export function buildOhlcFromCloses(
  closes: ReadonlyArray<number>,
  tickSize = 0.1,
): OhlcCandle[] {
  if (closes.length === 0) return [];
  return closes.map((close, idx) => {
    const prev = idx === 0 ? close - tickSize * 3 : closes[idx - 1];
    const open = prev;
    const bodyMax = Math.max(open, close);
    const bodyMin = Math.min(open, close);
    const span = Math.max(Math.abs(close - open), tickSize * 4);
    const upperWick = span * (0.28 + ((idx * 17) % 5) * 0.08);
    const lowerWick = span * (0.24 + ((idx * 13) % 5) * 0.07);
    return {
      index: idx,
      open: Number(open.toFixed(5)),
      high: Number((bodyMax + upperWick).toFixed(5)),
      low: Number((bodyMin - lowerWick).toFixed(5)),
      close: Number(close.toFixed(5)),
    };
  });
}

export function computeSquadAggregateReturn(
  members: ReadonlyArray<BattleSquadMember>,
): { aggregateReturnPct: number; activeCount: number; breachedCount: number } {
  if (members.length === 0) {
    return { aggregateReturnPct: 0, activeCount: 0, breachedCount: 0 };
  }
  const sum = members.reduce((acc, m) => acc + m.returnPct, 0);
  const breachedCount = members.filter((m) => m.status === "BREACHED").length;
  const activeCount = members.length - breachedCount;
  return {
    aggregateReturnPct: Number((sum / members.length).toFixed(2)),
    activeCount,
    breachedCount,
  };
}

export function computeEloDelta(
  winnerRating: number,
  loserRating: number,
  kFactor = 32,
): { winnerDelta: number; loserDelta: number; winnerNew: number; loserNew: number } {
  const expectedWinner = 1 / (1 + Math.pow(10, (loserRating - winnerRating) / 400));
  const delta = Math.max(4, Math.round(kFactor * (1 - expectedWinner)));
  return {
    winnerDelta: delta,
    loserDelta: -delta,
    winnerNew: winnerRating + delta,
    loserNew: Math.max(600, loserRating - delta),
  };
}

/**
 * 4-Step Deterministic Tie-Breaker Ranking:
 *   0. Disqualified / unmet minimum activity requirement ranked below qualified
 *   1. Higher net % Return (primary metric)
 *   2. Lowest maximum intraday drawdown %
 *   3. Higher win rate % across closed positions
 *   4. Earlier timestamp of reaching high-water mark (HWM)
 */
export function rankBattleParticipants<
  T extends Pick<
    BattleLeaderboardEntry,
    "returnPct" | "maxIntradayDrawdownPct" | "winRatePct" | "tradesCount" | "hwmTimestampMs" | "status"
  >,
>(entries: ReadonlyArray<T>, minTradesRequired: number): T[] {
  return [...entries].sort((a, b) => {
    const aQualified = a.status !== "BREACHED" && a.tradesCount >= minTradesRequired ? 1 : 0;
    const bQualified = b.status !== "BREACHED" && b.tradesCount >= minTradesRequired ? 1 : 0;
    if (aQualified !== bQualified) return bQualified - aQualified;

    if (Math.abs(b.returnPct - a.returnPct) > 0.0001) {
      return b.returnPct - a.returnPct;
    }
    if (Math.abs(a.maxIntradayDrawdownPct - b.maxIntradayDrawdownPct) > 0.0001) {
      return a.maxIntradayDrawdownPct - b.maxIntradayDrawdownPct;
    }
    if (Math.abs(b.winRatePct - a.winRatePct) > 0.0001) {
      return b.winRatePct - a.winRatePct;
    }
    return a.hwmTimestampMs - b.hwmTimestampMs;
  });
}

export function computeSeasonPointsAward(
  rank: number,
  tier: TournamentTierId,
  championshipMultiplier = 2,
): number {
  const baseByRank =
    rank === 1
      ? 250
      : rank === 2
        ? 175
        : rank === 3
          ? 125
          : rank <= 10
            ? 75
            : rank <= 25
              ? 35
              : 15;
  const tierFactor =
    tier === "rookie_cup"
      ? 0.5
      : tier === "sprint"
        ? 0.8
        : tier === "weekly_grand_prix"
          ? 1.2
          : championshipMultiplier;
  return Math.round(baseByRank * tierFactor);
}

export interface BattleOrderInput {
  symbol: string;
  side: "BUY" | "SELL";
  orderType: "MARKET" | "LIMIT" | "STOP";
  volumeLots: number;
  stopLoss?: number;
  takeProfit?: number;
}

export interface BattleOrderValidationResult {
  valid: boolean;
  reason?: string;
}

export function validateBattleOrder(
  account: Pick<
    BattleDemoAccount,
    "status" | "allowedSymbols" | "equityUsd" | "leverage" | "remainingSeconds"
  >,
  order: BattleOrderInput,
  quote: BattleMarketQuote | undefined,
): BattleOrderValidationResult {
  if (account.status === "STANDBY") {
    return {
      valid: false,
      reason: "Battle clock has not started yet (STANDBY). Trading unlocks automatically at launch.",
    };
  }
  if (account.status === "BREACHED") {
    return {
      valid: false,
      reason: "Account breached the max drawdown rule and is locked for the remainder of this battle.",
    };
  }
  if (account.status === "SETTLED" || account.remainingSeconds <= 0) {
    return {
      valid: false,
      reason: "Battle clock has expired. All open positions are auto-flattened for settlement.",
    };
  }
  if (account.allowedSymbols !== "ALL" && !account.allowedSymbols.includes(order.symbol)) {
    return {
      valid: false,
      reason: `${order.symbol} is blocked in this battle. Allowed market scope: ${account.allowedSymbols.join(", ")}.`,
    };
  }
  if (!quote) {
    return { valid: false, reason: `Live market quote unavailable for ${order.symbol}.` };
  }
  if (!Number.isFinite(order.volumeLots) || order.volumeLots <= 0 || order.volumeLots > 20) {
    return { valid: false, reason: "Volume must be between 0.01 and 20.00 lots." };
  }
  const marginRequired = Math.max(50, (order.volumeLots * 10000) / Math.max(1, account.leverage));
  if (marginRequired > account.equityUsd * 0.9) {
    return {
      valid: false,
      reason: `Insufficient free margin for ${order.volumeLots.toFixed(2)} lots (requires ~$${Math.round(marginRequired)}).`,
    };
  }
  return { valid: true };
}

export function evaluateBattleIntegrity(
  sample: {
    oppositeCorrelationPct: number;
    duplicateDeviceOrIp: boolean;
    minObservedHoldSeconds: number;
    tradesCount: number;
    openPositionsAtExpiry: number;
  },
  config: BattlesAntiAbuseConfig,
): { passed: boolean; flags: string[] } {
  const flags: string[] = [];
  if (
    config.crossAccountHedgingDetection &&
    sample.oppositeCorrelationPct >= config.hedgingCorrelationThresholdPct
  ) {
    flags.push(
      `Cross-Account Hedging flagged (${sample.oppositeCorrelationPct}% opposite mirror correlation >= ${config.hedgingCorrelationThresholdPct}% threshold).`,
    );
  }
  if (config.sybilOneEntryPerUserDeviceIp && sample.duplicateDeviceOrIp) {
    flags.push("Multi-Account / Sybil violation: duplicate device fingerprint or IP detected in same match.");
  }
  if (
    config.latencyArbitrageTickScalpGuard &&
    sample.tradesCount > 0 &&
    sample.minObservedHoldSeconds < config.minHoldSeconds
  ) {
    flags.push(
      `Latency / Tick-Scalping guard triggered (min hold ${sample.minObservedHoldSeconds}s < ${config.minHoldSeconds}s minimum).`,
    );
  }
  if (config.minimumActivityRequirement && sample.tradesCount < config.minTradesRequired) {
    flags.push(
      `Minimum activity requirement unmet (${sample.tradesCount}/${config.minTradesRequired} closed trades required for prize eligibility).`,
    );
  }
  if (config.mandatoryEndOfMatchAutoFlatten && sample.openPositionsAtExpiry > 0) {
    flags.push(
      `${sample.openPositionsAtExpiry} open position(s) require mandatory market-price auto-flatten at battle close.`,
    );
  }
  return { passed: flags.length === 0, flags };
}

export function resolveEffectiveBattlesPolicy(
  globalPolicy: BattlesGlobalPolicy,
  tenantConfig: TenantBattlesSuiteConfig,
): EffectiveBattlesPolicy {
  const disabledReason = !globalPolicy.globalBattlesEnabled
    ? "Bynix Battles is currently paused globally by Platform Super Admin."
    : !tenantConfig.moduleProvisioned
      ? `The Bynix Battles module is not yet provisioned for ${tenantConfig.tenantName}.`
      : !tenantConfig.firmEnabledForTraders
        ? `${tenantConfig.tenantName} has temporarily paused Bynix Battles for traders.`
        : null;

  const moduleEnabled = disabledReason === null;

  const subModules = {} as Record<BattleSubModuleId, boolean>;
  for (const id of ALL_BATTLE_SUB_MODULE_IDS) {
    subModules[id] =
      moduleEnabled &&
      Boolean(tenantConfig.provisionedSubModules[id]) &&
      Boolean(tenantConfig.firmEnabledSubModules[id]);
  }

  const enabledTiers: Record<TournamentTierId, boolean> = {
    rookie_cup: subModules.scheduled_tournaments && tenantConfig.enabledTiers.rookie_cup,
    sprint: subModules.scheduled_tournaments && tenantConfig.enabledTiers.sprint,
    weekly_grand_prix:
      subModules.scheduled_tournaments && tenantConfig.enabledTiers.weekly_grand_prix,
    monthly_championship:
      subModules.scheduled_tournaments && tenantConfig.enabledTiers.monthly_championship,
  };

  const enabledArenaModes: Record<ArenaModeId, boolean> = {
    "1v1": subModules.pvp_arena_duels && tenantConfig.enabledArenaModes["1v1"],
    "3p_ffa": subModules.pvp_arena_duels && tenantConfig.enabledArenaModes["3p_ffa"],
    "4p_ffa": subModules.pvp_arena_duels && tenantConfig.enabledArenaModes["4p_ffa"],
    "2v2_squad": subModules.squad_battles && tenantConfig.enabledArenaModes["2v2_squad"],
    "4v4_squad": subModules.squad_battles && tenantConfig.enabledArenaModes["4v4_squad"],
  };

  const antiAbuse: BattlesAntiAbuseConfig = {
    crossAccountHedgingDetection:
      globalPolicy.defaultAntiAbuse.crossAccountHedgingDetection ||
      tenantConfig.antiAbuse.crossAccountHedgingDetection,
    hedgingCorrelationThresholdPct: Math.min(
      globalPolicy.defaultAntiAbuse.hedgingCorrelationThresholdPct,
      tenantConfig.antiAbuse.hedgingCorrelationThresholdPct,
    ),
    sybilOneEntryPerUserDeviceIp:
      globalPolicy.defaultAntiAbuse.sybilOneEntryPerUserDeviceIp ||
      tenantConfig.antiAbuse.sybilOneEntryPerUserDeviceIp,
    latencyArbitrageTickScalpGuard:
      globalPolicy.defaultAntiAbuse.latencyArbitrageTickScalpGuard ||
      tenantConfig.antiAbuse.latencyArbitrageTickScalpGuard,
    minHoldSeconds: Math.max(
      globalPolicy.defaultAntiAbuse.minHoldSeconds,
      tenantConfig.antiAbuse.minHoldSeconds,
    ),
    minimumActivityRequirement:
      globalPolicy.defaultAntiAbuse.minimumActivityRequirement ||
      tenantConfig.antiAbuse.minimumActivityRequirement,
    minTradesRequired: Math.max(
      globalPolicy.defaultAntiAbuse.minTradesRequired,
      tenantConfig.antiAbuse.minTradesRequired,
    ),
    mandatoryEndOfMatchAutoFlatten:
      globalPolicy.defaultAntiAbuse.mandatoryEndOfMatchAutoFlatten ||
      tenantConfig.antiAbuse.mandatoryEndOfMatchAutoFlatten,
  };

  return {
    moduleEnabled,
    disabledReason,
    subModules,
    enabledTiers,
    enabledArenaModes,
    enabledArenaDurations: tenantConfig.enabledArenaDurations,
    maxEntryFeeUsd: Math.min(
      globalPolicy.defaultMaxEntryFeeUsd,
      tenantConfig.maxEntryFeeCapUsd,
      tenantConfig.firmMaxEntryFeeUsd,
    ),
    rakePct: Math.min(
      globalPolicy.defaultMaxRakePct,
      tenantConfig.maxRakeCapPct,
      tenantConfig.firmRakePct,
    ),
    startingBalanceUsd: tenantConfig.defaultStartingBalanceUsd || globalPolicy.defaultStartingBalanceUsd,
    maxDrawdownPct: tenantConfig.defaultMaxDrawdownPct,
    leverage: tenantConfig.defaultLeverage,
    eloMatchmakingBand: tenantConfig.eloMatchmakingBand,
    championshipPointsMultiplier: tenantConfig.championshipPointsMultiplier,
    maxHostedCapacity: Math.min(tenantConfig.maxCustomCapacityCap, tenantConfig.maxHostedCapacity),
    antiAbuse,
  };
}

export function buildSubModuleRecord(defaultValue: boolean): Record<BattleSubModuleId, boolean> {
  return {
    scheduled_tournaments: defaultValue,
    pvp_arena_duels: defaultValue,
    squad_battles: defaultValue,
    battle_web_terminal: defaultValue,
    elo_season_leagues: defaultValue,
    community_host_battles: defaultValue,
    battle_wallet_referrals: defaultValue,
  };
}

export function applyBattlesPreset(
  preset: "starter" | "growth" | "full_suite",
): Record<BattleSubModuleId, boolean> {
  if (preset === "starter") {
    return {
      scheduled_tournaments: true,
      pvp_arena_duels: false,
      squad_battles: false,
      battle_web_terminal: true,
      elo_season_leagues: true,
      community_host_battles: false,
      battle_wallet_referrals: false,
    };
  }
  if (preset === "growth") {
    return {
      scheduled_tournaments: true,
      pvp_arena_duels: true,
      squad_battles: false,
      battle_web_terminal: true,
      elo_season_leagues: true,
      community_host_battles: false,
      battle_wallet_referrals: true,
    };
  }
  return buildSubModuleRecord(true);
}

export function generateBattleAccountCode(seedNum?: number): string {
  const digits =
    seedNum !== undefined
      ? String(100000 + (Math.abs(Math.floor(seedNum)) % 899999))
      : String(100000 + Math.floor(Math.random() * 899999));
  return `BTL-${digits}`;
}

export function generatePartyCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 6; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function generateInviteCode(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 18);
  const suffix = Math.floor(1000 + Math.random() * 8999);
  return `${slug || "battle"}-${suffix}`;
}

// ============================================================================
// DEFAULT SEED DATA
// ============================================================================

export function createDefaultTenantBattlesConfig(
  tenantId: string,
  tenantName: string,
  preset: "starter" | "growth" | "full_suite" = "full_suite",
  provisioned = true,
): TenantBattlesSuiteConfig {
  const subRecord = provisioned ? applyBattlesPreset(preset) : buildSubModuleRecord(false);
  return {
    tenantId,
    tenantName,
    moduleProvisioned: provisioned,
    provisionedSubModules: { ...subRecord },
    maxEntryFeeCapUsd: preset === "full_suite" ? 500 : preset === "growth" ? 200 : 50,
    maxRakeCapPct: 12,
    platformRevSharePct: 25,
    maxCustomCapacityCap: preset === "full_suite" ? 500 : 150,
    firmEnabledForTraders: provisioned,
    firmEnabledSubModules: { ...subRecord },
    enabledTiers: {
      rookie_cup: true,
      sprint: true,
      weekly_grand_prix: true,
      monthly_championship: true,
    },
    enabledArenaModes: {
      "1v1": true,
      "3p_ffa": true,
      "4p_ffa": true,
      "2v2_squad": subRecord.squad_battles,
      "4v4_squad": subRecord.squad_battles,
    },
    enabledArenaDurations: ["15m", "30m", "1h", "4h"],
    firmRakePct: 8,
    firmMaxEntryFeeUsd: preset === "full_suite" ? 250 : 100,
    defaultStartingBalanceUsd: 10000,
    defaultMaxDrawdownPct: 10,
    defaultLeverage: 100,
    eloMatchmakingBand: 150,
    allowPaidArenaStakes: true,
    allowFreeArenaPractice: true,
    championshipPointsMultiplier: 2,
    allowPublicHostedBattles: true,
    allowPrivateHostedBattles: true,
    maxHostedCapacity: 250,
    hostRevSharePct: 10,
    requireHostVerification: false,
    withdrawalKycThresholdUsd: 500,
    allowUsdtWithdrawal: true,
    allowChallengeVoucherConversion: true,
    referralBonusUsd: 15,
    referralFeeSharePct: 10,
    antiAbuse: {
      crossAccountHedgingDetection: true,
      hedgingCorrelationThresholdPct: 85,
      sybilOneEntryPerUserDeviceIp: true,
      latencyArbitrageTickScalpGuard: true,
      minHoldSeconds: 20,
      minimumActivityRequirement: true,
      minTradesRequired: 3,
      mandatoryEndOfMatchAutoFlatten: true,
    },
    headline: "Synchronized Simulated Battles — Zero-Install Web Terminal, Live ELO & 2x Season Leagues",
    updatedAt: "2026-12-22T08:00:00.000Z",
  };
}

function buildInitialQuotesMap(): Record<string, BattleMarketQuote> {
  const out: Record<string, BattleMarketQuote> = {};
  for (const q of BATTLE_MARKET_QUOTES) {
    out[q.symbol] = { ...q, candles: [...q.candles] };
  }
  return out;
}

export function createInitialBattlesSuiteState(): BattlesSuiteStoreState {
  const nowMs = 1797955200000;
  const globalPolicy: BattlesGlobalPolicy = {
    globalBattlesEnabled: true,
    defaultMaxEntryFeeUsd: 500,
    defaultMaxRakePct: 15,
    defaultStartingBalanceUsd: 10000,
    eloBaseline: 1200,
    eloKFactor: 32,
    defaultPlatformRevSharePct: 25,
    defaultAntiAbuse: {
      crossAccountHedgingDetection: true,
      hedgingCorrelationThresholdPct: 85,
      sybilOneEntryPerUserDeviceIp: true,
      latencyArbitrageTickScalpGuard: true,
      minHoldSeconds: 15,
      minimumActivityRequirement: true,
      minTradesRequired: 1,
      mandatoryEndOfMatchAutoFlatten: true,
    },
    updatedAt: "2026-12-22T08:00:00.000Z",
  };

  const tenantConfigs: Record<string, TenantBattlesSuiteConfig> = {
    "tenant-alpha": createDefaultTenantBattlesConfig("tenant-alpha", "Alpha Capital", "full_suite", true),
    "tenant-beta": createDefaultTenantBattlesConfig("tenant-beta", "Beta Trading", "growth", true),
    "tenant-gamma": createDefaultTenantBattlesConfig("tenant-gamma", "Gamma Futures", "starter", true),
    "tenant-delta": createDefaultTenantBattlesConfig("tenant-delta", "Delta Prop", "starter", false),
  };

  const requests: BattlesSubModuleRequest[] = [
    {
      id: "breq-101",
      tenantId: "tenant-beta",
      tenantName: "Beta Trading",
      requestedBy: "Sarah Lin (Head of Growth)",
      requestType: "enable_sub_module",
      subModuleId: "squad_battles",
      justification:
        "Our affiliate trading communities want 2v2 and 4v4 Squad Clashes for Q1 weekend streams.",
      status: "pending",
      createdAt: "2026-12-21T16:20:00.000Z",
    },
    {
      id: "breq-102",
      tenantId: "tenant-beta",
      tenantName: "Beta Trading",
      requestedBy: "Sarah Lin (Head of Growth)",
      requestType: "enable_sub_module",
      subModuleId: "community_host_battles",
      justification:
        "Enable self-serve Host a Battle creator wizard for our top 25 verified IB partners.",
      status: "pending",
      createdAt: "2026-12-21T18:05:00.000Z",
    },
    {
      id: "breq-103",
      tenantId: "tenant-delta",
      tenantName: "Delta Prop",
      requestedBy: "Marcus Vance (COO)",
      requestType: "enable_module",
      justification:
        "Requesting initial Bynix Battles provisioning starting with Rookie Cup & Sprints.",
      status: "pending",
      createdAt: "2026-12-22T07:10:00.000Z",
    },
  ];

  const tournaments: ScheduledTournament[] = [
    {
      id: "tr-rookie-01",
      tenantId: "tenant-alpha",
      title: "Daily Rookie Cup — Free Onboarding",
      subtitle: "Zero-risk browser battle for first-time contenders. Win $500 wallet pool & Battle Tickets.",
      tier: "rookie_cup",
      status: "live",
      entryFeeUsd: 0,
      prizePoolUsd: 500,
      startingBalanceUsd: 10000,
      maxDrawdownPct: 10,
      leverage: 100,
      minTradesRequired: 3,
      allowedSymbols: "ALL",
      durationLabel: "6 Hours",
      startsAtIso: "2026-12-22T06:00:00.000Z",
      endsAtIso: "2026-12-22T12:00:00.000Z",
      countdownSeconds: 9840,
      participantsCount: 342,
      maxCapacity: 500,
      seasonPointsMultiplier: 1,
      prizeBreakdown: [
        { place: "1st", pct: 40, amountUsd: 200, seasonPoints: 125 },
        { place: "2nd", pct: 25, amountUsd: 125, seasonPoints: 88 },
        { place: "3rd", pct: 15, amountUsd: 75, seasonPoints: 63 },
        { place: "4th - 10th", pct: 20, amountUsd: 100, seasonPoints: 38 },
      ],
      leaderboard: [
        {
          traderId: "tr-kaito",
          handle: "@kaito_fx",
          displayName: "Kaito Tanaka",
          country: "JP",
          accountCode: "BTL-318490",
          startingBalance: 10000,
          currentEquity: 10845,
          returnPct: 8.45,
          maxIntradayDrawdownPct: 1.8,
          winRatePct: 71,
          tradesCount: 7,
          hwmTimestampMs: nowMs - 4200000,
          status: "ACTIVE",
          eloRating: 1312,
        },
        {
          traderId: "tr-elena",
          handle: "@elena_gold",
          displayName: "Elena Rostova",
          country: "DE",
          accountCode: "BTL-318502",
          startingBalance: 10000,
          currentEquity: 10690,
          returnPct: 6.9,
          maxIntradayDrawdownPct: 1.4,
          winRatePct: 75,
          tradesCount: 8,
          hwmTimestampMs: nowMs - 3900000,
          status: "ACTIVE",
          eloRating: 1288,
        },
        {
          traderId: "tr-devon",
          handle: "@devon_scalp",
          displayName: "Devon Brooks",
          country: "UK",
          accountCode: "BTL-318611",
          startingBalance: 10000,
          currentEquity: 10515,
          returnPct: 5.15,
          maxIntradayDrawdownPct: 2.6,
          winRatePct: 60,
          tradesCount: 5,
          hwmTimestampMs: nowMs - 2400000,
          status: "ACTIVE",
          eloRating: 1244,
        },
      ],
    },
    {
      id: "tr-sprint-xau",
      tenantId: "tenant-alpha",
      title: "Gold (XAUUSD) London Power Sprint",
      subtitle: "2-Hour single-instrument clash restricted exclusively to XAUUSD spot price action.",
      tier: "sprint",
      status: "live",
      entryFeeUsd: 15,
      prizePoolUsd: 2400,
      startingBalanceUsd: 10000,
      maxDrawdownPct: 6,
      leverage: 100,
      minTradesRequired: 3,
      allowedSymbols: ["XAUUSD"],
      durationLabel: "2 Hours",
      startsAtIso: "2026-12-22T08:00:00.000Z",
      endsAtIso: "2026-12-22T10:00:00.000Z",
      countdownSeconds: 3420,
      participantsCount: 164,
      maxCapacity: 200,
      seasonPointsMultiplier: 1,
      prizeBreakdown: [
        { place: "1st", pct: 45, amountUsd: 1080, seasonPoints: 200 },
        { place: "2nd", pct: 25, amountUsd: 600, seasonPoints: 140 },
        { place: "3rd", pct: 15, amountUsd: 360, seasonPoints: 100 },
        { place: "4th - 10th", pct: 15, amountUsd: 360, seasonPoints: 60 },
      ],
      leaderboard: [
        {
          traderId: "tr-maya",
          handle: "@maya_bullion",
          displayName: "Maya Patel",
          country: "SG",
          accountCode: "BTL-492011",
          startingBalance: 10000,
          currentEquity: 10480,
          returnPct: 4.8,
          maxIntradayDrawdownPct: 1.1,
          winRatePct: 80,
          tradesCount: 5,
          hwmTimestampMs: nowMs - 1800000,
          status: "ACTIVE",
          eloRating: 1495,
        },
        {
          traderId: "trader-alex",
          handle: "@alexrivera",
          displayName: "Alex Rivera",
          country: "US",
          accountCode: "BTL-849201",
          startingBalance: 10000,
          currentEquity: 10365,
          returnPct: 3.65,
          maxIntradayDrawdownPct: 1.35,
          winRatePct: 75,
          tradesCount: 4,
          hwmTimestampMs: nowMs - 1400000,
          status: "ACTIVE",
          eloRating: 1384,
          isCurrentUser: true,
        },
        {
          traderId: "tr-lucas",
          handle: "@lucas_tape",
          displayName: "Lucas Meyer",
          country: "CH",
          accountCode: "BTL-492089",
          startingBalance: 10000,
          currentEquity: 10365,
          returnPct: 3.65,
          maxIntradayDrawdownPct: 2.1,
          winRatePct: 66.7,
          tradesCount: 6,
          hwmTimestampMs: nowMs - 1200000,
          status: "ACTIVE",
          eloRating: 1410,
        },
      ],
    },
    {
      id: "tr-sprint-us100",
      tenantId: "tenant-alpha",
      title: "NASDAQ (US100) NY Open Sprint",
      subtitle: "1-Hour high-velocity opening-bell shootout restricted to US100 only.",
      tier: "sprint",
      status: "coming_soon",
      entryFeeUsd: 25,
      prizePoolUsd: 4500,
      startingBalanceUsd: 10000,
      maxDrawdownPct: 5,
      leverage: 100,
      minTradesRequired: 3,
      allowedSymbols: ["US100"],
      durationLabel: "1 Hour",
      startsAtIso: "2026-12-22T14:30:00.000Z",
      endsAtIso: "2026-12-22T15:30:00.000Z",
      countdownSeconds: 18900,
      participantsCount: 118,
      maxCapacity: 250,
      seasonPointsMultiplier: 1,
      prizeBreakdown: [
        { place: "1st", pct: 45, amountUsd: 2025, seasonPoints: 200 },
        { place: "2nd", pct: 25, amountUsd: 1125, seasonPoints: 140 },
        { place: "3rd", pct: 15, amountUsd: 675, seasonPoints: 100 },
        { place: "4th - 10th", pct: 15, amountUsd: 675, seasonPoints: 60 },
      ],
      leaderboard: [],
    },
    {
      id: "tr-weekly-gp",
      tenantId: "tenant-alpha",
      title: "Weekly Grand Prix — Pro Cup #48",
      subtitle: "7-Day flagship multi-asset competition across Forex, Metals, Indices & Crypto. Top 25 paid.",
      tier: "weekly_grand_prix",
      status: "live",
      entryFeeUsd: 50,
      prizePoolUsd: 15000,
      startingBalanceUsd: 10000,
      maxDrawdownPct: 8,
      leverage: 100,
      minTradesRequired: 5,
      allowedSymbols: "ALL",
      durationLabel: "7 Days",
      startsAtIso: "2026-12-18T00:00:00.000Z",
      endsAtIso: "2026-12-25T00:00:00.000Z",
      countdownSeconds: 226800,
      participantsCount: 286,
      maxCapacity: 400,
      seasonPointsMultiplier: 1,
      prizeBreakdown: [
        { place: "1st", pct: 35, amountUsd: 5250, seasonPoints: 300 },
        { place: "2nd", pct: 20, amountUsd: 3000, seasonPoints: 210 },
        { place: "3rd", pct: 12, amountUsd: 1800, seasonPoints: 150 },
        { place: "4th - 10th", pct: 20, amountUsd: 3000, seasonPoints: 90 },
        { place: "11th - 25th", pct: 13, amountUsd: 1950, seasonPoints: 42 },
      ],
      leaderboard: [
        {
          traderId: "tr-soren",
          handle: "@soren_macro",
          displayName: "Soren Lindqvist",
          country: "SE",
          accountCode: "BTL-771204",
          startingBalance: 10000,
          currentEquity: 12480,
          returnPct: 24.8,
          maxIntradayDrawdownPct: 2.9,
          winRatePct: 68,
          tradesCount: 19,
          hwmTimestampMs: nowMs - 8600000,
          status: "ACTIVE",
          eloRating: 1622,
        },
        {
          traderId: "tr-nina",
          handle: "@nina_vol",
          displayName: "Nina Alverez",
          country: "ES",
          accountCode: "BTL-771390",
          startingBalance: 10000,
          currentEquity: 11920,
          returnPct: 19.2,
          maxIntradayDrawdownPct: 2.1,
          winRatePct: 74,
          tradesCount: 15,
          hwmTimestampMs: nowMs - 7200000,
          status: "ACTIVE",
          eloRating: 1574,
        },
      ],
    },
    {
      id: "tr-monthly-champ",
      tenantId: "tenant-alpha",
      title: "December 30-Day Championship (2x Season Points)",
      subtitle: "Monthly endurance league with $50,000 prize pool, strict 6% max DD, and Double Season Points.",
      tier: "monthly_championship",
      status: "coming_soon",
      entryFeeUsd: 100,
      prizePoolUsd: 50000,
      startingBalanceUsd: 10000,
      maxDrawdownPct: 6,
      leverage: 50,
      minTradesRequired: 10,
      allowedSymbols: "ALL",
      durationLabel: "30 Days",
      startsAtIso: "2026-12-26T00:00:00.000Z",
      endsAtIso: "2027-01-25T00:00:00.000Z",
      countdownSeconds: 312000,
      participantsCount: 412,
      maxCapacity: 500,
      seasonPointsMultiplier: 2,
      prizeBreakdown: [
        { place: "1st", pct: 35, amountUsd: 17500, seasonPoints: 500 },
        { place: "2nd", pct: 20, amountUsd: 10000, seasonPoints: 350 },
        { place: "3rd", pct: 12, amountUsd: 6000, seasonPoints: 250 },
        { place: "4th - 10th", pct: 20, amountUsd: 10000, seasonPoints: 150 },
        { place: "11th - 25th", pct: 13, amountUsd: 6500, seasonPoints: 70 },
      ],
      leaderboard: [],
    },
    {
      id: "tr-btc-finished",
      tenantId: "tenant-alpha",
      title: "BTCUSD Weekend Breakout Sprint",
      subtitle: "Completed 2-hour Bitcoin volatility showdown. Auto-flattened & settled cleanly.",
      tier: "sprint",
      status: "finished",
      entryFeeUsd: 20,
      prizePoolUsd: 3200,
      startingBalanceUsd: 10000,
      maxDrawdownPct: 8,
      leverage: 50,
      minTradesRequired: 3,
      allowedSymbols: ["BTCUSD"],
      durationLabel: "2 Hours",
      startsAtIso: "2026-12-21T18:00:00.000Z",
      endsAtIso: "2026-12-21T20:00:00.000Z",
      countdownSeconds: 0,
      participantsCount: 160,
      maxCapacity: 160,
      seasonPointsMultiplier: 1,
      prizeBreakdown: [
        { place: "1st", pct: 50, amountUsd: 1600, seasonPoints: 200 },
        { place: "2nd", pct: 30, amountUsd: 960, seasonPoints: 140 },
        { place: "3rd", pct: 20, amountUsd: 640, seasonPoints: 100 },
      ],
      leaderboard: [
        {
          traderId: "tr-omar",
          handle: "@omar_perp",
          displayName: "Omar Haddad",
          country: "AE",
          accountCode: "BTL-204118",
          startingBalance: 10000,
          currentEquity: 11290,
          returnPct: 12.9,
          maxIntradayDrawdownPct: 2.3,
          winRatePct: 83,
          tradesCount: 6,
          hwmTimestampMs: nowMs - 86400000,
          status: "SETTLED",
          eloRating: 1540,
        },
        {
          traderId: "trader-alex",
          handle: "@alexrivera",
          displayName: "Alex Rivera",
          country: "US",
          accountCode: "BTL-204199",
          startingBalance: 10000,
          currentEquity: 10740,
          returnPct: 7.4,
          maxIntradayDrawdownPct: 1.9,
          winRatePct: 75,
          tradesCount: 4,
          hwmTimestampMs: nowMs - 86200000,
          status: "SETTLED",
          eloRating: 1384,
          isCurrentUser: true,
        },
      ],
    },
  ];

  const arenaRooms: ArenaRoom[] = [
    {
      id: "ar-1v1-live",
      tenantId: "tenant-alpha",
      title: "1v1 Rapid Duel — Multi-Asset",
      mode: "1v1",
      duration: "30m",
      entryFeeUsd: 25,
      potUsd: 46,
      rakePct: 8,
      startingBalanceUsd: 10000,
      maxDrawdownPct: 5,
      allowedSymbols: "ALL",
      status: "live",
      partyCode: "DUEL9X",
      remainingSeconds: 1140,
      createdAt: "2026-12-22T08:50:00.000Z",
      participants: [
        {
          traderId: "trader-alex",
          handle: "@alexrivera",
          displayName: "Alex Rivera",
          eloRating: 1384,
          team: "A",
          ready: true,
          returnPct: 2.18,
          equity: 10218,
          maxDrawdownPct: 0.7,
          tradesCount: 3,
          status: "ACTIVE",
        },
        {
          traderId: "tr-maya",
          handle: "@maya_bullion",
          displayName: "Maya Patel",
          eloRating: 1412,
          team: "B",
          ready: true,
          returnPct: 1.74,
          equity: 10174,
          maxDrawdownPct: 1.1,
          tradesCount: 4,
          status: "ACTIVE",
        },
      ],
    },
    {
      id: "ar-1v1-open",
      tenantId: "tenant-alpha",
      title: "1v1 Gold Scalper Challenge",
      mode: "1v1",
      duration: "15m",
      entryFeeUsd: 50,
      potUsd: 92,
      rakePct: 8,
      startingBalanceUsd: 10000,
      maxDrawdownPct: 5,
      allowedSymbols: ["XAUUSD"],
      status: "open",
      partyCode: "GOLD4K",
      remainingSeconds: 900,
      createdAt: "2026-12-22T09:04:00.000Z",
      participants: [
        {
          traderId: "tr-lucas",
          handle: "@lucas_tape",
          displayName: "Lucas Meyer",
          eloRating: 1410,
          team: "A",
          ready: true,
          returnPct: 0,
          equity: 10000,
          maxDrawdownPct: 0,
          tradesCount: 0,
          status: "STANDBY",
        },
      ],
    },
    {
      id: "ar-4p-ffa",
      tenantId: "tenant-alpha",
      title: "4-Player FFA — NY Session Warmup",
      mode: "4p_ffa",
      duration: "1h",
      entryFeeUsd: 20,
      potUsd: 74,
      rakePct: 8,
      startingBalanceUsd: 10000,
      maxDrawdownPct: 6,
      allowedSymbols: "ALL",
      status: "open",
      partyCode: "FFA7M2",
      remainingSeconds: 3600,
      createdAt: "2026-12-22T09:01:00.000Z",
      participants: [
        {
          traderId: "tr-kaito",
          handle: "@kaito_fx",
          displayName: "Kaito Tanaka",
          eloRating: 1312,
          team: "FFA",
          ready: true,
          returnPct: 0,
          equity: 10000,
          maxDrawdownPct: 0,
          tradesCount: 0,
          status: "STANDBY",
        },
        {
          traderId: "tr-elena",
          handle: "@elena_gold",
          displayName: "Elena Rostova",
          eloRating: 1288,
          team: "FFA",
          ready: true,
          returnPct: 0,
          equity: 10000,
          maxDrawdownPct: 0,
          tradesCount: 0,
          status: "STANDBY",
        },
      ],
    },
    {
      id: "ar-2v2-squad",
      tenantId: "tenant-alpha",
      title: "2v2 Squad Clash — Alpha Pack vs London Desk",
      mode: "2v2_squad",
      duration: "1h",
      entryFeeUsd: 25,
      potUsd: 92,
      rakePct: 8,
      startingBalanceUsd: 10000,
      maxDrawdownPct: 6,
      allowedSymbols: "ALL",
      status: "open",
      partyCode: "SQD88V",
      remainingSeconds: 3600,
      createdAt: "2026-12-22T09:05:00.000Z",
      participants: [
        {
          traderId: "tr-soren",
          handle: "@soren_macro",
          displayName: "Soren Lindqvist",
          eloRating: 1622,
          team: "A",
          ready: true,
          returnPct: 0,
          equity: 10000,
          maxDrawdownPct: 0,
          tradesCount: 0,
          status: "STANDBY",
        },
        {
          traderId: "tr-nina",
          handle: "@nina_vol",
          displayName: "Nina Alverez",
          eloRating: 1574,
          team: "B",
          ready: true,
          returnPct: 0,
          equity: 10000,
          maxDrawdownPct: 0,
          tradesCount: 0,
          status: "STANDBY",
        },
      ],
    },
  ];

  const demoAccounts: BattleDemoAccount[] = [
    {
      accountCode: "BTL-849201",
      tenantId: "tenant-alpha",
      traderId: "trader-alex",
      battleType: "tournament",
      battleId: "tr-sprint-xau",
      battleTitle: "Gold (XAUUSD) London Power Sprint",
      modeLabel: "Single-Market Sprint (XAUUSD Only)",
      status: "ACTIVE",
      startingBalanceUsd: 10000,
      balanceUsd: 10245,
      equityUsd: 10365,
      peakEquityUsd: 10410,
      hwmTimestampMs: nowMs - 1400000,
      maxIntradayDrawdownPct: 1.35,
      maxAllowedDrawdownPct: 6,
      leverage: 100,
      minTradesRequired: 3,
      allowedSymbols: ["XAUUSD"],
      remainingSeconds: 3420,
      opponentHandle: "@maya_bullion (#1)",
      opponentReturnPct: 4.8,
      currentRank: 2,
      totalParticipants: 164,
      positions: [
        {
          id: "bpos-01",
          symbol: "XAUUSD",
          side: "BUY",
          orderType: "MARKET",
          volumeLots: 0.4,
          entryPrice: 2645.4,
          currentPrice: 2648.4,
          stopLoss: 2639.0,
          takeProfit: 2658.0,
          floatingPnlUsd: 120,
          openedAtIso: "2026-12-22T08:42:00.000Z",
          holdSeconds: 980,
        },
      ],
      closedTrades: [
        {
          id: "btr-01",
          symbol: "XAUUSD",
          side: "BUY",
          volumeLots: 0.5,
          entryPrice: 2638.2,
          exitPrice: 2642.1,
          realizedPnlUsd: 195,
          holdSeconds: 420,
          closedAtIso: "2026-12-22T08:16:00.000Z",
          closeReason: "tp_hit",
        },
        {
          id: "btr-02",
          symbol: "XAUUSD",
          side: "SELL",
          volumeLots: 0.3,
          entryPrice: 2644.0,
          exitPrice: 2645.5,
          realizedPnlUsd: -45,
          holdSeconds: 185,
          closedAtIso: "2026-12-22T08:25:00.000Z",
          closeReason: "manual",
        },
        {
          id: "btr-03",
          symbol: "XAUUSD",
          side: "BUY",
          volumeLots: 0.5,
          entryPrice: 2641.8,
          exitPrice: 2643.7,
          realizedPnlUsd: 95,
          holdSeconds: 310,
          closedAtIso: "2026-12-22T08:35:00.000Z",
          closeReason: "manual",
        },
      ],
      createdAtIso: "2026-12-22T07:58:00.000Z",
    },
    {
      accountCode: "BTL-914522",
      tenantId: "tenant-alpha",
      traderId: "trader-alex",
      battleType: "arena",
      battleId: "ar-1v1-live",
      battleTitle: "1v1 Rapid Duel — Multi-Asset",
      modeLabel: "1v1 Arena Duel (30m)",
      status: "ACTIVE",
      startingBalanceUsd: 10000,
      balanceUsd: 10148,
      equityUsd: 10218,
      peakEquityUsd: 10240,
      hwmTimestampMs: nowMs - 450000,
      maxIntradayDrawdownPct: 0.7,
      maxAllowedDrawdownPct: 5,
      leverage: 100,
      minTradesRequired: 1,
      allowedSymbols: "ALL",
      remainingSeconds: 1140,
      opponentHandle: "@maya_bullion",
      opponentReturnPct: 1.74,
      currentRank: 1,
      totalParticipants: 2,
      positions: [
        {
          id: "bpos-02",
          symbol: "US100",
          side: "BUY",
          orderType: "MARKET",
          volumeLots: 0.25,
          entryPrice: 20828.5,
          currentPrice: 20842.5,
          stopLoss: 20795.0,
          takeProfit: 20885.0,
          floatingPnlUsd: 70,
          openedAtIso: "2026-12-22T08:57:00.000Z",
          holdSeconds: 410,
        },
      ],
      closedTrades: [
        {
          id: "btr-04",
          symbol: "EURUSD",
          side: "SELL",
          volumeLots: 1.0,
          entryPrice: 1.0877,
          exitPrice: 1.0862,
          realizedPnlUsd: 148,
          holdSeconds: 260,
          closedAtIso: "2026-12-22T08:54:00.000Z",
          closeReason: "manual",
        },
      ],
      createdAtIso: "2026-12-22T08:50:00.000Z",
    },
    {
      accountCode: "BTL-204199",
      tenantId: "tenant-alpha",
      traderId: "trader-alex",
      battleType: "tournament",
      battleId: "tr-btc-finished",
      battleTitle: "BTCUSD Weekend Breakout Sprint",
      modeLabel: "Single-Market Sprint (BTCUSD)",
      status: "SETTLED",
      startingBalanceUsd: 10000,
      balanceUsd: 10740,
      equityUsd: 10740,
      peakEquityUsd: 10790,
      hwmTimestampMs: nowMs - 86200000,
      maxIntradayDrawdownPct: 1.9,
      maxAllowedDrawdownPct: 8,
      leverage: 50,
      minTradesRequired: 3,
      allowedSymbols: ["BTCUSD"],
      remainingSeconds: 0,
      opponentHandle: "@omar_perp (#1)",
      opponentReturnPct: 12.9,
      currentRank: 2,
      totalParticipants: 160,
      positions: [],
      closedTrades: [
        {
          id: "btr-05",
          symbol: "BTCUSD",
          side: "BUY",
          volumeLots: 0.4,
          entryPrice: 94200,
          exitPrice: 96050,
          realizedPnlUsd: 740,
          holdSeconds: 1840,
          closedAtIso: "2026-12-21T19:59:59.000Z",
          closeReason: "auto_flatten",
        },
      ],
      createdAtIso: "2026-12-21T18:00:00.000Z",
      settlementSummary: {
        finalRank: 2,
        finalReturnPct: 7.4,
        payoutUsd: 960,
        eloBefore: 1366,
        eloAfter: 1384,
        eloDelta: 18,
        seasonPointsEarned: 140,
        autoFlattenedCount: 1,
        settledAtIso: "2026-12-21T20:00:02.000Z",
      },
    },
    {
      accountCode: "BTL-620411",
      tenantId: "tenant-alpha",
      traderId: "trader-alex",
      battleType: "arena",
      battleId: "ar-2v2-squad",
      battleTitle: "2v2 Squad Clash — Apex Duo vs Quant Bears",
      modeLabel: "2v2 Squad Battle (1h)",
      status: "ACTIVE",
      startingBalanceUsd: 10000,
      balanceUsd: 10480,
      equityUsd: 10640,
      peakEquityUsd: 10690,
      hwmTimestampMs: nowMs - 320000,
      maxIntradayDrawdownPct: 1.15,
      maxAllowedDrawdownPct: 5,
      maxDailyDrawdownPct: 5,
      maxOverallDrawdownPct: 5,
      leverage: 100,
      minTradesRequired: 1,
      allowedSymbols: "ALL",
      remainingSeconds: 1920,
      opponentHandle: "Quant Bears Squad",
      opponentReturnPct: 0.45,
      squadContext: {
        squadName: "Apex Duo (Team A)",
        rivalSquadName: "Quant Bears (Team B)",
        rivalSquadReturnPct: 0.45,
        members: [
          {
            traderId: "trader-alex",
            handle: "@alexrivera",
            displayName: "Alex Rivera",
            returnPct: 6.4,
            equityUsd: 10640,
            status: "ACTIVE",
            isCurrentUser: true,
          },
          {
            traderId: "tr-kaito",
            handle: "@kaito_fx",
            displayName: "Kaito Tanaka",
            returnPct: -5.0,
            equityUsd: 9500,
            status: "BREACHED",
          },
        ],
      },
      currentRank: 1,
      totalParticipants: 4,
      positions: [
        {
          id: "bpos-03",
          symbol: "XAUUSD",
          side: "BUY",
          orderType: "MARKET",
          volumeLots: 0.5,
          entryPrice: 2645.2,
          currentPrice: 2648.4,
          stopLoss: 2640.0,
          takeProfit: 2659.0,
          floatingPnlUsd: 160,
          openedAtIso: "2026-12-22T08:48:00.000Z",
          holdSeconds: 740,
        },
      ],
      closedTrades: [
        {
          id: "btr-06",
          symbol: "US100",
          side: "BUY",
          volumeLots: 0.4,
          entryPrice: 20782.5,
          exitPrice: 20842.5,
          realizedPnlUsd: 480,
          holdSeconds: 615,
          closedAtIso: "2026-12-22T08:44:00.000Z",
          closeReason: "tp_hit",
        },
      ],
      createdAtIso: "2026-12-22T08:30:00.000Z",
    },
    {
      accountCode: "BTL-731804",
      tenantId: "tenant-alpha",
      traderId: "trader-alex",
      battleType: "tournament",
      battleId: "tr-us100-soon",
      battleTitle: "NASDAQ (US100) NY Open Power Sprint",
      modeLabel: "Single-Market Sprint (US100 Only)",
      status: "STANDBY",
      startingBalanceUsd: 10000,
      balanceUsd: 10000,
      equityUsd: 10000,
      peakEquityUsd: 10000,
      hwmTimestampMs: nowMs,
      maxIntradayDrawdownPct: 0,
      maxAllowedDrawdownPct: 6,
      maxDailyDrawdownPct: 4,
      maxOverallDrawdownPct: 6,
      leverage: 100,
      minTradesRequired: 3,
      allowedSymbols: ["US100"],
      remainingSeconds: 5400,
      opponentHandle: "@ny_open_desk",
      opponentReturnPct: 0,
      currentRank: 1,
      totalParticipants: 189,
      positions: [],
      closedTrades: [],
      createdAtIso: "2026-12-22T08:55:00.000Z",
    },
  ];

  const wallet: BattleWalletState = {
    availableUsd: 640,
    escrowedUsd: 40,
    withdrawableUsd: 590,
    lifetimeWinningsUsd: 2480,
    kycVerified: true,
    transactions: [
      {
        id: "btx-06",
        type: "withdrawal",
        amountUsd: -180,
        status: "pending",
        rail: "USDT_TRC20",
        description: "Battle Winnings Withdrawal Request (USDT TRC20 — Pending Prop Admin Approval)",
        createdAtIso: "2026-12-22T08:45:00.000Z",
      },
      {
        id: "btx-01",
        type: "prize_payout",
        amountUsd: 960,
        status: "completed",
        rail: "INTERNAL",
        description: "2nd Place Prize — BTCUSD Weekend Breakout Sprint",
        createdAtIso: "2026-12-21T20:00:05.000Z",
      },
      {
        id: "btx-02",
        type: "entry_escrow",
        amountUsd: -15,
        status: "completed",
        rail: "INTERNAL",
        description: "Entry Fee Escrowed — Gold (XAUUSD) London Power Sprint",
        createdAtIso: "2026-12-22T07:58:00.000Z",
      },
      {
        id: "btx-03",
        type: "entry_escrow",
        amountUsd: -25,
        status: "completed",
        rail: "INTERNAL",
        description: "Arena Duel Stake Escrowed — 1v1 Rapid Duel",
        createdAtIso: "2026-12-22T08:50:00.000Z",
      },
      {
        id: "btx-04",
        type: "referral_bonus",
        amountUsd: 30,
        status: "completed",
        rail: "INTERNAL",
        description: "Refer-and-Earn Bonus — 2 qualified traders joined Battles",
        createdAtIso: "2026-12-20T14:12:00.000Z",
      },
      {
        id: "btx-05",
        type: "withdrawal",
        amountUsd: -350,
        status: "paid",
        rail: "USDT_TRC20",
        description: "Battle Winnings Withdrawal (USDT TRC20)",
        createdAtIso: "2026-12-19T11:30:00.000Z",
      },
    ],
  };

  const referrals: BattleReferralState = {
    referralCode: "ALEX-BTL-26",
    invitedCount: 14,
    qualifiedCount: 9,
    totalEarnedUsd: 215,
    entries: [
      {
        id: "ref-01",
        referredHandle: "@jules_fx",
        joinedAtIso: "2026-12-20T10:15:00.000Z",
        battlesPlayed: 6,
        bonusEarnedUsd: 45,
        status: "qualified",
      },
      {
        id: "ref-02",
        referredHandle: "@priya_gold",
        joinedAtIso: "2026-12-19T17:40:00.000Z",
        battlesPlayed: 11,
        bonusEarnedUsd: 60,
        status: "qualified",
      },
      {
        id: "ref-03",
        referredHandle: "@marco_nq",
        joinedAtIso: "2026-12-22T06:30:00.000Z",
        battlesPlayed: 1,
        bonusEarnedUsd: 15,
        status: "active",
      },
    ],
  };

  const traderProfile: TraderBattleProfile = {
    traderId: "trader-alex",
    handle: "@alexrivera",
    displayName: "Alex Rivera",
    eloRating: 1384,
    eloPeak: 1418,
    wins: 19,
    losses: 8,
    seasonPoints: 1420,
    seasonRank: 4,
  };

  const seasonLeaderboard: SeasonStandingRow[] = [
    {
      traderId: "tr-soren",
      handle: "@soren_macro",
      displayName: "Soren Lindqvist",
      country: "SE",
      seasonPoints: 2340,
      eloRating: 1622,
      wins: 34,
      losses: 9,
      winRatePct: 79.1,
      bestReturnPct: 24.8,
      championshipsPlayed: 2,
      hasDoublePointsBoost: true,
    },
    {
      traderId: "tr-nina",
      handle: "@nina_vol",
      displayName: "Nina Alverez",
      country: "ES",
      seasonPoints: 1985,
      eloRating: 1574,
      wins: 29,
      losses: 11,
      winRatePct: 72.5,
      bestReturnPct: 19.2,
      championshipsPlayed: 2,
      hasDoublePointsBoost: true,
    },
    {
      traderId: "tr-omar",
      handle: "@omar_perp",
      displayName: "Omar Haddad",
      country: "AE",
      seasonPoints: 1690,
      eloRating: 1540,
      wins: 24,
      losses: 10,
      winRatePct: 70.6,
      bestReturnPct: 16.4,
      championshipsPlayed: 1,
      hasDoublePointsBoost: true,
    },
    {
      traderId: "trader-alex",
      handle: "@alexrivera",
      displayName: "Alex Rivera",
      country: "US",
      seasonPoints: 1420,
      eloRating: 1384,
      wins: 19,
      losses: 8,
      winRatePct: 70.4,
      bestReturnPct: 12.1,
      championshipsPlayed: 1,
      hasDoublePointsBoost: false,
      isCurrentUser: true,
    },
    {
      traderId: "tr-maya",
      handle: "@maya_bullion",
      displayName: "Maya Patel",
      country: "SG",
      seasonPoints: 1310,
      eloRating: 1495,
      wins: 22,
      losses: 11,
      winRatePct: 66.7,
      bestReturnPct: 11.4,
      championshipsPlayed: 1,
      hasDoublePointsBoost: false,
    },
    {
      traderId: "tr-lucas",
      handle: "@lucas_tape",
      displayName: "Lucas Meyer",
      country: "CH",
      seasonPoints: 1140,
      eloRating: 1410,
      wins: 17,
      losses: 12,
      winRatePct: 58.6,
      bestReturnPct: 9.8,
      championshipsPlayed: 1,
      hasDoublePointsBoost: false,
    },
  ];

  const integrityFlags: IntegrityFlagItem[] = [
    {
      id: "iflag-01",
      tenantId: "tenant-alpha",
      battleTitle: "Weekly Grand Prix — Pro Cup #48",
      accountCode: "BTL-771904",
      traderHandle: "@mirror_bot9",
      ruleTriggered: "cross_account_hedging",
      severity: "high",
      evidenceSummary:
        "94% opposite-side execution overlap with @shadow_acct2 on XAUUSD within 320ms window.",
      status: "open",
      detectedAtIso: "2026-12-22T07:44:00.000Z",
    },
    {
      id: "iflag-02",
      tenantId: "tenant-alpha",
      battleTitle: "Gold (XAUUSD) London Power Sprint",
      accountCode: "BTL-492418",
      traderHandle: "@tick_flash",
      ruleTriggered: "latency_tick_scalp",
      severity: "medium",
      evidenceSummary:
        "4 consecutive fills closed in 2.4s average hold time during CPI print (below 20s firm guard).",
      status: "open",
      detectedAtIso: "2026-12-22T08:31:00.000Z",
    },
  ];

  return {
    version: 1,
    globalPolicy,
    tenantConfigs,
    requests,
    tournaments,
    arenaRooms,
    demoAccounts,
    wallet,
    referrals,
    traderProfile,
    seasonLeaderboard,
    integrityFlags,
    quotes: buildInitialQuotesMap(),
  };
}

// ============================================================================
// REACTIVE CROSS-APP STORE (localStorage + CustomEvent)
// ============================================================================

const STORAGE_KEY = "pfaas_bynix_battles_suite_v1";
const SYNC_EVENT = "pfaas-bynix-battles-suite-updated";

let storeState: BattlesSuiteStoreState | null = null;
let storeVersion = 1;
const listeners = new Set<() => void>();
let storageListenerBound = false;

function loadStateFromStorage(): BattlesSuiteStoreState {
  if (typeof window === "undefined") {
    return createInitialBattlesSuiteState();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return createInitialBattlesSuiteState();
    }
    const parsed = JSON.parse(raw) as Partial<BattlesSuiteStoreState>;
    const fallback = createInitialBattlesSuiteState();
    return {
      ...fallback,
      ...parsed,
      globalPolicy: { ...fallback.globalPolicy, ...(parsed.globalPolicy ?? {}) },
      tenantConfigs: { ...fallback.tenantConfigs, ...(parsed.tenantConfigs ?? {}) },
      quotes: { ...fallback.quotes, ...(parsed.quotes ?? {}) },
    };
  } catch {
    return createInitialBattlesSuiteState();
  }
}

function ensureStore(): BattlesSuiteStoreState {
  if (!storeState) {
    storeState = loadStateFromStorage();
  }
  if (typeof window !== "undefined" && !storageListenerBound) {
    storageListenerBound = true;
    const reload = () => {
      storeState = loadStateFromStorage();
      storeVersion += 1;
      for (const listener of listeners) listener();
    };
    window.addEventListener("storage", (event) => {
      if (event.key === STORAGE_KEY) reload();
    });
    window.addEventListener(SYNC_EVENT, reload);
  }
  return storeState;
}

function commitState(next: BattlesSuiteStoreState): void {
  storeState = next;
  storeVersion += 1;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(SYNC_EVENT));
    } catch {
      // Ignore quota errors in sandboxed preview
    }
  }
  for (const listener of listeners) listener();
}

export function getBattlesSuiteSnapshot(): BattlesSuiteStoreState {
  return ensureStore();
}

export function getBattlesSuiteVersion(): number {
  ensureStore();
  return storeVersion;
}

export function subscribeBattlesSuite(listener: () => void): () => void {
  ensureStore();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function ensureTenantBattlesConfig(
  state: BattlesSuiteStoreState,
  tenantId: string,
  tenantName?: string,
): TenantBattlesSuiteConfig {
  const existing = state.tenantConfigs[tenantId];
  if (existing) {
    if (tenantName && existing.tenantName !== tenantName) {
      return { ...existing, tenantName };
    }
    return existing;
  }
  return createDefaultTenantBattlesConfig(
    tenantId,
    tenantName ?? tenantId,
    "growth",
    true,
  );
}

// ============================================================================
// PLATFORM SUPER ADMIN MUTATIONS
// ============================================================================

export function updatePlatformBattlesGlobalPolicy(
  patch: Partial<BattlesGlobalPolicy>,
): BattlesSuiteStoreState {
  const current = ensureStore();
  const next: BattlesSuiteStoreState = {
    ...current,
    globalPolicy: {
      ...current.globalPolicy,
      ...patch,
      defaultAntiAbuse: {
        ...current.globalPolicy.defaultAntiAbuse,
        ...(patch.defaultAntiAbuse ?? {}),
      },
      updatedAt: new Date().toISOString(),
    },
  };
  commitState(next);
  return next;
}

export function updatePlatformTenantBattlesProvisioning(
  tenantId: string,
  tenantName: string,
  patch: Partial<
    Pick<
      TenantBattlesSuiteConfig,
      | "moduleProvisioned"
      | "provisionedSubModules"
      | "maxEntryFeeCapUsd"
      | "maxRakeCapPct"
      | "platformRevSharePct"
      | "maxCustomCapacityCap"
    >
  >,
): BattlesSuiteStoreState {
  const current = ensureStore();
  const existing = ensureTenantBattlesConfig(current, tenantId, tenantName);
  const nextProvisionedSubs: Record<BattleSubModuleId, boolean> = {
    ...existing.provisionedSubModules,
    ...(patch.provisionedSubModules ?? {}),
  };
  // Automatically disable firm toggle for any sub-module revoked by platform admin
  const nextFirmSubs: Record<BattleSubModuleId, boolean> = { ...existing.firmEnabledSubModules };
  for (const id of ALL_BATTLE_SUB_MODULE_IDS) {
    if (!nextProvisionedSubs[id]) {
      nextFirmSubs[id] = false;
    } else if (patch.provisionedSubModules && patch.provisionedSubModules[id] && !existing.provisionedSubModules[id]) {
      // Newly provisioned sub-modules default ON for quick activation
      nextFirmSubs[id] = true;
    }
  }
  const nextModuleProvisioned = patch.moduleProvisioned ?? existing.moduleProvisioned;
  const updatedConfig: TenantBattlesSuiteConfig = {
    ...existing,
    ...patch,
    moduleProvisioned: nextModuleProvisioned,
    provisionedSubModules: nextProvisionedSubs,
    firmEnabledForTraders: nextModuleProvisioned ? existing.firmEnabledForTraders : false,
    firmEnabledSubModules: nextFirmSubs,
    updatedAt: new Date().toISOString(),
  };

  const next: BattlesSuiteStoreState = {
    ...current,
    tenantConfigs: {
      ...current.tenantConfigs,
      [tenantId]: updatedConfig,
    },
  };
  commitState(next);
  return next;
}

export function decideBattlesSubModuleRequest(
  requestId: string,
  decision: "approved" | "declined",
  reviewedBy: string,
  reviewNote?: string,
): BattlesSuiteStoreState {
  const current = ensureStore();
  const target = current.requests.find((r) => r.id === requestId);
  if (!target) return current;

  const updatedRequests = current.requests.map((r) =>
    r.id === requestId
      ? {
          ...r,
          status: decision,
          reviewedBy,
          reviewNote: reviewNote?.trim() || (decision === "approved" ? "Approved by Platform Admin." : "Declined."),
          reviewedAt: new Date().toISOString(),
        }
      : r,
  );

  let nextConfigs = current.tenantConfigs;
  if (decision === "approved") {
    const cfg = ensureTenantBattlesConfig(current, target.tenantId, target.tenantName);
    const nextCfg: TenantBattlesSuiteConfig = {
      ...cfg,
      provisionedSubModules: { ...cfg.provisionedSubModules },
      firmEnabledSubModules: { ...cfg.firmEnabledSubModules },
      updatedAt: new Date().toISOString(),
    };

    if (target.requestType === "enable_module") {
      nextCfg.moduleProvisioned = true;
      nextCfg.firmEnabledForTraders = true;
      nextCfg.provisionedSubModules.scheduled_tournaments = true;
      nextCfg.provisionedSubModules.battle_web_terminal = true;
      nextCfg.provisionedSubModules.elo_season_leagues = true;
      nextCfg.firmEnabledSubModules.scheduled_tournaments = true;
      nextCfg.firmEnabledSubModules.battle_web_terminal = true;
      nextCfg.firmEnabledSubModules.elo_season_leagues = true;
    } else if (target.requestType === "enable_sub_module" && target.subModuleId) {
      nextCfg.moduleProvisioned = true;
      nextCfg.provisionedSubModules[target.subModuleId] = true;
      nextCfg.firmEnabledSubModules[target.subModuleId] = true;
      if (target.subModuleId === "squad_battles") {
        nextCfg.enabledArenaModes = {
          ...nextCfg.enabledArenaModes,
          "2v2_squad": true,
          "4v4_squad": true,
        };
      }
    } else if (target.requestType === "raise_entry_cap" && target.requestedValue) {
      nextCfg.maxEntryFeeCapUsd = Math.max(nextCfg.maxEntryFeeCapUsd, target.requestedValue);
    } else if (target.requestType === "raise_capacity_cap" && target.requestedValue) {
      nextCfg.maxCustomCapacityCap = Math.max(nextCfg.maxCustomCapacityCap, target.requestedValue);
    }

    nextConfigs = { ...current.tenantConfigs, [target.tenantId]: nextCfg };
  }

  const next: BattlesSuiteStoreState = {
    ...current,
    tenantConfigs: nextConfigs,
    requests: updatedRequests,
  };
  commitState(next);
  return next;
}

// ============================================================================
// PROP FIRM ADMIN MUTATIONS
// ============================================================================

export function updateFirmBattlesConfig(
  tenantId: string,
  tenantName: string,
  patch: Partial<
    Omit<
      TenantBattlesSuiteConfig,
      | "tenantId"
      | "tenantName"
      | "moduleProvisioned"
      | "provisionedSubModules"
      | "maxEntryFeeCapUsd"
      | "maxRakeCapPct"
      | "platformRevSharePct"
      | "maxCustomCapacityCap"
    >
  >,
): BattlesSuiteStoreState {
  const current = ensureStore();
  const existing = ensureTenantBattlesConfig(current, tenantId, tenantName);

  const nextFirmSubs: Record<BattleSubModuleId, boolean> = {
    ...existing.firmEnabledSubModules,
    ...(patch.firmEnabledSubModules ?? {}),
  };
  // Enforce platform provisioning ceiling: firm cannot enable unprovisioned sub-module
  for (const id of ALL_BATTLE_SUB_MODULE_IDS) {
    if (!existing.provisionedSubModules[id]) {
      nextFirmSubs[id] = false;
    }
  }

  const updated: TenantBattlesSuiteConfig = {
    ...existing,
    ...patch,
    firmEnabledForTraders: existing.moduleProvisioned
      ? (patch.firmEnabledForTraders ?? existing.firmEnabledForTraders)
      : false,
    firmEnabledSubModules: nextFirmSubs,
    enabledTiers: { ...existing.enabledTiers, ...(patch.enabledTiers ?? {}) },
    enabledArenaModes: { ...existing.enabledArenaModes, ...(patch.enabledArenaModes ?? {}) },
    antiAbuse: { ...existing.antiAbuse, ...(patch.antiAbuse ?? {}) },
    firmMaxEntryFeeUsd: Math.min(
      existing.maxEntryFeeCapUsd,
      Math.max(0, patch.firmMaxEntryFeeUsd ?? existing.firmMaxEntryFeeUsd),
    ),
    firmRakePct: Math.min(
      existing.maxRakeCapPct,
      Math.max(0, patch.firmRakePct ?? existing.firmRakePct),
    ),
    maxHostedCapacity: Math.min(
      existing.maxCustomCapacityCap,
      Math.max(10, patch.maxHostedCapacity ?? existing.maxHostedCapacity),
    ),
    updatedAt: new Date().toISOString(),
  };

  const next: BattlesSuiteStoreState = {
    ...current,
    tenantConfigs: {
      ...current.tenantConfigs,
      [tenantId]: updated,
    },
  };
  commitState(next);
  return next;
}

export function submitFirmBattlesRequest(input: {
  tenantId: string;
  tenantName: string;
  requestedBy: string;
  requestType: BattlesRequestType;
  subModuleId?: BattleSubModuleId;
  requestedValue?: number;
  justification: string;
}): BattlesSubModuleRequest {
  const current = ensureStore();
  const req: BattlesSubModuleRequest = {
    id: `breq-${Date.now().toString(36)}`,
    tenantId: input.tenantId,
    tenantName: input.tenantName,
    requestedBy: input.requestedBy,
    requestType: input.requestType,
    subModuleId: input.subModuleId,
    requestedValue: input.requestedValue,
    justification: input.justification.trim(),
    status: "pending",
    createdAt: new Date().toISOString(),
  };
  commitState({
    ...current,
    requests: [req, ...current.requests],
  });
  return req;
}

export function launchScheduledTournament(input: {
  tenantId: string;
  title: string;
  subtitle: string;
  tier: TournamentTierId;
  status: "live" | "coming_soon";
  entryFeeUsd: number;
  prizePoolUsd: number;
  startingBalanceUsd: number;
  maxDrawdownPct: number;
  maxDailyDrawdownPct?: number;
  maxOverallDrawdownPct?: number;
  leverage: number;
  minTradesRequired: number;
  allowedSymbols: string[] | "ALL";
  durationLabel: string;
  scheduledStartLabel?: string;
  maxCapacity: number;
  seasonPointsMultiplier?: number;
  isCommunityHosted?: boolean;
  hostHandle?: string;
  isPrivate?: boolean;
  passwordProtected?: boolean;
  prizeSplitPreset?: "winner_all" | "top3_60_30_10" | "top10_tiered";
}): ScheduledTournament {
  const current = ensureStore();
  const mult =
    input.seasonPointsMultiplier ??
    (input.tier === "monthly_championship" ? 2 : 1);

  const prizeBreakdown: TournamentPrizeRow[] =
    input.prizeSplitPreset === "winner_all"
      ? [{ place: "1st", pct: 100, amountUsd: input.prizePoolUsd, seasonPoints: 200 * mult }]
      : input.prizeSplitPreset === "top3_60_30_10"
        ? [
            { place: "1st", pct: 60, amountUsd: Math.round(input.prizePoolUsd * 0.6), seasonPoints: 220 * mult },
            { place: "2nd", pct: 30, amountUsd: Math.round(input.prizePoolUsd * 0.3), seasonPoints: 150 * mult },
            { place: "3rd", pct: 10, amountUsd: Math.round(input.prizePoolUsd * 0.1), seasonPoints: 100 * mult },
          ]
        : [
            { place: "1st", pct: 40, amountUsd: Math.round(input.prizePoolUsd * 0.4), seasonPoints: 250 * mult },
            { place: "2nd", pct: 25, amountUsd: Math.round(input.prizePoolUsd * 0.25), seasonPoints: 175 * mult },
            { place: "3rd", pct: 15, amountUsd: Math.round(input.prizePoolUsd * 0.15), seasonPoints: 125 * mult },
            { place: "4th - 10th", pct: 20, amountUsd: Math.round(input.prizePoolUsd * 0.2), seasonPoints: 75 * mult },
          ];

  const cleanOverallDd = Math.max(1, Math.min(50, input.maxOverallDrawdownPct ?? input.maxDrawdownPct));
  const cleanDailyDd = Math.max(1, Math.min(cleanOverallDd, input.maxDailyDrawdownPct ?? Math.max(2, Math.round(cleanOverallDd * 0.65))));

  const tournament: ScheduledTournament = {
    id: `tr-${Date.now().toString(36)}`,
    tenantId: input.tenantId,
    title: input.title.trim(),
    subtitle: input.subtitle.trim(),
    tier: input.tier,
    status: input.status,
    entryFeeUsd: Math.max(0, input.entryFeeUsd),
    prizePoolUsd: Math.max(0, input.prizePoolUsd),
    startingBalanceUsd: Math.max(1000, input.startingBalanceUsd),
    maxDrawdownPct: cleanOverallDd,
    maxDailyDrawdownPct: cleanDailyDd,
    maxOverallDrawdownPct: cleanOverallDd,
    leverage: Math.max(10, Math.min(200, input.leverage)),
    minTradesRequired: Math.max(1, input.minTradesRequired),
    allowedSymbols: input.allowedSymbols,
    durationLabel: input.durationLabel,
    scheduledStartLabel: input.scheduledStartLabel?.trim() || (input.status === "live" ? "Live Now" : "Starts in 4h"),
    startsAtIso: new Date().toISOString(),
    endsAtIso: new Date(Date.now() + 7200 * 1000).toISOString(),
    countdownSeconds: input.status === "live" ? 7200 : 14400,
    participantsCount: input.isCommunityHosted ? 1 : 0,
    maxCapacity: Math.max(2, Math.min(500, input.maxCapacity)),
    seasonPointsMultiplier: mult,
    prizeBreakdown,
    isCommunityHosted: input.isCommunityHosted,
    hostHandle: input.hostHandle,
    isPrivate: input.isPrivate,
    inviteCode: input.isCommunityHosted ? generateInviteCode(input.title) : undefined,
    passwordProtected: input.passwordProtected,
    leaderboard: [],
  };

  commitState({
    ...current,
    tournaments: [tournament, ...current.tournaments],
  });
  return tournament;
}

export function resolveIntegrityFlag(
  flagId: string,
  resolution: "cleared" | "disqualified",
): BattlesSuiteStoreState {
  const current = ensureStore();
  const next: BattlesSuiteStoreState = {
    ...current,
    integrityFlags: current.integrityFlags.map((f) =>
      f.id === flagId ? { ...f, status: resolution } : f,
    ),
  };
  commitState(next);
  return next;
}

// ============================================================================
// TRADER INTERACTIVE MUTATIONS (LOBBY, ARENA, TERMINAL, WALLET, HOST)
// ============================================================================

export function joinScheduledTournament(
  tournamentId: string,
): { ok: boolean; error?: string; needsDepositUsd?: number; account?: BattleDemoAccount } {
  const current = ensureStore();
  const tournament = current.tournaments.find((t) => t.id === tournamentId);
  if (!tournament) return { ok: false, error: "Tournament not found." };
  if (tournament.status === "finished") {
    return { ok: false, error: "This tournament has already finished." };
  }

  const existing = current.demoAccounts.find(
    (a) => a.battleType === "tournament" && a.battleId === tournamentId,
  );
  if (existing) {
    return { ok: true, account: existing };
  }

  if (tournament.participantsCount >= tournament.maxCapacity) {
    return { ok: false, error: "Tournament capacity is full." };
  }

  if (tournament.entryFeeUsd > current.wallet.availableUsd) {
    return {
      ok: false,
      error: `Insufficient Battle Wallet balance ($${current.wallet.availableUsd.toFixed(2)} available vs $${tournament.entryFeeUsd} entry).`,
      needsDepositUsd: Math.ceil(tournament.entryFeeUsd - current.wallet.availableUsd),
    };
  }

  const accountCode = generateBattleAccountCode();
  const nowIso = new Date().toISOString();
  const accountStatus: BattleDemoAccount["status"] =
    tournament.status === "live" ? "ACTIVE" : "STANDBY";

  const newAccount: BattleDemoAccount = {
    accountCode,
    tenantId: tournament.tenantId,
    traderId: current.traderProfile.traderId,
    battleType: "tournament",
    battleId: tournament.id,
    battleTitle: tournament.title,
    modeLabel:
      tournament.allowedSymbols === "ALL"
        ? `${TOURNAMENT_TIER_CATALOG.find((t) => t.id === tournament.tier)?.label ?? "Tournament"} (All Markets)`
        : `Single-Market (${tournament.allowedSymbols.join(", ")})`,
    status: accountStatus,
    startingBalanceUsd: tournament.startingBalanceUsd,
    balanceUsd: tournament.startingBalanceUsd,
    equityUsd: tournament.startingBalanceUsd,
    peakEquityUsd: tournament.startingBalanceUsd,
    hwmTimestampMs: Date.now(),
    maxIntradayDrawdownPct: 0,
    maxAllowedDrawdownPct: tournament.maxDrawdownPct,
    maxDailyDrawdownPct: tournament.maxDailyDrawdownPct ?? Math.max(2, Math.round(tournament.maxDrawdownPct * 0.65)),
    maxOverallDrawdownPct: tournament.maxOverallDrawdownPct ?? tournament.maxDrawdownPct,
    leverage: tournament.leverage,
    minTradesRequired: tournament.minTradesRequired,
    allowedSymbols: tournament.allowedSymbols,
    remainingSeconds: Math.max(600, tournament.countdownSeconds),
    opponentHandle: tournament.leaderboard[0]?.handle ?? "@leader",
    opponentReturnPct: tournament.leaderboard[0]?.returnPct ?? 0,
    currentRank: tournament.participantsCount + 1,
    totalParticipants: tournament.participantsCount + 1,
    positions: [],
    closedTrades: [],
    createdAtIso: nowIso,
  };

  const newEntry: BattleLeaderboardEntry = {
    traderId: current.traderProfile.traderId,
    handle: current.traderProfile.handle,
    displayName: current.traderProfile.displayName,
    country: "US",
    accountCode,
    startingBalance: tournament.startingBalanceUsd,
    currentEquity: tournament.startingBalanceUsd,
    returnPct: 0,
    maxIntradayDrawdownPct: 0,
    winRatePct: 0,
    tradesCount: 0,
    hwmTimestampMs: Date.now(),
    status: accountStatus,
    eloRating: current.traderProfile.eloRating,
    isCurrentUser: true,
  };

  const nextWallet: BattleWalletState =
    tournament.entryFeeUsd > 0
      ? {
          ...current.wallet,
          availableUsd: current.wallet.availableUsd - tournament.entryFeeUsd,
          escrowedUsd: current.wallet.escrowedUsd + tournament.entryFeeUsd,
          transactions: [
            {
              id: `btx-${Date.now().toString(36)}`,
              type: "entry_escrow",
              amountUsd: -tournament.entryFeeUsd,
              status: "completed",
              rail: "INTERNAL",
              description: `Entry Fee Escrowed — ${tournament.title}`,
              createdAtIso: nowIso,
            },
            ...current.wallet.transactions,
          ],
        }
      : current.wallet;

  const nextTournaments = current.tournaments.map((t) =>
    t.id === tournamentId
      ? {
          ...t,
          participantsCount: t.participantsCount + 1,
          leaderboard: [...t.leaderboard, newEntry],
        }
      : t,
  );

  commitState({
    ...current,
    tournaments: nextTournaments,
    demoAccounts: [newAccount, ...current.demoAccounts],
    wallet: nextWallet,
  });

  return { ok: true, account: newAccount };
}

export function createOrMatchArenaRoom(input: {
  tenantId: string;
  mode: ArenaModeId;
  duration: ArenaDurationId;
  entryFeeUsd: number;
  allowedSymbols: string[] | "ALL";
  instantMatch?: boolean;
}): { ok: boolean; error?: string; room?: ArenaRoom; account?: BattleDemoAccount } {
  const current = ensureStore();
  if (input.entryFeeUsd > current.wallet.availableUsd) {
    return {
      ok: false,
      error: `Insufficient wallet balance ($${current.wallet.availableUsd.toFixed(2)} available vs $${input.entryFeeUsd} stake).`,
    };
  }

  const modeMeta = ARENA_MODE_CATALOG.find((m) => m.id === input.mode) ?? ARENA_MODE_CATALOG[0];
  const durMeta = ARENA_DURATION_CATALOG.find((d) => d.id === input.duration) ?? ARENA_DURATION_CATALOG[1];
  const cfg = ensureTenantBattlesConfig(current, input.tenantId);
  const rakePct = cfg.firmRakePct;
  const grossPot = input.entryFeeUsd * modeMeta.seats;
  const potUsd = Math.round(grossPot * (1 - rakePct / 100));
  const nowIso = new Date().toISOString();

  const rivalPool = [
    { id: "tr-rival-1", handle: "@vortex_fx", name: "Vortex Vance", elo: current.traderProfile.eloRating + 28 },
    { id: "tr-rival-2", handle: "@hana_quant", name: "Hana Sato", elo: current.traderProfile.eloRating - 19 },
    { id: "tr-rival-3", handle: "@diego_gold", name: "Diego Cruz", elo: current.traderProfile.eloRating + 44 },
    { id: "tr-rival-4", handle: "@chloe_nq", name: "Chloe Park", elo: current.traderProfile.eloRating - 36 },
    { id: "tr-rival-5", handle: "@tarik_btc", name: "Tarik Nassar", elo: current.traderProfile.eloRating + 14 },
    { id: "tr-rival-6", handle: "@leo_macro", name: "Leo Novak", elo: current.traderProfile.eloRating - 22 },
    { id: "tr-rival-7", handle: "@zara_pips", name: "Zara Mensah", elo: current.traderProfile.eloRating + 52 },
  ];

  const participants: ArenaParticipant[] = [
    {
      traderId: current.traderProfile.traderId,
      handle: current.traderProfile.handle,
      displayName: current.traderProfile.displayName,
      eloRating: current.traderProfile.eloRating,
      team: modeMeta.isSquad ? "A" : "FFA",
      ready: true,
      returnPct: 0,
      equity: cfg.defaultStartingBalanceUsd,
      maxDrawdownPct: 0,
      tradesCount: 0,
      status: input.instantMatch ? "ACTIVE" : "STANDBY",
    },
  ];

  if (input.instantMatch) {
    for (let i = 1; i < modeMeta.seats; i += 1) {
      const rival = rivalPool[(i - 1) % rivalPool.length];
      const team: ArenaParticipant["team"] = modeMeta.isSquad
        ? i < modeMeta.teamSize
          ? "A"
          : "B"
        : "FFA";
      participants.push({
        traderId: rival.id,
        handle: rival.handle,
        displayName: rival.name,
        eloRating: rival.elo,
        team,
        ready: true,
        returnPct: 0,
        equity: cfg.defaultStartingBalanceUsd,
        maxDrawdownPct: 0,
        tradesCount: 0,
        status: "ACTIVE",
      });
    }
  }

  const room: ArenaRoom = {
    id: `ar-${Date.now().toString(36)}`,
    tenantId: input.tenantId,
    title: `${modeMeta.shortLabel} — ${durMeta.label}`,
    mode: input.mode,
    duration: input.duration,
    entryFeeUsd: input.entryFeeUsd,
    potUsd,
    rakePct,
    startingBalanceUsd: cfg.defaultStartingBalanceUsd,
    maxDrawdownPct: Math.min(6, cfg.defaultMaxDrawdownPct),
    allowedSymbols: input.allowedSymbols,
    status: input.instantMatch ? "live" : "open",
    partyCode: generatePartyCode(),
    remainingSeconds: durMeta.minutes * 60,
    createdAt: nowIso,
    participants,
  };

  const squadContext: BattleSquadContext | undefined =
    modeMeta.isSquad && input.instantMatch
      ? {
          squadName: "Team A (Your Squad)",
          rivalSquadName: "Rival Squad B",
          rivalSquadReturnPct: 0,
          members: participants
            .filter((p) => p.team === "A")
            .map((p) => ({
              traderId: p.traderId,
              handle: p.handle,
              displayName: p.displayName,
              returnPct: p.returnPct,
              equityUsd: p.equity,
              status: p.status === "BREACHED" ? "BREACHED" : "ACTIVE",
              isCurrentUser: p.traderId === current.traderProfile.traderId,
            })),
        }
      : undefined;

  const accountCode = generateBattleAccountCode();
  const account: BattleDemoAccount = {
    accountCode,
    tenantId: input.tenantId,
    traderId: current.traderProfile.traderId,
    battleType: "arena",
    battleId: room.id,
    battleTitle: room.title,
    modeLabel: `${modeMeta.shortLabel} (${durMeta.label})`,
    status: input.instantMatch ? "ACTIVE" : "STANDBY",
    startingBalanceUsd: room.startingBalanceUsd,
    balanceUsd: room.startingBalanceUsd,
    equityUsd: room.startingBalanceUsd,
    peakEquityUsd: room.startingBalanceUsd,
    hwmTimestampMs: Date.now(),
    maxIntradayDrawdownPct: 0,
    maxAllowedDrawdownPct: room.maxDrawdownPct,
    leverage: cfg.defaultLeverage,
    minTradesRequired: 1,
    allowedSymbols: room.allowedSymbols,
    remainingSeconds: room.remainingSeconds,
    opponentHandle: input.instantMatch
      ? modeMeta.isSquad
        ? "Rival Squad B"
        : participants[1]?.handle ?? "@rival"
      : "Awaiting opponent",
    opponentReturnPct: 0,
    squadContext,
    currentRank: 1,
    totalParticipants: modeMeta.seats,
    positions: [],
    closedTrades: [],
    createdAtIso: nowIso,
  };

  const nextWallet: BattleWalletState =
    input.entryFeeUsd > 0
      ? {
          ...current.wallet,
          availableUsd: current.wallet.availableUsd - input.entryFeeUsd,
          escrowedUsd: current.wallet.escrowedUsd + input.entryFeeUsd,
          transactions: [
            {
              id: `btx-${Date.now().toString(36)}`,
              type: "entry_escrow",
              amountUsd: -input.entryFeeUsd,
              status: "completed",
              rail: "INTERNAL",
              description: `Arena Stake Escrowed — ${room.title}`,
              createdAtIso: nowIso,
            },
            ...current.wallet.transactions,
          ],
        }
      : current.wallet;

  commitState({
    ...current,
    arenaRooms: [room, ...current.arenaRooms],
    demoAccounts: [account, ...current.demoAccounts],
    wallet: nextWallet,
  });

  return { ok: true, room, account };
}

export function joinArenaRoomById(
  roomId: string,
): { ok: boolean; error?: string; account?: BattleDemoAccount } {
  const current = ensureStore();
  const room = current.arenaRooms.find((r) => r.id === roomId);
  if (!room) return { ok: false, error: "Arena room not found." };

  const existingAcct = current.demoAccounts.find(
    (a) => a.battleType === "arena" && a.battleId === roomId,
  );
  if (existingAcct) return { ok: true, account: existingAcct };

  if (room.entryFeeUsd > current.wallet.availableUsd) {
    return {
      ok: false,
      error: `Insufficient wallet balance ($${current.wallet.availableUsd.toFixed(2)} available vs $${room.entryFeeUsd} stake).`,
    };
  }

  const modeMeta = ARENA_MODE_CATALOG.find((m) => m.id === room.mode) ?? ARENA_MODE_CATALOG[0];
  const nowIso = new Date().toISOString();
  const team: ArenaParticipant["team"] = modeMeta.isSquad ? "A" : "FFA";

  const nextParticipants: ArenaParticipant[] = [
    ...room.participants,
    {
      traderId: current.traderProfile.traderId,
      handle: current.traderProfile.handle,
      displayName: current.traderProfile.displayName,
      eloRating: current.traderProfile.eloRating,
      team,
      ready: true,
      returnPct: 0,
      equity: room.startingBalanceUsd,
      maxDrawdownPct: 0,
      tradesCount: 0,
      status: "ACTIVE",
    },
  ];

  const accountCode = generateBattleAccountCode();
  const account: BattleDemoAccount = {
    accountCode,
    tenantId: room.tenantId,
    traderId: current.traderProfile.traderId,
    battleType: "arena",
    battleId: room.id,
    battleTitle: room.title,
    modeLabel: `${modeMeta.shortLabel} (${room.duration})`,
    status: "ACTIVE",
    startingBalanceUsd: room.startingBalanceUsd,
    balanceUsd: room.startingBalanceUsd,
    equityUsd: room.startingBalanceUsd,
    peakEquityUsd: room.startingBalanceUsd,
    hwmTimestampMs: Date.now(),
    maxIntradayDrawdownPct: 0,
    maxAllowedDrawdownPct: room.maxDrawdownPct,
    leverage: 100,
    minTradesRequired: 1,
    allowedSymbols: room.allowedSymbols,
    remainingSeconds: room.remainingSeconds,
    opponentHandle: modeMeta.isSquad ? "Rival Squad B" : room.participants[0]?.handle ?? "@rival",
    opponentReturnPct: 0,
    currentRank: 1,
    totalParticipants: modeMeta.seats,
    positions: [],
    closedTrades: [],
    createdAtIso: nowIso,
  };

  const nextWallet: BattleWalletState =
    room.entryFeeUsd > 0
      ? {
          ...current.wallet,
          availableUsd: current.wallet.availableUsd - room.entryFeeUsd,
          escrowedUsd: current.wallet.escrowedUsd + room.entryFeeUsd,
          transactions: [
            {
              id: `btx-${Date.now().toString(36)}`,
              type: "entry_escrow",
              amountUsd: -room.entryFeeUsd,
              status: "completed",
              rail: "INTERNAL",
              description: `Joined Arena Room — ${room.title}`,
              createdAtIso: nowIso,
            },
            ...current.wallet.transactions,
          ],
        }
      : current.wallet;

  commitState({
    ...current,
    arenaRooms: current.arenaRooms.map((r) =>
      r.id === roomId
        ? { ...r, status: "live", participants: nextParticipants }
        : r,
    ),
    demoAccounts: [account, ...current.demoAccounts],
    wallet: nextWallet,
  });

  return { ok: true, account };
}

export function fillArenaSquadRoster(
  roomId: string,
): { ok: boolean; error?: string; room?: ArenaRoom; account?: BattleDemoAccount } {
  const current = ensureStore();
  const room = current.arenaRooms.find((r) => r.id === roomId);
  if (!room) return { ok: false, error: "Arena room not found." };

  const modeMeta = ARENA_MODE_CATALOG.find((m) => m.id === room.mode) ?? ARENA_MODE_CATALOG[0];
  const rosterPool = [
    { id: "tr-ally-1", handle: "@hana_quant", name: "Hana Sato", elo: current.traderProfile.eloRating - 18 },
    { id: "tr-ally-2", handle: "@diego_gold", name: "Diego Cruz", elo: current.traderProfile.eloRating + 34 },
    { id: "tr-ally-3", handle: "@chloe_nq", name: "Chloe Park", elo: current.traderProfile.eloRating - 26 },
    { id: "tr-rival-a", handle: "@vortex_fx", name: "Vortex Vance", elo: current.traderProfile.eloRating + 22 },
    { id: "tr-rival-b", handle: "@tarik_btc", name: "Tarik Nassar", elo: current.traderProfile.eloRating + 11 },
    { id: "tr-rival-c", handle: "@leo_macro", name: "Leo Novak", elo: current.traderProfile.eloRating - 14 },
    { id: "tr-rival-d", handle: "@zara_pips", name: "Zara Mensah", elo: current.traderProfile.eloRating + 41 },
  ];

  const existingIds = new Set(room.participants.map((p) => p.traderId));
  const nextParticipants: ArenaParticipant[] = room.participants.map((p) => ({
    ...p,
    ready: true,
    status: "ACTIVE",
  }));

  let teamACount = nextParticipants.filter((p) => p.team === "A").length;
  let poolCursor = 0;

  while (nextParticipants.length < modeMeta.seats && poolCursor < rosterPool.length) {
    const cand = rosterPool[poolCursor];
    poolCursor += 1;
    if (existingIds.has(cand.id)) continue;
    existingIds.add(cand.id);

    const team: ArenaParticipant["team"] = modeMeta.isSquad
      ? teamACount < modeMeta.teamSize
        ? "A"
        : "B"
      : "FFA";
    if (team === "A") teamACount += 1;

    nextParticipants.push({
      traderId: cand.id,
      handle: cand.handle,
      displayName: cand.name,
      eloRating: cand.elo,
      team,
      ready: true,
      returnPct: 0,
      equity: room.startingBalanceUsd,
      maxDrawdownPct: 0,
      tradesCount: 0,
      status: "ACTIVE",
    });
  }

  const updatedRoom: ArenaRoom = {
    ...room,
    status: "live",
    participants: nextParticipants,
  };

  const squadContext: BattleSquadContext | undefined = modeMeta.isSquad
    ? {
        squadName: "Team A (Your Squad)",
        rivalSquadName: "Rival Squad B",
        rivalSquadReturnPct: 0,
        members: nextParticipants
          .filter((p) => p.team === "A")
          .map((p) => ({
            traderId: p.traderId,
            handle: p.handle,
            displayName: p.displayName,
            returnPct: p.returnPct,
            equityUsd: p.equity,
            status: "ACTIVE",
            isCurrentUser: p.traderId === current.traderProfile.traderId,
          })),
      }
    : undefined;

  let targetAccount = current.demoAccounts.find(
    (a) => a.battleType === "arena" && a.battleId === roomId,
  );
  if (targetAccount) {
    targetAccount = {
      ...targetAccount,
      status: "ACTIVE",
      opponentHandle: modeMeta.isSquad
        ? "Rival Squad B"
        : nextParticipants.find((p) => p.traderId !== current.traderProfile.traderId)?.handle ?? "@rival",
      squadContext: squadContext ?? targetAccount.squadContext,
    };
  }

  commitState({
    ...current,
    arenaRooms: current.arenaRooms.map((r) => (r.id === roomId ? updatedRoom : r)),
    demoAccounts: targetAccount
      ? current.demoAccounts.map((a) =>
          a.accountCode === targetAccount!.accountCode ? targetAccount! : a,
        )
      : current.demoAccounts,
  });

  return { ok: true, room: updatedRoom, account: targetAccount };
}

export function placeBattleTerminalOrder(
  accountCode: string,
  order: BattleOrderInput,
): { ok: boolean; error?: string; position?: BattleTerminalPosition } {
  const current = ensureStore();
  const account = current.demoAccounts.find((a) => a.accountCode === accountCode);
  if (!account) return { ok: false, error: "Battle demo account not found." };

  const quote = current.quotes[order.symbol];
  const validation = validateBattleOrder(account, order, quote);
  if (!validation.valid) {
    return { ok: false, error: validation.reason };
  }

  const entryPrice = order.side === "BUY" ? quote.ask : quote.bid;
  const spreadCostUsd = -Math.round(order.volumeLots * quote.spreadPips * 1.4 * 100) / 100;
  const newPos: BattleTerminalPosition = {
    id: `bpos-${Date.now().toString(36)}`,
    symbol: order.symbol,
    side: order.side,
    orderType: order.orderType,
    volumeLots: order.volumeLots,
    entryPrice,
    currentPrice: order.side === "BUY" ? quote.bid : quote.ask,
    stopLoss: order.stopLoss,
    takeProfit: order.takeProfit,
    floatingPnlUsd: spreadCostUsd,
    openedAtIso: new Date().toISOString(),
    holdSeconds: 0,
  };

  const nextPositions = [newPos, ...account.positions];
  const totalFloating = nextPositions.reduce((s, p) => s + p.floatingPnlUsd, 0);
  const nextEquity = Math.round((account.balanceUsd + totalFloating) * 100) / 100;

  const nextAccounts = current.demoAccounts.map((a) =>
    a.accountCode === accountCode
      ? { ...a, positions: nextPositions, equityUsd: nextEquity }
      : a,
  );

  commitState({ ...current, demoAccounts: nextAccounts });
  return { ok: true, position: newPos };
}

export function closeBattleTerminalPosition(
  accountCode: string,
  positionId: string,
  reason: BattleClosedTrade["closeReason"] = "manual",
): { ok: boolean; realizedPnlUsd?: number } {
  const current = ensureStore();
  const account = current.demoAccounts.find((a) => a.accountCode === accountCode);
  if (!account) return { ok: false };
  const pos = account.positions.find((p) => p.id === positionId);
  if (!pos) return { ok: false };

  const closed: BattleClosedTrade = {
    id: `btr-${Date.now().toString(36)}`,
    symbol: pos.symbol,
    side: pos.side,
    volumeLots: pos.volumeLots,
    entryPrice: pos.entryPrice,
    exitPrice: pos.currentPrice,
    realizedPnlUsd: pos.floatingPnlUsd,
    holdSeconds: Math.max(22, pos.holdSeconds),
    closedAtIso: new Date().toISOString(),
    closeReason: reason,
  };

  const remainingPositions = account.positions.filter((p) => p.id !== positionId);
  const nextBalance = Math.round((account.balanceUsd + closed.realizedPnlUsd) * 100) / 100;
  const remainingFloating = remainingPositions.reduce((s, p) => s + p.floatingPnlUsd, 0);
  const nextEquity = Math.round((nextBalance + remainingFloating) * 100) / 100;
  const nextPeak = Math.max(account.peakEquityUsd, nextEquity);

  const nextAccounts = current.demoAccounts.map((a) =>
    a.accountCode === accountCode
      ? {
          ...a,
          balanceUsd: nextBalance,
          equityUsd: nextEquity,
          peakEquityUsd: nextPeak,
          hwmTimestampMs: nextEquity >= account.peakEquityUsd ? Date.now() : a.hwmTimestampMs,
          positions: remainingPositions,
          closedTrades: [closed, ...a.closedTrades],
        }
      : a,
  );

  commitState({ ...current, demoAccounts: nextAccounts });
  return { ok: true, realizedPnlUsd: closed.realizedPnlUsd };
}

export function simulateBattleMarketTick(
  accountCode: string,
  directionBias: "favorable" | "adverse" | "neutral" = "neutral",
): BattleDemoAccount | null {
  const current = ensureStore();
  const account = current.demoAccounts.find((a) => a.accountCode === accountCode);
  if (!account || account.status !== "ACTIVE") return account ?? null;

  const nextQuotes: Record<string, BattleMarketQuote> = { ...current.quotes };
  for (const sym of Object.keys(nextQuotes)) {
    const q = nextQuotes[sym];
    const shockSign =
      directionBias === "favorable" ? 1 : directionBias === "adverse" ? -1 : Math.random() > 0.46 ? 1 : -1;
    const step = q.tickSize * (12 + Math.floor(Math.random() * 24)) * shockSign;
    const nextBid = Math.max(q.tickSize * 10, Math.round((q.bid + step) * 10000) / 10000);
    const spread = Math.max(q.tickSize, q.ask - q.bid);
    const nextAsk = Math.round((nextBid + spread) * 10000) / 10000;
    nextQuotes[sym] = {
      ...q,
      bid: nextBid,
      ask: nextAsk,
      candles: [...q.candles.slice(1), nextBid],
    };
  }

  const nextPositions = account.positions.map((pos) => {
    const q = nextQuotes[pos.symbol];
    if (!q) return pos;
    const mktPrice = pos.side === "BUY" ? q.bid : q.ask;
    const priceDiff = pos.side === "BUY" ? mktPrice - pos.entryPrice : pos.entryPrice - mktPrice;
    const pnlScale =
      pos.symbol === "EURUSD" || pos.symbol === "GBPUSD"
        ? 100000
        : pos.symbol === "USDJPY"
          ? 650
          : pos.symbol === "XAUUSD"
            ? 100
            : pos.symbol === "US100"
              ? 20
              : pos.symbol === "BTCUSD"
                ? 1
                : 15;
    const pnl = Math.round(priceDiff * pos.volumeLots * pnlScale * 100) / 100;
    return {
      ...pos,
      currentPrice: mktPrice,
      floatingPnlUsd: pnl,
      holdSeconds: pos.holdSeconds + 30,
    };
  });

  const floatingSum = nextPositions.reduce((s, p) => s + p.floatingPnlUsd, 0);
  const nextEquity = Math.round((account.balanceUsd + floatingSum) * 100) / 100;
  const nextPeak = Math.max(account.peakEquityUsd, nextEquity);
  const ddFromStart = Math.max(0, ((account.startingBalanceUsd - nextEquity) / account.startingBalanceUsd) * 100);
  const nextMaxDd = Math.round(Math.max(account.maxIntradayDrawdownPct, ddFromStart) * 100) / 100;

  let nextStatus: BattleDemoAccount["status"] = account.status;
  let finalPositions = nextPositions;
  let finalClosed = account.closedTrades;
  let finalBalance = account.balanceUsd;

  if (ddFromStart >= account.maxAllowedDrawdownPct) {
    nextStatus = "BREACHED";
    const liquidated: BattleClosedTrade[] = nextPositions.map((p) => ({
      id: `btr-liq-${p.id}`,
      symbol: p.symbol,
      side: p.side,
      volumeLots: p.volumeLots,
      entryPrice: p.entryPrice,
      exitPrice: p.currentPrice,
      realizedPnlUsd: p.floatingPnlUsd,
      holdSeconds: p.holdSeconds,
      closedAtIso: new Date().toISOString(),
      closeReason: "breach_liquidation",
    }));
    finalClosed = [...liquidated, ...account.closedTrades];
    finalBalance = nextEquity;
    finalPositions = [];
  }

  const nextReturnPct = computeReturnPct(nextEquity, account.startingBalanceUsd);
  const rivalDrift = Math.round(((Math.random() - 0.48) * 0.45) * 100) / 100;
  let nextOpponentReturn = Math.round(((account.opponentReturnPct ?? 1.2) + rivalDrift) * 100) / 100;
  let nextOpponentHandle = account.opponentHandle;
  const nextHwmMs = nextEquity >= account.peakEquityUsd ? Date.now() : account.hwmTimestampMs;

  // Live Squad Context sync on every tick
  const updatedSquad: BattleSquadContext | undefined = account.squadContext
    ? {
        ...account.squadContext,
        rivalSquadReturnPct: nextOpponentReturn,
        members: account.squadContext.members.map((m) =>
          m.isCurrentUser
            ? {
                ...m,
                returnPct: nextReturnPct,
                equityUsd: nextEquity,
                status: nextStatus === "BREACHED" ? "BREACHED" : "ACTIVE",
              }
            : m,
        ),
      }
    : undefined;

  // Live Tournament Leaderboard sorted-set sync & re-ranking on every tick
  let nextRank =
    account.battleType === "arena"
      ? nextReturnPct >= nextOpponentReturn
        ? 1
        : 2
      : nextReturnPct >= nextOpponentReturn
        ? 1
        : Math.max(2, account.currentRank);

  let nextTournaments = current.tournaments;
  if (account.battleType === "tournament") {
    const matchedTournament = current.tournaments.find((t) => t.id === account.battleId);
    if (matchedTournament && matchedTournament.leaderboard.length > 0) {
      const updatedRows = matchedTournament.leaderboard.map((row) =>
        row.accountCode === accountCode || row.isCurrentUser
          ? {
              ...row,
              currentEquity: nextEquity,
              returnPct: nextReturnPct,
              maxIntradayDrawdownPct: nextMaxDd,
              tradesCount: finalPositions.length + finalClosed.length,
              hwmTimestampMs: nextHwmMs,
              status: nextStatus,
            }
          : row,
      );
      const ranked = rankBattleParticipants(
        updatedRows,
        matchedTournament.minTradesRequired,
      );
      const myIndex = ranked.findIndex(
        (r) => r.accountCode === accountCode || r.isCurrentUser,
      );
      if (myIndex >= 0) {
        nextRank = myIndex + 1;
      }
      const topRival = ranked.find(
        (r) => r.accountCode !== accountCode && !r.isCurrentUser,
      );
      if (topRival) {
        const rivalPos = ranked.indexOf(topRival) + 1;
        nextOpponentHandle = `${topRival.handle} (#${rivalPos})`;
        nextOpponentReturn = topRival.returnPct;
      }
      nextTournaments = current.tournaments.map((t) =>
        t.id === matchedTournament.id ? { ...t, leaderboard: ranked } : t,
      );
    }
  } else if (updatedSquad) {
    const squadAgg = computeSquadAggregateReturn(updatedSquad.members);
    nextRank = squadAgg.aggregateReturnPct >= updatedSquad.rivalSquadReturnPct ? 1 : 2;
  }

  const updatedAccount: BattleDemoAccount = {
    ...account,
    status: nextStatus,
    balanceUsd: finalBalance,
    equityUsd: nextEquity,
    peakEquityUsd: nextPeak,
    hwmTimestampMs: nextHwmMs,
    maxIntradayDrawdownPct: nextMaxDd,
    remainingSeconds: Math.max(0, account.remainingSeconds - 30),
    opponentHandle: nextOpponentHandle,
    opponentReturnPct: nextOpponentReturn,
    squadContext: updatedSquad,
    currentRank: nextRank,
    positions: finalPositions,
    closedTrades: finalClosed,
  };

  commitState({
    ...current,
    quotes: nextQuotes,
    tournaments: nextTournaments,
    demoAccounts: current.demoAccounts.map((a) =>
      a.accountCode === accountCode ? updatedAccount : a,
    ),
  });

  return updatedAccount;
}

export function finishAndSettleBattleAccount(
  accountCode: string,
): BattleDemoAccount | null {
  const current = ensureStore();
  const account = current.demoAccounts.find((a) => a.accountCode === accountCode);
  if (!account || account.status === "SETTLED") return account ?? null;

  const nowIso = new Date().toISOString();
  // Mandatory End-of-Match Auto-Flatten
  const autoFlattened: BattleClosedTrade[] = account.positions.map((p) => ({
    id: `btr-flat-${p.id}`,
    symbol: p.symbol,
    side: p.side,
    volumeLots: p.volumeLots,
    entryPrice: p.entryPrice,
    exitPrice: p.currentPrice,
    realizedPnlUsd: p.floatingPnlUsd,
    holdSeconds: Math.max(25, p.holdSeconds),
    closedAtIso: nowIso,
    closeReason: "auto_flatten",
  }));

  const finalBalance = Math.round(
    (account.balanceUsd + autoFlattened.reduce((s, t) => s + t.realizedPnlUsd, 0)) * 100,
  ) / 100;
  const finalReturnPct = computeReturnPct(finalBalance, account.startingBalanceUsd);
  const wonMatch =
    account.status !== "BREACHED" &&
    finalReturnPct >= (account.opponentReturnPct ?? 0);

  const eloBefore = current.traderProfile.eloRating;
  const eloResult = wonMatch
    ? computeEloDelta(eloBefore, eloBefore + 24, current.globalPolicy.eloKFactor)
    : computeEloDelta(eloBefore + 24, eloBefore, current.globalPolicy.eloKFactor);
  const eloDelta = wonMatch ? eloResult.winnerDelta : eloResult.loserDelta;
  const eloAfter = Math.max(800, eloBefore + eloDelta);

  const finalRank = wonMatch ? 1 : Math.max(2, account.currentRank);
  const payoutUsd = wonMatch
    ? account.battleType === "arena"
      ? 46
      : 1080
    : finalRank === 2
      ? 600
      : 0;
  const seasonPointsEarned =
    account.battleType === "tournament"
      ? computeSeasonPointsAward(finalRank, "sprint", 2)
      : wonMatch
        ? 60
        : 15;

  const settledAccount: BattleDemoAccount = {
    ...account,
    status: "SETTLED",
    balanceUsd: finalBalance,
    equityUsd: finalBalance,
    remainingSeconds: 0,
    currentRank: finalRank,
    positions: [],
    closedTrades: [...autoFlattened, ...account.closedTrades],
    settlementSummary: {
      finalRank,
      finalReturnPct,
      payoutUsd,
      eloBefore,
      eloAfter,
      eloDelta,
      seasonPointsEarned,
      autoFlattenedCount: autoFlattened.length,
      settledAtIso: nowIso,
    },
  };

  const nextProfile: TraderBattleProfile = {
    ...current.traderProfile,
    eloRating: eloAfter,
    eloPeak: Math.max(current.traderProfile.eloPeak, eloAfter),
    wins: current.traderProfile.wins + (wonMatch ? 1 : 0),
    losses: current.traderProfile.losses + (wonMatch ? 0 : 1),
    seasonPoints: current.traderProfile.seasonPoints + seasonPointsEarned,
  };

  const nextWallet: BattleWalletState =
    payoutUsd > 0
      ? {
          ...current.wallet,
          availableUsd: current.wallet.availableUsd + payoutUsd,
          withdrawableUsd: current.wallet.withdrawableUsd + payoutUsd,
          lifetimeWinningsUsd: current.wallet.lifetimeWinningsUsd + payoutUsd,
          escrowedUsd: Math.max(0, current.wallet.escrowedUsd - 15),
          transactions: [
            {
              id: `btx-pay-${Date.now().toString(36)}`,
              type: "prize_payout",
              amountUsd: payoutUsd,
              status: "completed",
              rail: "INTERNAL",
              description: `Instant Settlement Payout (#${finalRank}) — ${account.battleTitle}`,
              createdAtIso: nowIso,
            },
            ...current.wallet.transactions,
          ],
        }
      : current.wallet;

  const nextSeasonLeaderboard = current.seasonLeaderboard
    .map((row) =>
      row.isCurrentUser
        ? {
            ...row,
            seasonPoints: nextProfile.seasonPoints,
            eloRating: nextProfile.eloRating,
            wins: nextProfile.wins,
            losses: nextProfile.losses,
            winRatePct: Math.round((nextProfile.wins / Math.max(1, nextProfile.wins + nextProfile.losses)) * 1000) / 10,
          }
        : row,
    )
    .sort((a, b) => b.seasonPoints - a.seasonPoints);

  commitState({
    ...current,
    demoAccounts: current.demoAccounts.map((a) =>
      a.accountCode === accountCode ? settledAccount : a,
    ),
    traderProfile: nextProfile,
    wallet: nextWallet,
    seasonLeaderboard: nextSeasonLeaderboard,
  });

  return settledAccount;
}

export function depositToBattleWallet(
  amountUsd: number,
  rail: "USDT_TRC20" | "USDT_ERC20" | "CARD",
): BattleWalletState {
  const current = ensureStore();
  const clean = Math.max(10, Math.round(amountUsd));
  const nextWallet: BattleWalletState = {
    ...current.wallet,
    availableUsd: current.wallet.availableUsd + clean,
    transactions: [
      {
        id: `btx-dep-${Date.now().toString(36)}`,
        type: "deposit",
        amountUsd: clean,
        status: "completed",
        rail,
        description: `Battle Wallet Deposit via ${rail.replace("_", " ")}`,
        createdAtIso: new Date().toISOString(),
      },
      ...current.wallet.transactions,
    ],
  };
  commitState({ ...current, wallet: nextWallet });
  return nextWallet;
}

export function withdrawFromBattleWallet(
  amountUsd: number,
  rail: "USDT_TRC20" | "CHALLENGE_VOUCHER",
  tenantId = "tenant-alpha",
): { ok: boolean; error?: string; wallet?: BattleWalletState } {
  const current = ensureStore();
  const clean = Math.round(amountUsd);
  const cfg = ensureTenantBattlesConfig(current, tenantId);
  if (clean < 20) return { ok: false, error: "Minimum withdrawal is $20." };
  if (clean > current.wallet.withdrawableUsd) {
    return { ok: false, error: `Amount exceeds withdrawable winnings ($${current.wallet.withdrawableUsd.toFixed(2)}).` };
  }
  if (clean >= cfg.withdrawalKycThresholdUsd && !current.wallet.kycVerified) {
    return {
      ok: false,
      error: `KYC verification is required for withdrawals of $${cfg.withdrawalKycThresholdUsd}+.`,
    };
  }

  const nextWallet: BattleWalletState = {
    ...current.wallet,
    availableUsd: Math.max(0, current.wallet.availableUsd - clean),
    withdrawableUsd: Math.max(0, current.wallet.withdrawableUsd - clean),
    transactions: [
      {
        id: `btx-wd-${Date.now().toString(36)}`,
        type: "withdrawal",
        amountUsd: -clean,
        status: rail === "CHALLENGE_VOUCHER" ? "paid" : "pending",
        rail,
        description:
          rail === "CHALLENGE_VOUCHER"
            ? "Converted Battle Winnings -> Prop Challenge Voucher (Instant)"
            : "Battle Winnings Withdrawal Request (USDT TRC20 — Pending Review)",
        createdAtIso: new Date().toISOString(),
      },
      ...current.wallet.transactions,
    ],
  };

  commitState({ ...current, wallet: nextWallet });
  return { ok: true, wallet: nextWallet };
}

export function activateStandbyBattleAccount(accountCode: string): BattleDemoAccount | null {
  const current = ensureStore();
  const target = current.demoAccounts.find((a) => a.accountCode === accountCode);
  if (!target) return null;
  if (target.status !== "STANDBY") return target;

  const activated: BattleDemoAccount = {
    ...target,
    status: "ACTIVE",
    remainingSeconds: Math.max(1800, target.remainingSeconds),
    hwmTimestampMs: Date.now(),
  };

  commitState({
    ...current,
    demoAccounts: current.demoAccounts.map((a) =>
      a.accountCode === accountCode ? activated : a,
    ),
    tournaments: current.tournaments.map((t) =>
      t.id === target.battleId
        ? {
            ...t,
            status: t.status === "coming_soon" ? "live" : t.status,
            leaderboard: t.leaderboard.map((row) =>
              row.accountCode === accountCode ? { ...row, status: "ACTIVE" } : row,
            ),
          }
        : t,
    ),
  });

  return activated;
}

export function triggerDrawdownBreachSimulation(accountCode: string): BattleDemoAccount | null {
  const current = ensureStore();
  const target = current.demoAccounts.find((a) => a.accountCode === accountCode);
  if (!target || target.status !== "ACTIVE") return null;

  const breachFloorEquity = Number(
    (target.startingBalanceUsd * (1 - target.maxAllowedDrawdownPct / 100)).toFixed(2),
  );
  const nowIso = new Date().toISOString();
  const totalLossNeeded = Number((breachFloorEquity - target.balanceUsd).toFixed(2));
  const perPosLoss =
    target.positions.length > 0
      ? Number((totalLossNeeded / target.positions.length).toFixed(2))
      : totalLossNeeded;

  const liquidatedTrades: BattleClosedTrade[] =
    target.positions.length > 0
      ? target.positions.map((pos) => ({
          id: `btr-br-${pos.id}-${Date.now().toString(36)}`,
          symbol: pos.symbol,
          side: pos.side,
          volumeLots: pos.volumeLots,
          entryPrice: pos.entryPrice,
          exitPrice: pos.currentPrice,
          realizedPnlUsd: perPosLoss,
          holdSeconds: Math.max(15, pos.holdSeconds),
          closedAtIso: nowIso,
          closeReason: "breach_liquidation",
        }))
      : [
          {
            id: `btr-br-sim-${Date.now().toString(36)}`,
            symbol: Array.isArray(target.allowedSymbols) ? target.allowedSymbols[0] : "XAUUSD",
            side: "BUY",
            volumeLots: 1.0,
            entryPrice: 2648.4,
            exitPrice: 2642.0,
            realizedPnlUsd: totalLossNeeded,
            holdSeconds: 45,
            closedAtIso: nowIso,
            closeReason: "breach_liquidation",
          },
        ];

  const breachedReturnPct = computeReturnPct(breachFloorEquity, target.startingBalanceUsd);
  const updatedSquad = target.squadContext
    ? {
        ...target.squadContext,
        members: target.squadContext.members.map((m) =>
          m.isCurrentUser
            ? {
                ...m,
                returnPct: breachedReturnPct,
                equityUsd: breachFloorEquity,
                status: "BREACHED" as const,
              }
            : m,
        ),
      }
    : undefined;

  const breachedAccount: BattleDemoAccount = {
    ...target,
    status: "BREACHED",
    balanceUsd: breachFloorEquity,
    equityUsd: breachFloorEquity,
    maxIntradayDrawdownPct: target.maxAllowedDrawdownPct,
    positions: [],
    closedTrades: [...liquidatedTrades, ...target.closedTrades],
    squadContext: updatedSquad,
  };

  commitState({
    ...current,
    demoAccounts: current.demoAccounts.map((a) =>
      a.accountCode === accountCode ? breachedAccount : a,
    ),
  });

  return breachedAccount;
}

export function advanceWithdrawalStatus(
  txId: string,
  nextStatus: "approved" | "paid",
): BattleWalletState {
  const current = ensureStore();
  const nextWallet: BattleWalletState = {
    ...current.wallet,
    transactions: current.wallet.transactions.map((tx) => {
      if (tx.id !== txId || tx.type !== "withdrawal") return tx;
      const baseDesc = tx.description.replace(/\s*—\s*(Pending.*|Approved.*|Paid.*)$/i, "");
      return {
        ...tx,
        status: nextStatus,
        description:
          nextStatus === "approved"
            ? `${baseDesc} — Approved by Prop Risk Desk`
            : `${baseDesc} — Paid On-Chain (USDT TRC20)`,
      };
    }),
  };
  commitState({ ...current, wallet: nextWallet });
  return nextWallet;
}

export function setBattleWalletKycVerified(verified: boolean): BattleWalletState {
  const current = ensureStore();
  const nextWallet: BattleWalletState = {
    ...current.wallet,
    kycVerified: verified,
  };
  commitState({ ...current, wallet: nextWallet });
  return nextWallet;
}

export function resetBattlesSuiteStoreForTests(): void {
  storeState = createInitialBattlesSuiteState();
  storeVersion += 1;
}
