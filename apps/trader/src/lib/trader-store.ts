"use client";

import { useSyncExternalStore } from "react";
import {
  LIFECYCLE_LOG_KEY,
  clearLifecycleLog,
  emitLifecycle,
  readLifecycleLog,
  type LifecycleEvent,
} from "@pfaas/lifecycle";
import {
  clearCrossAppEvents,
  createSharedSupportTicket,
  listSharedChallengeTemplates,
  listSharedSupportTickets,
  listSharedTraderAppeals,
  publishCrossAppEvent,
  readPlatformGovernance,
  redeemSharedPromoCoupon,
  replySharedSupportTicket,
  resetGlobalIncidentBanners,
  submitSharedTraderAppeal,
  subscribeSharedAppeals,
  subscribeSharedSupportTickets,
  updateSharedSupportTicketStatus,
  upsertSharedPromoCoupon,
  type SharedChallengeTemplate,
  type SharedTraderAppeal,
} from "@pfaas/platform-core";
import {
  computeDrawdownHeadroom,
  computePositionMetrics,
  evaluateNewsBlackout,
  evaluatePhasePromotion,
  getSymbolDecimals,
  getSymbolPipStep,
  resolveScalingMilestone,
  type EconomicEventNotice,
  type TraderTradeRecord,
} from "@pfaas/platform-core/trader-math";
import {
  validateCompetitionAction,
  type CompetitionStandingRow,
} from "@pfaas/platform-core/competition-helpers";

export type AccountPhase =
  | "phase_1"
  | "phase_2"
  | "funded"
  | "competition"
  | "provisioning"
  | "breached"
  | "locked";

export type TradingPlatformType =
  | "MetaTrader 4"
  | "MetaTrader 5"
  | "cTrader"
  | "TradeLocker"
  | "Rithmic"
  | "Tradovate"
  | "CQG"
  | "DAS Trader"
  | "Sterling Trader"
  | "DXtrade"
  | "Bybit Institutional";

export interface BreachCausingTrade {
  ticketId: string;
  symbol: string;
  side: "BUY" | "SELL";
  lots: number;
  entryPrice: number;
  exitPrice: number;
  stopLoss: number;
  realizedPnlUsd: number;
  openedAtUtc: string;
  closedAtUtc: string;
  durationSec: number;
  executionNote: string;
}

export interface BreachForensicsReport {
  ruleCode: "DAILY_LOSS_LIMIT" | "MAX_TOTAL_DRAWDOWN" | "NEWS_WINDOW_VIOLATION" | "LOT_CAP_EXCEEDED";
  ruleName: string;
  ruleVersion: string;
  occurredAtUtc: string;
  thresholdLabel: string;
  actualValueLabel: string;
  breachDeltaUsd: number;
  dailyStartEquityUsd: number;
  equityAtBreachUsd: number;
  balanceBeforeBreachUsd: number;
  causingTrade: BreachCausingTrade;
  timeline: Array<{
    timeUtc: string;
    event: string;
    severity: "info" | "warning" | "breach";
  }>;
}

export interface TraderAccount {
  id: string;
  label: string;
  programName: string;
  phase: AccountPhase;
  stage?: string;
  status: "active" | "passed" | "breached" | "provisioning" | "locked";
  platform: TradingPlatformType;
  server: string;
  loginId: string;
  credentials?: {
    masterPassword: string;
    investorPassword: string;
  };
  biWeeklyPayouts?: boolean;
  leverage: number;
  startingBalance: number;
  baseCapitalUsd?: number;
  scalingLevel?: number;
  scalingHistory?: Array<{
    id: string;
    at: string;
    fromUsd: number;
    toUsd: number;
    newSplitPct: number;
    tierLabel: string;
  }>;
  balance: number;
  equity: number;
  dailyStartEquity: number;
  highWaterMarkEquity: number;
  trailingDrawdown: boolean;
  maxDailyLossPct: number;
  maxDrawdownPct: number;
  profitTargetPct: number;
  tradingDaysCompleted: number;
  minTradingDays: number;
  profitSplitPct: number;
  completedPayouts: number;
  totalWithdrawnUsd: number;
  nextPayoutEligibleDate: string;
  breachReason?: string;
  breachForensics?: BreachForensicsReport;
  createdAt: string;
  equitySeries: Array<{ day: string; equity: number; balance: number }>;
}

export interface OpenPosition {
  id: string;
  accountId: string;
  symbol: string;
  side: "BUY" | "SELL";
  lots: number;
  openPrice: number;
  currentPrice: number;
  stopLoss: number;
  takeProfit: number;
  trailingStopPips?: number;
  peakPrice?: number;
  comment?: string;
  swapUsd: number;
  commissionUsd: number;
  unrealizedPnl: number;
  openedAt: string;
}

export interface PendingOrder {
  id: string;
  accountId: string;
  symbol: string;
  orderType: "BUY LIMIT" | "SELL LIMIT" | "BUY STOP" | "SELL STOP";
  lots: number;
  triggerPrice: number;
  stopLoss: number;
  takeProfit: number;
  timeInForce?: "GTC" | "DAY" | "IOC";
  comment?: string;
  createdAt: string;
  status: "working" | "filled" | "cancelled";
}

export interface PriceAlertItem {
  id: string;
  symbol: string;
  condition: "above" | "below";
  targetPrice: number;
  note?: string;
  active: boolean;
  triggeredAt?: string;
  createdAt: string;
}

export interface ExecutionLogItem {
  id: string;
  at: string;
  accountId: string;
  category: "fill" | "order" | "modify" | "alert" | "risk" | "system";
  symbol?: string;
  message: string;
  latencyMs?: number;
  slippagePips?: number;
}

export interface ClosedTrade extends TraderTradeRecord {
  accountId: string;
  lots: number;
  entryPrice: number;
  exitPrice: number;
  stopLoss: number;
  takeProfit: number;
  pips: number;
  commissionUsd: number;
  swapUsd: number;
  setupTag: string;
  openedAt: string;
}

export interface JournalEntry {
  id: string;
  accountId: string;
  tradeId?: string;
  title: string;
  symbol: string;
  setup: string;
  emotion: "Calm & Disciplined" | "FOMO" | "Hesitant" | "Overconfident" | "Frustrated";
  followedPlan: boolean;
  rResult: number;
  pnlUsd: number;
  notes: string;
  lesson: string;
  mistakeTags?: string[];
  screenshotDataUrl?: string;
  createdAt: string;
}

export interface TradingPlanRule {
  id: string;
  category: "Entry Criteria" | "Risk Guardrail" | "Session & News" | "Psychology";
  text: string;
  active: boolean;
  adherencePct: number;
}

export interface WithdrawalMethodItem {
  id: string;
  type:
    | "bank_wire"
    | "usdc_trc20"
    | "usdt_trc20"
    | "usdc_erc20"
    | "usdt_sol"
    | "usdc_poly"
    | "rise"
    | "wise"
    | "bitcoin";
  label: string;
  destinationMasked: string;
  currency: string;
  minUsd: number;
  settlementSla: string;
  isDefault: boolean;
  verified: boolean;
  network?: string;
  bankName?: string;
  swiftBic?: string;
  beneficiaryName?: string;
  cooldownEndsAt?: string;
}

export interface PayoutRecord {
  id: string;
  accountId: string;
  grossProfitUsd: number;
  traderSharePct: number;
  netPayoutUsd: number;
  feeRefundUsd?: number;
  processingFeeUsd?: number;
  safetyBufferKeptUsd?: number;
  methodLabel: string;
  status: "requested" | "under_review" | "approved" | "processing" | "paid" | "rejected";
  requestedAt: string;
  settledAt?: string;
  txHashOrRef: string;
  reviewNote?: string;
}

export interface PurchaseRecord {
  id: string;
  orderNumber: string;
  planName: string;
  accountSizeUsd: number;
  platform: TradingPlatformType;
  amountPaidUsd: number;
  discountCode?: string;
  affiliateCode?: string;
  paymentMethodLabel: string;
  status: "completed" | "failed" | "refunded";
  purchasedAt: string;
  provisionedAccountId?: string;
}

export interface ChallengeCatalogItem {
  id: string;
  name: string;
  model: "2-Step Evaluation" | "1-Step Express" | "Instant Funded";
  accountSizeUsd: number;
  priceUsd: number;
  profitTargetStep1Pct: number;
  profitTargetStep2Pct?: number;
  maxDailyLossPct: number;
  maxDrawdownPct: number;
  trailingDrawdown: boolean;
  profitSplitPct: number;
  minTradingDays: number;
  leverage: number;
  popular?: boolean;
  payoutCadence: string;
  highlights: string[];
}

export interface EconomicCalendarItem extends EconomicEventNotice {
  timeLabel: string;
  forecast: string;
  previous: string;
  actual?: string;
  propFirmRuleNote: string;
}

export interface KycState {
  status: "verified" | "in_review" | "action_required" | "not_started";
  provider?: "Sumsub" | "Veriff";
  fullName: string;
  country: string;
  documentType: "Passport" | "National ID" | "Driver License";
  documentLast4: string;
  addressVerified: boolean;
  selfieLivenessPassed: boolean;
  agreementSignedAt?: string;
  submittedAt?: string;
  reviewedAt?: string;
}

export interface SecuritySessionItem {
  id: string;
  device: string;
  location: string;
  ip: string;
  lastActive: string;
  current: boolean;
}

export interface ApiTokenItem {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  createdAt: string;
  lastUsed: string;
  status: "active" | "revoked";
}

export interface NotificationItem {
  id: string;
  category: "risk" | "payout" | "account" | "news" | "system";
  title: string;
  body: string;
  at: string;
  read: boolean;
  href?: string;
}

export interface SupportTicketItem {
  id: string;
  subject: string;
  category: "Payouts" | "Trading Rules" | "Platform / Bridge" | "KYC & Billing";
  priority: "low" | "normal" | "high" | "urgent";
  status: "open" | "awaiting_trader" | "resolved";
  accountId?: string;
  linkedEntityType?: "account" | "payout" | "trade";
  linkedEntityId?: string;
  attachmentName?: string;
  updatedAt: string;
  messages: Array<{
    id: string;
    sender: "trader" | "agent";
    senderName: string;
    body: string;
    at: string;
    attachmentName?: string;
  }>;
}

export interface TraderAppealItem {
  id: string;
  accountId: string;
  kind: "breach-dispute" | "outage-claim";
  symbol?: string;
  affectedTradeIds: string[];
  reason: string;
  windowStart?: string;
  windowEnd?: string;
  status: "submitted" | "accepted" | "rejected";
  submittedAt: string;
  decidedAt?: string;
  decidedBy?: string;
  decisionNote?: string;
}

export interface RiskConsultationItem {
  id: string;
  accountId: string;
  slot: string;
  topic: string;
  status: "scheduled" | "cancelled";
  createdAt: string;
}

export interface TaxResidencyState {
  formType: "W-8BEN" | "W-9";
  legalName: string;
  country: string;
  tinLast4: string;
  signedAt?: string;
  status: "signed" | "pending";
}

export interface LifecycleAlertItem {
  id: string;
  type: "breach" | "phase-passed";
  accountId: string;
  reason: string;
  nextStage?: string;
  at: string;
}

export interface CompetitionItem {
  id: string;
  title: string;
  subtitle?: string;
  monthLabel: string;
  prizePoolUsd: number;
  entrants: number;
  status: "live" | "upcoming" | "completed";
  joined: boolean;
  myRank?: number;
  myReturnPct?: number;
  myDailyDrawdownUsedPct?: number;
  myMaxDrawdownUsedPct?: number;
  myTradesCount?: number;
  myTradingDays?: number;
  competitionAccountId?: string;
  startingEquityUsd?: number;
  maxDailyLossPct?: number;
  maxDrawdownPct?: number;
  minTradingDays?: number;
  leverage?: number;
  prizeSpotsPaid?: number;
  allowedInstruments?: string;
  eaAllowed?: boolean;
  newsTradingAllowed?: boolean;
  daysRemainingLabel?: string;
  winnerHandle?: string;
  winnerReturnPct?: number;
  rulesSummary: string;
  prizes: Array<{ place: string; reward: string; cashUsd?: number; accountGrant?: string }>;
  standings?: CompetitionStandingRow[];
}

export interface TraderDocumentItem {
  id: string;
  kind: "certificate" | "statement" | "tax" | "invoice" | "agreement";
  title: string;
  subtitle: string;
  accountId?: string;
  issuedAt: string;
  amountLabel?: string;
  refCode: string;
}

export interface TraderProfileState {
  tenantId: string;
  tenantName: string;
  traderId: string;
  fullName: string;
  email: string;
  phone: string;
  country: string;
  timezone: string;
  referralCode: string;
  avatarUrl?: string;
  bio?: string;
  preferredCurrency?: string;
  preferredLanguage?: string;
  rtlEnabled?: boolean;
  emailVerified?: boolean;
  eSignedAt?: string;
  passwordUpdatedAt?: string;
  twoFactorEnabled: boolean;
  darkMode: boolean;
  publicLeaderboardOptIn?: boolean;
  publicHandle?: string;
  billingAddress?: string;
  withdrawalWhitelistLock?: boolean;
  personalDailyLossLimitPct?: number;
  personalDailyProfitTargetPct?: number;
  autoFlattenOnPersonalLimit?: boolean;
  notifPrefs: {
    drawdownAlerts: boolean;
    payoutUpdates: boolean;
    highImpactNews: boolean;
    marketingDigest: boolean;
    emailChannel: boolean;
    pushChannel: boolean;
    telegramChannel?: boolean;
    telegramHandle?: string;
    discordChannel?: boolean;
    discordHandle?: string;
    nearBreachThresholdPct?: number;
  };
}

export interface MarketQuoteItem {
  symbol: string;
  bid: number;
  ask: number;
  spreadPips: number;
  changePct: number;
  pipValuePerLot: number;
  contractSizeUsd: number;
  session: string;
  swapLong: number;
  swapShort: number;
  sessionOpen: boolean;
  sessionWindow: string;
}

export interface AffiliateFunnelMetrics {
  clicks: number;
  signups: number;
  purchases: number;
}

export interface AffiliateCouponItem {
  id: string;
  code: string;
  discountPct: number;
  redemptions: number;
  revenueUsd: number;
  active: boolean;
  createdAt: string;
}

export type TraderDemoPersona = "phase1" | "funded" | "breached" | "affiliate";

export interface LoyaltyLedgerItem {
  id: string;
  at: string;
  delta: number;
  reason: string;
  refCode?: string;
}

export interface RewardRedemptionItem {
  id: string;
  rewardId: string;
  title: string;
  costPoints: number;
  code: string;
  redeemedAt: string;
  status: "unused" | "applied";
}

export interface TraderStoreState {
  profile: TraderProfileState;
  activeAccountId: string;
  quotes: MarketQuoteItem[];
  signedAgreementIds: string[];
  referralStats: {
    referredTraders: number;
    earnedCommissionUsd: number;
    availableCommissionUsd: number;
  };
  affiliateFunnel: AffiliateFunnelMetrics;
  affiliateCoupons: AffiliateCouponItem[];
  accounts: TraderAccount[];
  positions: OpenPosition[];
  pendingOrders: PendingOrder[];
  closedTrades: ClosedTrade[];
  journal: JournalEntry[];
  tradingPlan: TradingPlanRule[];
  withdrawalMethods: WithdrawalMethodItem[];
  payouts: PayoutRecord[];
  purchases: PurchaseRecord[];
  kyc: KycState;
  sessions: SecuritySessionItem[];
  apiTokens: ApiTokenItem[];
  notifications: NotificationItem[];
  tickets: SupportTicketItem[];
  appeals: TraderAppealItem[];
  consultations: RiskConsultationItem[];
  taxResidency: TaxResidencyState;
  lastLifecycleAlert: LifecycleAlertItem | null;
  recoveryCodes: string[];
  learningCompletedIds: string[];
  learningAwardedIds?: string[];
  loyaltyPoints: number;
  loyaltyLedger?: LoyaltyLedgerItem[];
  redeemedRewardIds: string[];
  rewardRedemptions?: RewardRedemptionItem[];
  acknowledgedAnnouncementIds?: string[];
  competitions: CompetitionItem[];
  documents: TraderDocumentItem[];
  priceAlerts: PriceAlertItem[];
  executionLog: ExecutionLogItem[];
}

export const CHALLENGE_CATALOG: ChallengeCatalogItem[] = [
  {
    id: "eval-1step-5k",
    name: "$5K 1-Step Express",
    model: "1-Step Express",
    accountSizeUsd: 5_000,
    priceUsd: 59,
    profitTargetStep1Pct: 10,
    maxDailyLossPct: 4,
    maxDrawdownPct: 6,
    trailingDrawdown: true,
    profitSplitPct: 80,
    minTradingDays: 3,
    leverage: 50,
    payoutCadence: "Bi-weekly (14d)",
    highlights: ["Entry-tier single-phase evaluation", "3 minimum trading days", "MT5, cTrader, TradeLocker"],
  },
  {
    id: "eval-2step-10k",
    name: "$10K 2-Step Standard",
    model: "2-Step Evaluation",
    accountSizeUsd: 10_000,
    priceUsd: 99,
    profitTargetStep1Pct: 8,
    profitTargetStep2Pct: 5,
    maxDailyLossPct: 5,
    maxDrawdownPct: 10,
    trailingDrawdown: false,
    profitSplitPct: 80,
    minTradingDays: 4,
    leverage: 100,
    payoutCadence: "Bi-weekly (14d)",
    highlights: ["Static 10% balance drawdown", "Weekend holding allowed", "Refundable fee on 1st payout"],
  },
  {
    id: "eval-2step-25k",
    name: "$25K 2-Step Classic",
    model: "2-Step Evaluation",
    accountSizeUsd: 25_000,
    priceUsd: 199,
    profitTargetStep1Pct: 8,
    profitTargetStep2Pct: 5,
    maxDailyLossPct: 5,
    maxDrawdownPct: 10,
    trailingDrawdown: false,
    profitSplitPct: 80,
    minTradingDays: 4,
    leverage: 100,
    payoutCadence: "Bi-weekly (14d)",
    highlights: ["Static balance-based drawdown", "Weekend holding allowed", "Refundable fee on 1st payout"],
  },
  {
    id: "eval-2step-50k",
    name: "$50K 2-Step Standard",
    model: "2-Step Evaluation",
    accountSizeUsd: 50_000,
    priceUsd: 319,
    profitTargetStep1Pct: 8,
    profitTargetStep2Pct: 5,
    maxDailyLossPct: 5,
    maxDrawdownPct: 10,
    trailingDrawdown: false,
    profitSplitPct: 80,
    minTradingDays: 4,
    leverage: 100,
    payoutCadence: "Bi-weekly (14d)",
    highlights: ["80% -> 90% scaling plan", "Zero consistency score on 2-step", "MT5, cTrader, TradeLocker"],
  },
  {
    id: "eval-2step-100k",
    name: "$100K 2-Step Pro",
    model: "2-Step Evaluation",
    accountSizeUsd: 100_000,
    priceUsd: 529,
    profitTargetStep1Pct: 8,
    profitTargetStep2Pct: 5,
    maxDailyLossPct: 5,
    maxDrawdownPct: 10,
    trailingDrawdown: false,
    profitSplitPct: 85,
    minTradingDays: 4,
    leverage: 100,
    popular: true,
    payoutCadence: "Bi-weekly (14d)",
    highlights: ["Most popular trader tier", "85% initial funded split", "News trading unrestricted in eval"],
  },
  {
    id: "eval-1step-100k",
    name: "$100K 1-Step Express",
    model: "1-Step Express",
    accountSizeUsd: 100_000,
    priceUsd: 599,
    profitTargetStep1Pct: 10,
    maxDailyLossPct: 4,
    maxDrawdownPct: 6,
    trailingDrawdown: true,
    profitSplitPct: 80,
    minTradingDays: 3,
    leverage: 50,
    payoutCadence: "Every 10 days",
    highlights: ["Single evaluation phase", "3 minimum trading days", "EOD trailing drawdown"],
  },
  {
    id: "eval-2step-200k",
    name: "$200K Prime Institutional",
    model: "2-Step Evaluation",
    accountSizeUsd: 200_000,
    priceUsd: 979,
    profitTargetStep1Pct: 8,
    profitTargetStep2Pct: 5,
    maxDailyLossPct: 5,
    maxDrawdownPct: 10,
    trailingDrawdown: false,
    profitSplitPct: 90,
    minTradingDays: 5,
    leverage: 100,
    payoutCadence: "Weekly (7d) eligible",
    highlights: ["Up to $400K scale cap", "Dedicated risk concierge", "Raw institutional spreads"],
  },
  {
    id: "instant-25k",
    name: "$25K Instant Funded",
    model: "Instant Funded",
    accountSizeUsd: 25_000,
    priceUsd: 790,
    profitTargetStep1Pct: 0,
    maxDailyLossPct: 3,
    maxDrawdownPct: 6,
    trailingDrawdown: true,
    profitSplitPct: 70,
    minTradingDays: 5,
    leverage: 30,
    payoutCadence: "On-demand after +5%",
    highlights: ["No evaluation phases", "Live profit split from Day 1", "Strict news blackout applies"],
  },
];

export const MARKET_WATCH_QUOTES = [
  { symbol: "EURUSD", bid: 1.08412, ask: 1.08419, spreadPips: 0.7, changePct: 0.24, pipValuePerLot: 10, contractSizeUsd: 100_000, session: "London / NY", swapLong: -5.4, swapShort: 2.1, sessionOpen: true, sessionWindow: "24/5 FX Open" },
  { symbol: "GBPUSD", bid: 1.26834, ask: 1.26845, spreadPips: 1.1, changePct: -0.18, pipValuePerLot: 10, contractSizeUsd: 100_000, session: "London / NY", swapLong: -3.8, swapShort: 1.2, sessionOpen: true, sessionWindow: "24/5 FX Open" },
  { symbol: "XAUUSD", bid: 2648.40, ask: 2648.72, spreadPips: 3.2, changePct: 0.86, pipValuePerLot: 10, contractSizeUsd: 100_000, session: "Global Metals", swapLong: -18.5, swapShort: 7.4, sessionOpen: true, sessionWindow: "23/5 Metals Open" },
  { symbol: "NAS100", bid: 20942.5, ask: 20944.0, spreadPips: 1.5, changePct: 1.12, pipValuePerLot: 1, contractSizeUsd: 20_000, session: "New York", swapLong: -9.2, swapShort: 3.6, sessionOpen: true, sessionWindow: "NY Cash Open" },
  { symbol: "US30", bid: 44125.0, ask: 44127.2, spreadPips: 2.2, changePct: 0.45, pipValuePerLot: 1, contractSizeUsd: 44_000, session: "New York", swapLong: -11.4, swapShort: 4.1, sessionOpen: true, sessionWindow: "NY Cash Open" },
  { symbol: "SPX500", bid: 6048.4, ask: 6049.0, spreadPips: 0.6, changePct: 0.62, pipValuePerLot: 1, contractSizeUsd: 60_500, session: "New York", swapLong: -7.8, swapShort: 2.9, sessionOpen: true, sessionWindow: "NY Cash Open" },
  { symbol: "USDJPY", bid: 153.482, ask: 153.494, spreadPips: 1.2, changePct: -0.34, pipValuePerLot: 6.52, contractSizeUsd: 100_000, session: "Asian / NY", swapLong: 8.6, swapShort: -14.2, sessionOpen: false, sessionWindow: "Tokyo Closed · NY Active" },
  { symbol: "AUDUSD", bid: 0.65184, ask: 0.65193, spreadPips: 0.9, changePct: 0.31, pipValuePerLot: 10, contractSizeUsd: 100_000, session: "Sydney / NY", swapLong: -2.9, swapShort: 0.8, sessionOpen: true, sessionWindow: "24/5 FX Open" },
  { symbol: "XAGUSD", bid: 31.425, ask: 31.448, spreadPips: 2.3, changePct: 1.04, pipValuePerLot: 5, contractSizeUsd: 50_000, session: "Global Metals", swapLong: -8.2, swapShort: 2.4, sessionOpen: true, sessionWindow: "23/5 Metals Open" },
  { symbol: "BTCUSD", bid: 96420.0, ask: 96452.0, spreadPips: 32.0, changePct: 2.15, pipValuePerLot: 1, contractSizeUsd: 96_400, session: "24/7 Crypto", swapLong: -24.0, swapShort: -12.0, sessionOpen: true, sessionWindow: "24/7 Live" },
  { symbol: "ETHUSD", bid: 3642.5, ask: 3644.8, spreadPips: 2.3, changePct: 1.78, pipValuePerLot: 1, contractSizeUsd: 36_400, session: "24/7 Crypto", swapLong: -16.0, swapShort: -8.5, sessionOpen: true, sessionWindow: "24/7 Live" },
  { symbol: "USOIL", bid: 71.42, ask: 71.45, spreadPips: 3.0, changePct: 0.94, pipValuePerLot: 10, contractSizeUsd: 71_420, session: "NYMEX / Energy", swapLong: -6.2, swapShort: 1.4, sessionOpen: true, sessionWindow: "23/5 Energy Open" },
  { symbol: "ESZ26", bid: 6058.25, ask: 6058.50, spreadPips: 1.0, changePct: 0.58, pipValuePerLot: 12.5, contractSizeUsd: 302_913, session: "CME Globex", swapLong: 0, swapShort: 0, sessionOpen: true, sessionWindow: "CME 23/5 Open" },
  { symbol: "NVDA", bid: 138.45, ask: 138.47, spreadPips: 2.0, changePct: 2.41, pipValuePerLot: 1, contractSizeUsd: 13_845, session: "US RTH Equities", swapLong: -4.1, swapShort: -6.8, sessionOpen: true, sessionWindow: "09:30–16:00 ET" },
  { symbol: "SPY 520C", bid: 14.65, ask: 14.72, spreadPips: 7.0, changePct: 4.12, pipValuePerLot: 1, contractSizeUsd: 1_465, session: "OPRA Options", swapLong: 0, swapShort: 0, sessionOpen: true, sessionWindow: "09:30–16:00 ET" },
] as const;

export const ECONOMIC_CALENDAR_EVENTS: EconomicCalendarItem[] = [
  {
    id: "ec-1",
    title: "US Non-Farm Payrolls (NFP)",
    currency: "USD",
    impact: "high",
    minutesUntil: 4,
    timeLabel: "Today · 13:30 UTC",
    forecast: "185K",
    previous: "172K",
    propFirmRuleNote: "Funded blackout window: no new executions ±5 min around release.",
  },
  {
    id: "ec-2",
    title: "US Unemployment Rate",
    currency: "USD",
    impact: "high",
    minutesUntil: 4,
    timeLabel: "Today · 13:30 UTC",
    forecast: "4.1%",
    previous: "4.1%",
    propFirmRuleNote: "Simultaneous with NFP — widen stops or stay flat.",
  },
  {
    id: "ec-3",
    title: "ISM Services PMI",
    currency: "USD",
    impact: "high",
    minutesUntil: 94,
    timeLabel: "Today · 15:00 UTC",
    forecast: "54.2",
    previous: "53.8",
    propFirmRuleNote: "High intraday spike potential on NAS100, XAUUSD, EURUSD.",
  },
  {
    id: "ec-4",
    title: "ECB President Lagarde Speaks",
    currency: "EUR",
    impact: "medium",
    minutesUntil: 165,
    timeLabel: "Today · 16:15 UTC",
    forecast: "—",
    previous: "—",
    propFirmRuleNote: "Allowed to hold open positions; monitor EUR pairs.",
  },
  {
    id: "ec-5",
    title: "UK CPI y/y",
    currency: "GBP",
    impact: "high",
    minutesUntil: 1120,
    timeLabel: "Tomorrow · 07:00 UTC",
    forecast: "2.4%",
    previous: "2.2%",
    propFirmRuleNote: "±5 min execution restriction on GBP pairs for Funded phase.",
  },
  {
    id: "ec-6",
    title: "German ZEW Economic Sentiment",
    currency: "EUR",
    impact: "low",
    minutesUntil: 1310,
    timeLabel: "Tomorrow · 10:00 UTC",
    forecast: "14.5",
    previous: "13.1",
    propFirmRuleNote: "No restriction.",
  },
  {
    id: "ec-7",
    title: "BoJ Monetary Policy Statement",
    currency: "JPY",
    impact: "high",
    minutesUntil: 640,
    timeLabel: "Tomorrow · 03:00 UTC",
    forecast: "0.25%",
    previous: "0.25%",
    propFirmRuleNote: "±5 min blackout on JPY crosses for Funded accounts.",
  },
  {
    id: "ec-8",
    title: "BoC Overnight Rate Decision",
    currency: "CAD",
    impact: "high",
    minutesUntil: 280,
    timeLabel: "Today · 14:45 UTC",
    forecast: "3.25%",
    previous: "3.75%",
    actual: "3.25%",
    propFirmRuleNote: "±5 min execution restriction on CAD pairs for Funded phase.",
  },
];

export const ANNOUNCEMENTS_FEED = [
  {
    id: "ann-1",
    tag: "Platform Upgrade",
    title: "cTrader & TradeLocker Raw-Spread Bridges Updated",
    summary:
      "Average execution latency improved by 18ms across London LD4 and New York NY4 liquidity hubs with zero commission change.",
    date: "2026-12-01",
    pinned: true,
  },
  {
    id: "ann-2",
    tag: "Payout Operations",
    title: "Instant USDC (TRC-20) Settlement Under 2 Hours",
    summary:
      "Verified funded traders with 2+ prior payouts now qualify for automated same-day stablecoin settlement up to $25,000.",
    date: "2026-11-28",
    pinned: false,
  },
  {
    id: "ann-3",
    tag: "Risk Policy",
    title: "Reminder: Holiday Liquidity Widening & Weekend Gap Protection",
    summary:
      "Maintain adequate margin headroom ahead of Friday NY close. Check Economic Calendar before holding through NFP.",
    date: "2026-11-22",
    pinned: false,
  },
];

const INITIAL_STATE: TraderStoreState = {
  profile: {
    tenantId: "apex-markets",
    tenantName: "Apex Markets",
    traderId: "TRD-40821",
    fullName: "Alex Rivera",
    email: "alex.rivera@apexmarkets.io",
    phone: "+1 (415) 890-3319",
    country: "United States",
    timezone: "America/New_York (UTC-5)",
    referralCode: "ALEX-APEX15",
    bio: "FX & Gold intraday swing trader focused on London/NY overlap execution and strict 0.75% risk-per-trade discipline.",
    preferredCurrency: "USD",
    preferredLanguage: "English (US)",
    rtlEnabled: false,
    emailVerified: true,
    eSignedAt: "2026-10-12T09:12:00Z",
    passwordUpdatedAt: "2026-11-10",
    twoFactorEnabled: true,
    darkMode: false,
    notifPrefs: {
      drawdownAlerts: true,
      payoutUpdates: true,
      highImpactNews: true,
      marketingDigest: false,
      emailChannel: true,
      pushChannel: true,
      telegramChannel: true,
      telegramHandle: "@alexrivera_fx",
      discordChannel: false,
      discordHandle: "alexrivera#4082",
      nearBreachThresholdPct: 75,
    },
  },
  activeAccountId: "ACC-90210",
  quotes: MARKET_WATCH_QUOTES.map((q) => ({ ...q })),
  signedAgreementIds: ["DOC-6"],
  referralStats: {
    referredTraders: 18,
    earnedCommissionUsd: 1420,
    availableCommissionUsd: 340,
  },
  affiliateFunnel: {
    clicks: 1240,
    signups: 96,
    purchases: 18,
  },
  affiliateCoupons: [
    {
      id: "CPN-101",
      code: "ALEX10",
      discountPct: 10,
      redemptions: 12,
      revenueUsd: 6420,
      active: true,
      createdAt: "2026-10-15",
    },
    {
      id: "CPN-102",
      code: "APEXVIP15",
      discountPct: 15,
      redemptions: 6,
      revenueUsd: 4890,
      active: true,
      createdAt: "2026-11-04",
    },
  ],
  accounts: [
    {
      id: "ACC-90210",
      label: "$200K Prime Funded",
      programName: "$200K Prime Institutional",
      phase: "funded",
      status: "active",
      platform: "MetaTrader 5",
      server: "ApexMarkets-Live04",
      loginId: "59021088",
      credentials: {
        masterPassword: "ApX#9021!Trd",
        investorPassword: "Inv#9021!Obs",
      },
      leverage: 100,
      startingBalance: 200_000,
      balance: 214_860,
      equity: 215_940,
      dailyStartEquity: 214_100,
      highWaterMarkEquity: 216_400,
      trailingDrawdown: false,
      maxDailyLossPct: 5,
      maxDrawdownPct: 10,
      profitTargetPct: 0,
      tradingDaysCompleted: 14,
      minTradingDays: 5,
      profitSplitPct: 85,
      completedPayouts: 2,
      totalWithdrawnUsd: 11_400,
      nextPayoutEligibleDate: "Available Now",
      createdAt: "2026-10-12",
      equitySeries: [
        { day: "Nov 18", equity: 200_000, balance: 200_000 },
        { day: "Nov 20", equity: 202_840, balance: 202_840 },
        { day: "Nov 22", equity: 201_910, balance: 201_910 },
        { day: "Nov 25", equity: 206_420, balance: 206_420 },
        { day: "Nov 27", equity: 209_180, balance: 209_180 },
        { day: "Nov 29", equity: 212_550, balance: 212_550 },
        { day: "Dec 01", equity: 214_860, balance: 214_860 },
        { day: "Dec 02", equity: 215_940, balance: 214_860 },
      ],
    },
    {
      id: "ACC-88412",
      label: "$100K Phase 2 Verification",
      programName: "$100K 2-Step Pro",
      phase: "phase_2",
      status: "active",
      platform: "cTrader",
      server: "Apex-cTrader-Eval02",
      loginId: "88412031",
      credentials: {
        masterPassword: "ApX#8841!CTr",
        investorPassword: "Inv#8841!Obs",
      },
      leverage: 100,
      startingBalance: 100_000,
      balance: 103_640,
      equity: 103_920,
      dailyStartEquity: 103_200,
      highWaterMarkEquity: 104_150,
      trailingDrawdown: false,
      maxDailyLossPct: 5,
      maxDrawdownPct: 10,
      profitTargetPct: 5,
      tradingDaysCompleted: 4,
      minTradingDays: 4,
      profitSplitPct: 85,
      completedPayouts: 0,
      totalWithdrawnUsd: 0,
      nextPayoutEligibleDate: "After Phase 2 Pass",
      createdAt: "2026-11-19",
      equitySeries: [
        { day: "Nov 19", equity: 100_000, balance: 100_000 },
        { day: "Nov 21", equity: 101_150, balance: 101_150 },
        { day: "Nov 24", equity: 100_640, balance: 100_640 },
        { day: "Nov 27", equity: 102_480, balance: 102_480 },
        { day: "Nov 30", equity: 103_200, balance: 103_200 },
        { day: "Dec 02", equity: 103_920, balance: 103_640 },
      ],
    },
    {
      id: "ACC-77105",
      label: "$50K Phase 1 Evaluation",
      programName: "$50K 2-Step Standard",
      phase: "phase_1",
      status: "active",
      platform: "TradeLocker",
      server: "Apex-TL-Demo01",
      loginId: "77105490",
      credentials: {
        masterPassword: "ApX#7710!Tlk",
        investorPassword: "Inv#7710!Obs",
      },
      leverage: 100,
      startingBalance: 50_000,
      balance: 48_920,
      equity: 48_760,
      dailyStartEquity: 49_850,
      highWaterMarkEquity: 50_900,
      trailingDrawdown: false,
      maxDailyLossPct: 5,
      maxDrawdownPct: 10,
      profitTargetPct: 8,
      tradingDaysCompleted: 2,
      minTradingDays: 4,
      profitSplitPct: 80,
      completedPayouts: 0,
      totalWithdrawnUsd: 0,
      nextPayoutEligibleDate: "After Phase 2 Pass",
      createdAt: "2026-11-28",
      equitySeries: [
        { day: "Nov 28", equity: 50_000, balance: 50_000 },
        { day: "Nov 29", equity: 50_900, balance: 50_900 },
        { day: "Dec 01", equity: 49_850, balance: 49_850 },
        { day: "Dec 02", equity: 48_760, balance: 48_920 },
      ],
    },
    {
      id: "ACC-61020",
      label: "$25K Classic (Breached)",
      programName: "$25K 2-Step Classic",
      phase: "breached",
      status: "breached",
      platform: "MetaTrader 5",
      server: "ApexMarkets-Eval01",
      loginId: "61020914",
      credentials: {
        masterPassword: "ApX#6102!Brc",
        investorPassword: "Inv#6102!Obs",
      },
      leverage: 100,
      startingBalance: 25_000,
      balance: 23_690,
      equity: 23_690,
      dailyStartEquity: 24_980,
      highWaterMarkEquity: 25_420,
      trailingDrawdown: false,
      maxDailyLossPct: 5,
      maxDrawdownPct: 10,
      profitTargetPct: 8,
      tradingDaysCompleted: 6,
      minTradingDays: 4,
      profitSplitPct: 80,
      completedPayouts: 0,
      totalWithdrawnUsd: 0,
      nextPayoutEligibleDate: "Closed (Breached)",
      breachReason:
        "Daily drawdown exceeded 5.0% ($1,249 limit breached during CPI spike at -5.16% intraday equity).",
      breachForensics: {
        ruleCode: "DAILY_LOSS_LIMIT",
        ruleName: "Max Daily Drawdown (5.0% Equity-Based)",
        ruleVersion: "v2.0 (Grandfathered 2026-09-01)",
        occurredAtUtc: "2026-09-15T12:31:18.420Z",
        thresholdLabel: "-$1,249.00 (-5.00% of $24,980 daily start)",
        actualValueLabel: "-$1,290.00 (-5.16% intraday equity)",
        breachDeltaUsd: -41.0,
        dailyStartEquityUsd: 24_980,
        equityAtBreachUsd: 23_690,
        balanceBeforeBreachUsd: 24_980,
        causingTrade: {
          ticketId: "MT5-88491024",
          symbol: "XAUUSD",
          side: "BUY",
          lots: 1.5,
          entryPrice: 2584.6,
          exitPrice: 2576.0,
          stopLoss: 2578.5,
          realizedPnlUsd: -1290.0,
          openedAtUtc: "2026-09-15T12:28:40Z",
          closedAtUtc: "2026-09-15T12:31:18Z",
          durationSec: 158,
          executionNote:
            "Stop-loss at 2578.50 experienced 25-pip slippage during US CPI print; forced liquidation triggered at 2576.00 when equity crossed $23,731.00 floor.",
        },
        timeline: [
          {
            timeUtc: "2026-09-15 00:00:00 UTC",
            event: "Daily equity snapshot locked at $24,980.00 -> Daily loss floor set to $23,731.00 (-5.0%).",
            severity: "info",
          },
          {
            timeUtc: "2026-09-15 12:28:40 UTC",
            event: "Opened BUY 1.50 lots XAUUSD @ 2584.60 (Ticket MT5-88491024) 1m 20s before US CPI release.",
            severity: "warning",
          },
          {
            timeUtc: "2026-09-15 12:30:04 UTC",
            event: "Near-breach alert dispatched (Email + Telegram): floating equity reached $23,995.00 (79% of daily limit).",
            severity: "warning",
          },
          {
            timeUtc: "2026-09-15 12:31:18 UTC",
            event: "HARD BREACH: Equity touched $23,690.00 (-$41.00 below daily floor). Risk Engine v2.0 flattened position & locked MT5 login 61020914.",
            severity: "breach",
          },
        ],
      },
      createdAt: "2026-09-08",
      equitySeries: [
        { day: "Sep 08", equity: 25_000, balance: 25_000 },
        { day: "Sep 11", equity: 25_420, balance: 25_420 },
        { day: "Sep 14", equity: 24_980, balance: 24_980 },
        { day: "Sep 15", equity: 23_690, balance: 23_690 },
      ],
    },
    {
      id: "CMP-DEC-40821",
      label: "Competition $100K",
      programName: "December Institutional Open",
      phase: "competition",
      stage: "Competition",
      status: "active",
      platform: "MetaTrader 5",
      server: "ApexMarkets-Comp01",
      loginId: "94082101",
      credentials: {
        masterPassword: "ApX#9408!Cmp",
        investorPassword: "Inv#9408!Obs",
      },
      leverage: 50,
      startingBalance: 100_000,
      balance: 107_420,
      equity: 107_420,
      dailyStartEquity: 106_150,
      highWaterMarkEquity: 108_100,
      trailingDrawdown: false,
      maxDailyLossPct: 5,
      maxDrawdownPct: 10,
      profitTargetPct: 0,
      tradingDaysCompleted: 6,
      minTradingDays: 5,
      profitSplitPct: 0,
      completedPayouts: 0,
      totalWithdrawnUsd: 0,
      nextPayoutEligibleDate: "Prize Pool Settlement",
      createdAt: "2026-12-01",
      equitySeries: [
        { day: "Dec 01", equity: 100_000, balance: 100_000 },
        { day: "Dec 02", equity: 103_450, balance: 103_450 },
        { day: "Dec 03", equity: 107_420, balance: 107_420 },
      ],
    },
  ],
  positions: [
    {
      id: "POS-3091",
      accountId: "ACC-90210",
      symbol: "EURUSD",
      side: "BUY",
      lots: 2.5,
      openPrice: 1.0812,
      currentPrice: 1.08412,
      stopLoss: 1.0785,
      takeProfit: 1.088,
      swapUsd: -12.4,
      commissionUsd: -17.5,
      unrealizedPnl: 700.1,
      openedAt: "2026-12-02T08:15:00Z",
    },
    {
      id: "POS-3094",
      accountId: "ACC-90210",
      symbol: "XAUUSD",
      side: "BUY",
      lots: 1.0,
      openPrice: 2644.2,
      currentPrice: 2648.4,
      stopLoss: 2635.0,
      takeProfit: 2665.0,
      swapUsd: 0,
      commissionUsd: -7.0,
      unrealizedPnl: 413.0,
      openedAt: "2026-12-02T09:05:00Z",
    },
    {
      id: "POS-2910",
      accountId: "ACC-88412",
      symbol: "NAS100",
      side: "BUY",
      lots: 1.5,
      openPrice: 20922.0,
      currentPrice: 20942.5,
      stopLoss: 20885.0,
      takeProfit: 21020.0,
      swapUsd: 0,
      commissionUsd: -4.5,
      unrealizedPnl: 280.0,
      openedAt: "2026-12-02T09:12:00Z",
    },
    {
      id: "POS-1822",
      accountId: "ACC-77105",
      symbol: "GBPUSD",
      side: "SELL",
      lots: 1.0,
      openPrice: 1.26685,
      currentPrice: 1.26845,
      stopLoss: 1.2705,
      takeProfit: 1.261,
      swapUsd: 0,
      commissionUsd: -7.0,
      unrealizedPnl: -160.0,
      openedAt: "2026-12-02T07:40:00Z",
    },
  ],
  pendingOrders: [
    {
      id: "ORD-7102",
      accountId: "ACC-90210",
      symbol: "GBPUSD",
      orderType: "BUY LIMIT",
      lots: 1.5,
      triggerPrice: 1.264,
      stopLoss: 1.2605,
      takeProfit: 1.272,
      createdAt: "2026-12-02T07:30:00Z",
      status: "working",
    },
    {
      id: "ORD-7108",
      accountId: "ACC-88412",
      symbol: "XAUUSD",
      orderType: "BUY LIMIT",
      lots: 0.75,
      triggerPrice: 2638.5,
      stopLoss: 2630.0,
      takeProfit: 2662.0,
      createdAt: "2026-12-02T08:45:00Z",
      status: "working",
    },
  ],
  closedTrades: [
    {
      id: "TRD-9811",
      accountId: "ACC-90210",
      symbol: "EURUSD",
      side: "BUY",
      lots: 3.0,
      entryPrice: 1.0764,
      exitPrice: 1.0828,
      stopLoss: 1.0734,
      takeProfit: 1.083,
      pips: 64.0,
      commissionUsd: -21.0,
      swapUsd: -8.0,
      netPnl: 1891.0,
      rMultiple: 2.13,
      durationMins: 195,
      session: "London",
      setupTag: "London Break & Retest",
      openedAt: "2026-11-29T08:10:00Z",
      closedAt: "2026-11-29T11:25:00Z",
    },
    {
      id: "TRD-9806",
      accountId: "ACC-90210",
      symbol: "XAUUSD",
      side: "SELL",
      lots: 1.5,
      entryPrice: 2658.4,
      exitPrice: 2641.2,
      stopLoss: 2666.0,
      takeProfit: 2641.0,
      pips: 172.0,
      commissionUsd: -10.5,
      swapUsd: 0,
      netPnl: 2569.5,
      rMultiple: 2.26,
      durationMins: 140,
      session: "New York",
      setupTag: "NY Open Liquidity Sweep",
      openedAt: "2026-11-28T13:35:00Z",
      closedAt: "2026-11-28T15:55:00Z",
    },
    {
      id: "TRD-9799",
      accountId: "ACC-90210",
      symbol: "NAS100",
      side: "BUY",
      lots: 2.0,
      entryPrice: 20810.0,
      exitPrice: 20768.0,
      stopLoss: 20768.0,
      takeProfit: 20905.0,
      pips: -42.0,
      commissionUsd: -6.0,
      swapUsd: 0,
      netPnl: -846.0,
      rMultiple: -1.0,
      durationMins: 48,
      session: "New York",
      setupTag: "Opening Range Drive",
      openedAt: "2026-11-27T14:32:00Z",
      closedAt: "2026-11-27T15:20:00Z",
    },
    {
      id: "TRD-9791",
      accountId: "ACC-90210",
      symbol: "GBPUSD",
      side: "BUY",
      lots: 2.5,
      entryPrice: 1.2591,
      exitPrice: 1.2672,
      stopLoss: 1.2555,
      takeProfit: 1.2675,
      pips: 81.0,
      commissionUsd: -17.5,
      swapUsd: -6.0,
      netPnl: 2001.5,
      rMultiple: 2.25,
      durationMins: 260,
      session: "Overlap",
      setupTag: "4H Demand Continuation",
      openedAt: "2026-11-26T11:15:00Z",
      closedAt: "2026-11-26T15:35:00Z",
    },
    {
      id: "TRD-9784",
      accountId: "ACC-90210",
      symbol: "USDJPY",
      side: "SELL",
      lots: 2.0,
      entryPrice: 154.62,
      exitPrice: 154.96,
      stopLoss: 154.96,
      takeProfit: 153.8,
      pips: -34.0,
      commissionUsd: -14.0,
      swapUsd: 0,
      netPnl: -456.0,
      rMultiple: -1.0,
      durationMins: 72,
      session: "Asian",
      setupTag: "Range Fade",
      openedAt: "2026-11-25T02:10:00Z",
      closedAt: "2026-11-25T03:22:00Z",
    },
    {
      id: "TRD-9775",
      accountId: "ACC-90210",
      symbol: "EURUSD",
      side: "BUY",
      lots: 3.0,
      entryPrice: 1.0715,
      exitPrice: 1.0789,
      stopLoss: 1.0685,
      takeProfit: 1.079,
      pips: 74.0,
      commissionUsd: -21.0,
      swapUsd: 0,
      netPnl: 2199.0,
      rMultiple: 2.46,
      durationMins: 210,
      session: "London",
      setupTag: "London Break & Retest",
      openedAt: "2026-11-24T08:05:00Z",
      closedAt: "2026-11-24T11:35:00Z",
    },
    {
      id: "TRD-8410",
      accountId: "ACC-88412",
      symbol: "XAUUSD",
      side: "BUY",
      lots: 1.2,
      entryPrice: 2624.5,
      exitPrice: 2639.8,
      stopLoss: 2617.0,
      takeProfit: 2640.0,
      pips: 153.0,
      commissionUsd: -8.4,
      swapUsd: 0,
      netPnl: 1827.6,
      rMultiple: 2.04,
      durationMins: 165,
      session: "New York",
      setupTag: "NY Open Liquidity Sweep",
      openedAt: "2026-11-29T13:45:00Z",
      closedAt: "2026-11-29T16:30:00Z",
    },
    {
      id: "TRD-8402",
      accountId: "ACC-88412",
      symbol: "EURUSD",
      side: "SELL",
      lots: 2.0,
      entryPrice: 1.0842,
      exitPrice: 1.0792,
      stopLoss: 1.0868,
      takeProfit: 1.079,
      pips: 50.0,
      commissionUsd: -14.0,
      swapUsd: 0,
      netPnl: 986.0,
      rMultiple: 1.92,
      durationMins: 130,
      session: "London",
      setupTag: "HTF Supply Rejection",
      openedAt: "2026-11-27T08:30:00Z",
      closedAt: "2026-11-27T10:40:00Z",
    },
    {
      id: "TRD-7102",
      accountId: "ACC-77105",
      symbol: "GBPUSD",
      side: "BUY",
      lots: 1.0,
      entryPrice: 1.2645,
      exitPrice: 1.2608,
      stopLoss: 1.2608,
      takeProfit: 1.2725,
      pips: -37.0,
      commissionUsd: -7.0,
      swapUsd: 0,
      netPnl: -377.0,
      rMultiple: -1.0,
      durationMins: 64,
      session: "London",
      setupTag: "Breakout Chasing",
      openedAt: "2026-12-01T08:15:00Z",
      closedAt: "2026-12-01T09:19:00Z",
    },
  ],
  journal: [
    {
      id: "JRN-101",
      accountId: "ACC-90210",
      tradeId: "TRD-9811",
      title: "Clean London Open Retest on EURUSD",
      symbol: "EURUSD",
      setup: "London Break & Retest",
      emotion: "Calm & Disciplined",
      followedPlan: true,
      rResult: 2.13,
      pnlUsd: 1891,
      notes: "Waited for 15m imbalance fill at 1.0764 after Frankfurt sweep. Moved SL to breakeven at +1R.",
      lesson: "Patience during the first 30 minutes of London keeps drawdown near zero.",
      createdAt: "2026-11-29",
    },
    {
      id: "JRN-102",
      accountId: "ACC-90210",
      tradeId: "TRD-9799",
      title: "Premature NAS100 Long Before NY Cash Open Stabilized",
      symbol: "NAS100",
      setup: "Opening Range Drive",
      emotion: "FOMO",
      followedPlan: false,
      rResult: -1.0,
      pnlUsd: -846,
      notes: "Entered 2 minutes after 09:30 EST bell without waiting for 5m candle close above VWAP.",
      lesson: "Stick strictly to the 09:45 EST rule on index futures.",
      createdAt: "2026-11-27",
    },
    {
      id: "JRN-103",
      accountId: "ACC-88412",
      tradeId: "TRD-8410",
      title: "Gold Continuation Into NY Afternoon Session",
      symbol: "XAUUSD",
      setup: "NY Open Liquidity Sweep",
      emotion: "Calm & Disciplined",
      followedPlan: true,
      rResult: 2.04,
      pnlUsd: 1827.6,
      notes: "Sized at 0.5% risk via Position Calculator; exited cleanly 20 ticks ahead of daily resistance.",
      lesson: "Pre-calculating lot size removes hesitation on volatile XAUUSD entries.",
      createdAt: "2026-11-29",
    },
  ],
  tradingPlan: [
    { id: "PLN-1", category: "Risk Guardrail", text: "Max 0.75% risk per setup (never >2.0% aggregate open exposure)", active: true, adherencePct: 96 },
    { id: "PLN-2", category: "Session & News", text: "No new entries 10 minutes before or after USD/EUR high-impact news", active: true, adherencePct: 92 },
    { id: "PLN-3", category: "Entry Criteria", text: "Higher timeframe (1H/4H) bias aligned with 15m structural break", active: true, adherencePct: 89 },
    { id: "PLN-4", category: "Psychology", text: "Hard stop for the day after 2 consecutive losses (-1.5R max daily cap)", active: true, adherencePct: 100 },
  ],
  withdrawalMethods: [
    {
      id: "WM-1",
      type: "usdt_trc20",
      label: "USDT (TRC-20 Wallet)",
      destinationMasked: "TY7v••••9kL2",
      currency: "USDT",
      minUsd: 100,
      settlementSla: "1–3 hours",
      isDefault: true,
      verified: true,
    },
    {
      id: "WM-RISE",
      type: "rise",
      label: "Rise (Riseworks Global)",
      destinationMasked: "alex.rivera@riseworks.io",
      currency: "USD / Crypto",
      minUsd: 100,
      settlementSla: "Same business day",
      isDefault: false,
      verified: true,
    },
    {
      id: "WM-2",
      type: "wise",
      label: "Wise Multi-Currency",
      destinationMasked: "alex.rivera@••••.io",
      currency: "USD / EUR",
      minUsd: 100,
      settlementSla: "Same business day",
      isDefault: false,
      verified: true,
    },
    {
      id: "WM-3",
      type: "bank_wire",
      label: "Mercury Checking (ACH / Wire)",
      destinationMasked: "Chase •••• 4481",
      currency: "USD",
      minUsd: 500,
      settlementSla: "1–2 business days",
      isDefault: false,
      verified: true,
    },
  ],
  payouts: [
    {
      id: "PAY-4490",
      accountId: "ACC-90210",
      grossProfitUsd: 7_500,
      traderSharePct: 85,
      netPayoutUsd: 6_375,
      methodLabel: "USDC (TRC-20 Wallet)",
      status: "paid",
      requestedAt: "2026-11-15T14:20:00Z",
      settledAt: "2026-11-15T16:05:00Z",
      txHashOrRef: "tron:0x98b4...71e2",
    },
    {
      id: "PAY-4102",
      accountId: "ACC-90210",
      grossProfitUsd: 6_281.25,
      traderSharePct: 80,
      netPayoutUsd: 5_025,
      methodLabel: "Wise Multi-Currency",
      status: "paid",
      requestedAt: "2026-10-30T11:10:00Z",
      settledAt: "2026-10-30T17:40:00Z",
      txHashOrRef: "WISE-8841209",
    },
  ],
  purchases: [
    {
      id: "PUR-901",
      orderNumber: "ORD-2026-8841",
      planName: "$50K 2-Step Standard",
      accountSizeUsd: 50_000,
      platform: "TradeLocker",
      amountPaidUsd: 319,
      paymentMethodLabel: "Credit / Debit Card (Stripe)",
      status: "completed",
      purchasedAt: "2026-11-28T10:14:00Z",
      provisionedAccountId: "ACC-77105",
    },
    {
      id: "PUR-882",
      orderNumber: "ORD-2026-7910",
      planName: "$100K 2-Step Pro",
      accountSizeUsd: 100_000,
      platform: "cTrader",
      amountPaidUsd: 476.1,
      discountCode: "APEX10",
      paymentMethodLabel: "Crypto (USDC / BTC / ETH)",
      status: "completed",
      purchasedAt: "2026-11-19T16:42:00Z",
      provisionedAccountId: "ACC-88412",
    },
    {
      id: "PUR-744",
      orderNumber: "ORD-2026-6102",
      planName: "$200K Prime Institutional",
      accountSizeUsd: 200_000,
      platform: "MetaTrader 5",
      amountPaidUsd: 979,
      paymentMethodLabel: "Credit / Debit Card (Stripe)",
      status: "completed",
      purchasedAt: "2026-10-12T09:05:00Z",
      provisionedAccountId: "ACC-90210",
    },
  ],
  kyc: {
    status: "verified",
    provider: "Sumsub",
    fullName: "Alex Rivera",
    country: "United States",
    documentType: "Passport",
    documentLast4: "8492",
    addressVerified: true,
    selfieLivenessPassed: true,
    agreementSignedAt: "2026-10-12T09:12:00Z",
    submittedAt: "2026-10-10",
    reviewedAt: "2026-10-10",
  },
  sessions: [
    {
      id: "SES-1",
      device: "MacBook Pro 16 · Chrome 131",
      location: "San Francisco, US",
      ip: "172.58.114.29",
      lastActive: "Active now",
      current: true,
    },
    {
      id: "SES-2",
      device: "iPhone 16 Pro · Safari Mobile",
      location: "San Francisco, US",
      ip: "172.58.114.31",
      lastActive: "2 hours ago",
      current: false,
    },
  ],
  apiTokens: [
    {
      id: "TOK-1",
      name: "Quant Journal Sync (Read-Only)",
      prefix: "apex_live_91f4••••••••",
      scopes: ["accounts:read", "trades:read"],
      createdAt: "2026-10-20",
      lastUsed: "14 mins ago",
      status: "active",
    },
  ],
  notifications: [
    {
      id: "NTF-1",
      category: "news",
      title: "High-Impact USD NFP Window in 4 Minutes",
      body: "Funded account ACC-90210 enters restricted news execution window ±5 minutes around 13:30 UTC.",
      at: "Just now",
      read: false,
      href: "/economic-calendar",
    },
    {
      id: "NTF-2",
      category: "account",
      title: "Phase 2 Minimum Trading Days Met (ACC-88412)",
      body: "You have completed 4/4 required trading days on $100K Phase 2. Only +1.08% remains to hit your target.",
      at: "3 hours ago",
      read: false,
      href: "/objectives",
    },
    {
      id: "NTF-3",
      category: "payout",
      title: "Payout PAY-4490 Settled ($6,375.00)",
      body: "USDC (TRC-20) transfer confirmed on-chain in 1h 45m.",
      at: "Nov 15",
      read: true,
      href: "/payout-history",
    },
  ],
  tickets: [
    {
      id: "TKT-3104",
      subject: "Confirming Scaling Tier 1 Eligibility After 2nd Payout",
      category: "Payouts",
      priority: "normal",
      status: "resolved",
      accountId: "ACC-90210",
      updatedAt: "2026-11-18",
      messages: [
        {
          id: "MSG-1",
          sender: "trader",
          senderName: "Alex Rivera",
          body: "Hi team, I just received my 2nd payout on ACC-90210. Will my next cycle unlock 85% split and +25% capital once cumulative return reaches +10%?",
          at: "2026-11-17 15:10 UTC",
        },
        {
          id: "MSG-2",
          sender: "agent",
          senderName: "Maya · Payouts Desk",
          body: "Confirmed! Your account is already upgraded to 85% profit split and you are +2.5% away from the +25% capital boost to $250,000.",
          at: "2026-11-18 09:22 UTC",
        },
      ],
    },
    {
      id: "TKT-3190",
      subject: "cTrader API Read-Only Feed Latency Check",
      category: "Platform / Bridge",
      priority: "low",
      status: "awaiting_trader",
      accountId: "ACC-88412",
      updatedAt: "2026-12-01",
      messages: [
        {
          id: "MSG-3",
          sender: "trader",
          senderName: "Alex Rivera",
          body: "Can you verify whether ACC-88412 is routed to LD4 London node?",
          at: "2026-12-01 11:05 UTC",
        },
        {
          id: "MSG-4",
          sender: "agent",
          senderName: "Devon · Bridge Ops",
          body: "Yes, ACC-88412 is pinned to LD4-Primary (11ms ping). Let us know if you would like NY4 routing instead.",
          at: "2026-12-01 12:14 UTC",
        },
      ],
    },
  ],
  appeals: [],
  consultations: [
    {
      id: "RSK-4012",
      accountId: "ACC-90210",
      slot: "Thu · 15:00 UTC",
      topic: "Scaling Tier 1 Lot Allocation & Risk Cap Audit",
      status: "scheduled",
      createdAt: "2026-12-01",
    },
  ],
  taxResidency: {
    formType: "W-9",
    legalName: "Alex Rivera",
    country: "United States",
    tinLast4: "4821",
    signedAt: "2026-10-12T09:15:00Z",
    status: "signed",
  },
  lastLifecycleAlert: null,
  recoveryCodes: [
    "APX7-K9M2",
    "APX4-N6Q8",
    "APX2-R5T3",
    "APX9-V8W1",
    "APX3-X4Y7",
    "APX6-Z2B5",
    "APX8-C3D9",
    "APX5-F7H4",
  ],
  learningCompletedIds: ["lesson-dd-basics", "lesson-consistency"],
  loyaltyPoints: 2_850,
  redeemedRewardIds: [],
  competitions: [
    {
      id: "cmp-dec-2026",
      title: "December Institutional Open",
      subtitle: "Flagship monthly multi-asset bracket competing on risk-adjusted return and drawdown discipline.",
      monthLabel: "Dec 1 – Dec 31, 2026",
      prizePoolUsd: 25_000,
      entrants: 1_840,
      status: "live",
      joined: true,
      myRank: 34,
      myReturnPct: 7.42,
      myDailyDrawdownUsedPct: 1.15,
      myMaxDrawdownUsedPct: 2.38,
      myTradesCount: 19,
      myTradingDays: 6,
      competitionAccountId: "CMP-DEC-40821",
      startingEquityUsd: 100_000,
      maxDailyLossPct: 5,
      maxDrawdownPct: 10,
      minTradingDays: 5,
      leverage: 50,
      prizeSpotsPaid: 10,
      allowedInstruments: "FX Majors, Crosses, XAUUSD, US30, NAS100",
      eaAllowed: false,
      newsTradingAllowed: false,
      daysRemainingLabel: "26d left",
      rulesSummary: "5% max daily drawdown · 10% max overall loss · $100K demo equity · Min 5 trading days",
      prizes: [
        { place: "1st Place", reward: "$10,000 Cash + $200K Funded Account", cashUsd: 10_000, accountGrant: "$200K Prime Funded" },
        { place: "2nd Place", reward: "$5,000 Cash + $100K Funded Account", cashUsd: 5_000, accountGrant: "$100K 2-Step Funded" },
        { place: "3rd Place", reward: "$2,500 Cash + $100K Challenge", cashUsd: 2_500, accountGrant: "$100K Challenge" },
        { place: "4th–10th", reward: "$1,071 Cash + $50K Challenge", cashUsd: 1_071, accountGrant: "$50K Challenge" },
      ],
      standings: [
        { rank: 1, handle: "MacroVanguard", country: "UK", returnPct: 23.64, equityUsd: 123_640, maxDrawdownPct: 1.82, winRatePct: 68, profitFactor: 2.61, tradesCount: 29 },
        { rank: 2, handle: "NordicPips", country: "SE", returnPct: 20.18, equityUsd: 120_180, maxDrawdownPct: 2.41, winRatePct: 64, profitFactor: 2.34, tradesCount: 34 },
        { rank: 3, handle: "GoldVector", country: "AE", returnPct: 18.75, equityUsd: 118_750, maxDrawdownPct: 3.12, winRatePct: 61, profitFactor: 2.18, tradesCount: 25 },
        { rank: 4, handle: "LondonOpenFX", country: "DE", returnPct: 15.92, equityUsd: 115_920, maxDrawdownPct: 2.09, winRatePct: 59, profitFactor: 2.02, tradesCount: 21 },
        { rank: 5, handle: "TokyoSessionX", country: "JP", returnPct: 14.48, equityUsd: 114_480, maxDrawdownPct: 2.94, winRatePct: 63, profitFactor: 1.98, tradesCount: 31 },
        { rank: 6, handle: "ZurichYield", country: "CH", returnPct: 13.84, equityUsd: 113_840, maxDrawdownPct: 1.65, winRatePct: 66, profitFactor: 2.15, tradesCount: 18 },
        { rank: 7, handle: "ApexQuantNY", country: "US", returnPct: 12.69, equityUsd: 112_690, maxDrawdownPct: 2.77, winRatePct: 57, profitFactor: 1.88, tradesCount: 26 },
        { rank: 8, handle: "AlpineSwing", country: "AT", returnPct: 12.11, equityUsd: 112_110, maxDrawdownPct: 3.35, winRatePct: 56, profitFactor: 1.81, tradesCount: 22 },
        { rank: 9, handle: "SterlingTape", country: "UK", returnPct: 11.74, equityUsd: 111_740, maxDrawdownPct: 2.88, winRatePct: 60, profitFactor: 1.92, tradesCount: 24 },
        { rank: 10, handle: "VegaLondon", country: "NL", returnPct: 11.35, equityUsd: 111_350, maxDrawdownPct: 3.44, winRatePct: 58, profitFactor: 1.85, tradesCount: 27 },
      ],
    },
    {
      id: "cmp-gold-sprint",
      title: "London–NY Gold & Indices Sprint",
      subtitle: "High-tempo 20-day tournament restricted to XAUUSD, US30, and NAS100 overlap execution.",
      monthLabel: "Dec 1 – Dec 20, 2026",
      prizePoolUsd: 15_000,
      entrants: 980,
      status: "live",
      joined: false,
      startingEquityUsd: 100_000,
      maxDailyLossPct: 4,
      maxDrawdownPct: 8,
      minTradingDays: 4,
      leverage: 30,
      prizeSpotsPaid: 10,
      allowedInstruments: "XAUUSD, XAGUSD, US30, NAS100, SPX500",
      eaAllowed: false,
      newsTradingAllowed: true,
      daysRemainingLabel: "15d left",
      rulesSummary: "4% max daily drawdown · 8% max loss · Metals & US Indices only · News trading permitted",
      prizes: [
        { place: "1st Place", reward: "$6,000 Cash + $100K Prime Account", cashUsd: 6_000, accountGrant: "$100K Prime Funded" },
        { place: "2nd Place", reward: "$3,000 Cash + $100K Challenge", cashUsd: 3_000, accountGrant: "$100K Challenge" },
        { place: "3rd–10th", reward: "$750 Cash + $50K Challenge", cashUsd: 750, accountGrant: "$50K Challenge" },
      ],
      standings: [
        { rank: 1, handle: "BullionDesk", country: "SG", returnPct: 17.85, equityUsd: 117_850, maxDrawdownPct: 1.94, winRatePct: 67, profitFactor: 2.48, tradesCount: 19 },
        { rank: 2, handle: "NYOverlapPro", country: "US", returnPct: 15.22, equityUsd: 115_220, maxDrawdownPct: 2.26, winRatePct: 62, profitFactor: 2.19, tradesCount: 24 },
        { rank: 3, handle: "KrakowMacro", country: "PL", returnPct: 13.41, equityUsd: 113_410, maxDrawdownPct: 2.68, winRatePct: 58, profitFactor: 1.97, tradesCount: 16 },
        { rank: 10, handle: "SohoScalp", country: "UK", returnPct: 8.62, equityUsd: 108_620, maxDrawdownPct: 3.12, winRatePct: 55, profitFactor: 1.78, tradesCount: 21 },
      ],
    },
    {
      id: "cmp-jan-2027",
      title: "New Year Macro Cup",
      subtitle: "Institutional Q1 kickoff bracket with automated strategy & EA support on $100K demo equity.",
      monthLabel: "Jan 4 – Jan 31, 2027",
      prizePoolUsd: 35_000,
      entrants: 620,
      status: "upcoming",
      joined: false,
      startingEquityUsd: 100_000,
      maxDailyLossPct: 4,
      maxDrawdownPct: 8,
      minTradingDays: 5,
      leverage: 100,
      prizeSpotsPaid: 5,
      allowedInstruments: "All FX, Commodities, Crypto CFDs, Indices",
      eaAllowed: true,
      newsTradingAllowed: true,
      daysRemainingLabel: "Starts in 30d",
      rulesSummary: "4% max daily drawdown · 8% max loss · EAs & overnight holds permitted · Top 5 paid",
      prizes: [
        { place: "1st Place", reward: "$15,000 Cash + $200K Prime Account", cashUsd: 15_000, accountGrant: "$200K Prime Funded" },
        { place: "2nd–5th", reward: "$5,000 Cash + $100K Challenge", cashUsd: 5_000, accountGrant: "$100K Challenge" },
      ],
      standings: [],
    },
    {
      id: "cmp-nov-2026",
      title: "November FX Precision Cup",
      subtitle: "Completed monthly FX majors cup featuring 2,140 verified participants across 42 desks.",
      monthLabel: "Nov 1 – Nov 30, 2026",
      prizePoolUsd: 20_000,
      entrants: 2_140,
      status: "completed",
      joined: true,
      myRank: 18,
      myReturnPct: 11.84,
      myDailyDrawdownUsedPct: 1.42,
      myMaxDrawdownUsedPct: 2.95,
      myTradesCount: 31,
      myTradingDays: 14,
      competitionAccountId: "CMP-NOV-40821",
      startingEquityUsd: 100_000,
      maxDailyLossPct: 5,
      maxDrawdownPct: 10,
      minTradingDays: 5,
      leverage: 50,
      prizeSpotsPaid: 10,
      allowedInstruments: "G10 FX Pairs & XAUUSD",
      eaAllowed: false,
      newsTradingAllowed: false,
      daysRemainingLabel: "Settled",
      winnerHandle: "MacroVanguard",
      winnerReturnPct: 26.4,
      rulesSummary: "5% max daily drawdown · 10% max overall loss · G10 FX & Gold · Settled Dec 1",
      prizes: [
        { place: "1st Place", reward: "$8,000 Cash + $200K Funded Account", cashUsd: 8_000, accountGrant: "$200K Prime Funded" },
        { place: "2nd Place", reward: "$4,000 Cash + $100K Funded Account", cashUsd: 4_000, accountGrant: "$100K 2-Step Funded" },
        { place: "3rd–10th", reward: "$1,000 Cash + $50K Challenge", cashUsd: 1_000, accountGrant: "$50K Challenge" },
      ],
      standings: [
        { rank: 1, handle: "MacroVanguard", country: "UK", returnPct: 26.4, equityUsd: 126_400, maxDrawdownPct: 1.71, winRatePct: 71, profitFactor: 2.82, tradesCount: 36 },
        { rank: 2, handle: "ZurichYield", country: "CH", returnPct: 22.95, equityUsd: 122_950, maxDrawdownPct: 2.04, winRatePct: 66, profitFactor: 2.41, tradesCount: 28 },
        { rank: 3, handle: "LondonOpenFX", country: "DE", returnPct: 19.3, equityUsd: 119_300, maxDrawdownPct: 2.55, winRatePct: 62, profitFactor: 2.18, tradesCount: 33 },
        { rank: 10, handle: "ApexQuantNY", country: "US", returnPct: 14.12, equityUsd: 114_120, maxDrawdownPct: 2.91, winRatePct: 58, profitFactor: 1.94, tradesCount: 29 },
      ],
    },
  ],
  documents: [
    {
      id: "DOC-1",
      kind: "certificate",
      title: "Funded Trader Official Certificate — $200K Prime",
      subtitle: "Verified completion of Phase 1 & Phase 2 Evaluations",
      accountId: "ACC-90210",
      issuedAt: "2026-10-12",
      refCode: "CERT-APEX-90210",
    },
    {
      id: "DOC-2",
      kind: "certificate",
      title: "Profit Split Payout Certificate — $6,375.00",
      subtitle: "Issued upon verified settlement of PAY-4490",
      accountId: "ACC-90210",
      issuedAt: "2026-11-15",
      amountLabel: "$6,375.00",
      refCode: "PAYOUT-CERT-4490",
    },
    {
      id: "DOC-3",
      kind: "statement",
      title: "November 2026 Monthly Trading Statement",
      subtitle: "Closed P&L, swaps, commissions & daily balance ledger",
      accountId: "ACC-90210",
      issuedAt: "2026-12-01",
      refCode: "STMT-2026-11",
    },
    {
      id: "DOC-4",
      kind: "tax",
      title: "2026 Independent Contractor Payout Summary (1099-NEC Ready)",
      subtitle: "Cumulative YTD funded profit splits settled",
      issuedAt: "2026-11-30",
      amountLabel: "$11,400.00",
      refCode: "TAX-2026-YTD",
    },
    {
      id: "DOC-5",
      kind: "invoice",
      title: "Invoice ORD-2026-8841 — $50K 2-Step Standard",
      subtitle: "Paid via Credit / Debit Card (Stripe)",
      accountId: "ACC-77105",
      issuedAt: "2026-11-28",
      amountLabel: "$319.00",
      refCode: "INV-2026-8841",
    },
    {
      id: "DOC-6",
      kind: "agreement",
      title: "Signed Funded Trader Services Agreement",
      subtitle: "Counter-signed 85/15 profit split terms & risk addendum",
      accountId: "ACC-90210",
      issuedAt: "2026-10-12",
      refCode: "AGR-90210-V2",
    },
  ],
  priceAlerts: [
    {
      id: "ALR-101",
      symbol: "XAUUSD",
      condition: "above",
      targetPrice: 2662.0,
      note: "NY resistance breakout zone",
      active: true,
      createdAt: "2026-12-16T08:15:00Z",
    },
    {
      id: "ALR-102",
      symbol: "EURUSD",
      condition: "below",
      targetPrice: 1.0815,
      note: "London session demand sweep",
      active: true,
      createdAt: "2026-12-16T09:00:00Z",
    },
  ],
  executionLog: [
    {
      id: "LOG-1001",
      at: "2026-12-16T09:12:04.218Z",
      accountId: "ACC-90210",
      category: "system",
      message: "Connected to ApexMarkets-Live04 (NY4 Equinix LP Bridge · Raw Spreads)",
      latencyMs: 12,
    },
    {
      id: "LOG-1002",
      at: "2026-12-16T09:28:11.402Z",
      accountId: "ACC-90210",
      category: "fill",
      symbol: "XAUUSD",
      message: "MARKET BUY 1.50L XAUUSD filled @ 2641.20 (SL 2628.00 / TP 2670.00)",
      latencyMs: 14,
      slippagePips: 0.1,
    },
    {
      id: "LOG-1003",
      at: "2026-12-16T09:44:39.880Z",
      accountId: "ACC-90210",
      category: "order",
      symbol: "EURUSD",
      message: "BUY LIMIT 2.00L EURUSD placed @ 1.08180 (GTC)",
      latencyMs: 11,
    },
  ],
};

const STORAGE_KEY = "pfaas:trader:portal:v1";
const STORE_EVENT = "pfaas:trader:store-updated";
const listeners = new Set<() => void>();

let memoryState: TraderStoreState = INITIAL_STATE;
let cachedRaw: string | null | undefined = undefined;
let cachedState: TraderStoreState = INITIAL_STATE;

function readState(): TraderStoreState {
  if (typeof window === "undefined") return memoryState;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === cachedRaw) return cachedState;
    cachedRaw = raw;
    if (!raw) {
      cachedState = memoryState;
      return cachedState;
    }
    const parsed = JSON.parse(raw) as Partial<TraderStoreState>;
    if (parsed && Array.isArray(parsed.accounts) && parsed.profile) {
      cachedState = {
        ...INITIAL_STATE,
        ...parsed,
        accounts: parsed.accounts.map((acc) => {
          const seedAcc = INITIAL_STATE.accounts.find((seed) => seed.id === acc.id);
          const withForensics =
            seedAcc?.breachForensics && !acc.breachForensics
              ? { ...acc, breachForensics: seedAcc.breachForensics }
              : acc;
          return withForensics.credentials
            ? withForensics
            : {
                ...withForensics,
                credentials: seedAcc?.credentials ?? {
                  masterPassword: `ApX#${acc.loginId.slice(-4)}!Trd`,
                  investorPassword: `Inv#${acc.loginId.slice(-4)}!Obs`,
                },
              };
        }),
        appeals: Array.isArray(parsed.appeals) ? parsed.appeals : INITIAL_STATE.appeals,
        consultations: Array.isArray(parsed.consultations)
          ? parsed.consultations
          : INITIAL_STATE.consultations,
        taxResidency: parsed.taxResidency ?? INITIAL_STATE.taxResidency,
        lastLifecycleAlert:
          parsed.lastLifecycleAlert !== undefined
            ? parsed.lastLifecycleAlert
            : INITIAL_STATE.lastLifecycleAlert,
        recoveryCodes: Array.isArray(parsed.recoveryCodes) && parsed.recoveryCodes.length > 0
          ? parsed.recoveryCodes
          : INITIAL_STATE.recoveryCodes,
        learningCompletedIds: Array.isArray(parsed.learningCompletedIds)
          ? parsed.learningCompletedIds
          : INITIAL_STATE.learningCompletedIds,
        loyaltyPoints:
          typeof parsed.loyaltyPoints === "number"
            ? parsed.loyaltyPoints
            : INITIAL_STATE.loyaltyPoints,
        redeemedRewardIds: Array.isArray(parsed.redeemedRewardIds)
          ? parsed.redeemedRewardIds
          : INITIAL_STATE.redeemedRewardIds,
        kyc: {
          ...INITIAL_STATE.kyc,
          ...(parsed.kyc ?? {}),
        },
        profile: {
          ...INITIAL_STATE.profile,
          ...parsed.profile,
          notifPrefs: {
            ...INITIAL_STATE.profile.notifPrefs,
            ...(parsed.profile.notifPrefs ?? {}),
          },
        },
        quotes:
          Array.isArray(parsed.quotes) && parsed.quotes.length > 0
            ? [
                ...parsed.quotes.map((q) => {
                  const seed =
                    MARKET_WATCH_QUOTES.find((m) => m.symbol === q.symbol) ??
                    MARKET_WATCH_QUOTES[0];
                  return {
                    ...seed,
                    ...q,
                    swapLong: typeof q.swapLong === "number" ? q.swapLong : seed.swapLong,
                    swapShort: typeof q.swapShort === "number" ? q.swapShort : seed.swapShort,
                    sessionOpen: typeof q.sessionOpen === "boolean" ? q.sessionOpen : seed.sessionOpen,
                    sessionWindow: q.sessionWindow ?? seed.sessionWindow,
                  };
                }),
                ...MARKET_WATCH_QUOTES.filter(
                  (seed) => !parsed.quotes?.some((q) => q.symbol === seed.symbol),
                ).map((seed) => ({ ...seed })),
              ]
            : INITIAL_STATE.quotes,
        priceAlerts: Array.isArray(parsed.priceAlerts)
          ? parsed.priceAlerts
          : INITIAL_STATE.priceAlerts,
        executionLog: Array.isArray(parsed.executionLog)
          ? parsed.executionLog
          : INITIAL_STATE.executionLog,
        signedAgreementIds: Array.isArray(parsed.signedAgreementIds)
          ? parsed.signedAgreementIds
          : INITIAL_STATE.signedAgreementIds,
        referralStats: parsed.referralStats ?? INITIAL_STATE.referralStats,
        affiliateFunnel: parsed.affiliateFunnel ?? INITIAL_STATE.affiliateFunnel,
        affiliateCoupons: Array.isArray(parsed.affiliateCoupons)
          ? parsed.affiliateCoupons
          : INITIAL_STATE.affiliateCoupons,
        competitions: Array.isArray(parsed.competitions)
          ? [
              ...INITIAL_STATE.competitions.map((seed) => {
                const existing = parsed.competitions?.find((c) => c.id === seed.id);
                if (!existing) return seed;
                return {
                  ...seed,
                  ...existing,
                  prizes: existing.prizes?.length ? existing.prizes : seed.prizes,
                  standings:
                    Array.isArray(existing.standings) && existing.standings.length > 0
                      ? existing.standings
                      : seed.standings,
                };
              }),
              ...parsed.competitions.filter(
                (c) => !INITIAL_STATE.competitions.some((seed) => seed.id === c.id),
              ),
            ]
          : INITIAL_STATE.competitions,
      };
      return cachedState;
    }
  } catch {
    /* ignore */
  }
  return memoryState;
}

function writeState(next: TraderStoreState): void {
  memoryState = next;
  if (typeof window !== "undefined") {
    try {
      const raw = JSON.stringify(next);
      cachedRaw = raw;
      cachedState = next;
      window.localStorage.setItem(STORAGE_KEY, raw);
      window.dispatchEvent(new CustomEvent(STORE_EVENT));
    } catch {
      cachedState = next;
    }
  }
  listeners.forEach((cb) => cb());
}

const processedLifecycleEventIds = new Set<string>();
let crossAppBridgeBound = false;

function mapSharedTemplateToCatalogItem(t: SharedChallengeTemplate): ChallengeCatalogItem {
  return {
    id: t.id,
    name: t.name,
    model: t.type,
    accountSizeUsd: t.accountSize,
    priceUsd: t.feeUsd,
    profitTargetStep1Pct: t.profitTargetPct,
    profitTargetStep2Pct: t.type === "2-Step Evaluation" ? Math.max(4, Math.round(t.profitTargetPct * 0.625)) : undefined,
    maxDailyLossPct: t.dailyLossPct,
    maxDrawdownPct: t.maxDrawdownPct,
    trailingDrawdown: t.trailingDrawdown,
    profitSplitPct: t.profitSplitPct,
    minTradingDays: t.minTradingDays,
    leverage: t.type === "Instant Funded" ? 30 : t.type === "1-Step Express" ? 50 : 100,
    payoutCadence: "Bi-weekly (14d)",
    highlights: [
      `Published by Prop Firm Ops (${t.publishedAt.slice(0, 10)})`,
      `${t.profitSplitPct}% trader split · ${t.trailingDrawdown ? "Trailing" : "Static"} DD`,
      `Min ${t.minTradingDays} trading days`,
    ],
  };
}

export function getMergedChallengeCatalog(): ChallengeCatalogItem[] {
  const shared = listSharedChallengeTemplates();
  if (shared.length === 0) return CHALLENGE_CATALOG;
  const byId = new Map<string, ChallengeCatalogItem>();
  for (const tpl of shared) {
    byId.set(tpl.id, mapSharedTemplateToCatalogItem(tpl));
  }
  for (const base of CHALLENGE_CATALOG) {
    if (!byId.has(base.id)) byId.set(base.id, base);
  }
  return Array.from(byId.values());
}

/**
 * Bidirectional Cross-App Sync:
 * Projects incoming Prop-Admin lifecycle verdicts, shared appeal decisions,
 * and shared support replies into TraderStoreState idempotently.
 */
export function syncIncomingCrossAppVerdicts(): void {
  if (typeof window === "undefined") return;
  const s = readState();
  let mutated = false;
  let nextKyc = s.kyc;
  let nextPayouts = s.payouts;
  let nextAccounts = s.accounts;
  let nextAppeals = s.appeals;
  let nextTickets = s.tickets;
  let nextNotifications = s.notifications;

  const pushNotif = (notif: Omit<NotificationItem, "id" | "at" | "read">) => {
    nextNotifications = [
      {
        ...notif,
        id: `NTF-SYNC-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        at: "Just now",
        read: false,
      },
      ...nextNotifications,
    ];
    mutated = true;
  };

  // 1. Merge Shared Appeals decisions from Prop Admin
  const sharedAppeals = listSharedTraderAppeals();
  if (sharedAppeals.length > 0) {
    const localMap = new Map(nextAppeals.map((a) => [a.id, a]));
    let appealsChanged = false;
    for (const sa of sharedAppeals) {
      const existing = localMap.get(sa.id);
      if (!existing) {
        localMap.set(sa.id, {
          id: sa.id,
          accountId: sa.accountId,
          kind: sa.kind,
          symbol: sa.symbol,
          affectedTradeIds: sa.affectedTradeIds,
          reason: sa.reason,
          windowStart: sa.windowStart,
          windowEnd: sa.windowEnd,
          status: sa.status,
          submittedAt: sa.submittedAt,
          decidedAt: sa.decidedAt,
          decidedBy: sa.decidedBy,
          decisionNote: sa.decisionNote,
        });
        appealsChanged = true;
      } else if (
        existing.status !== sa.status ||
        existing.decisionNote !== sa.decisionNote
      ) {
        localMap.set(sa.id, {
          ...existing,
          status: sa.status,
          decidedAt: sa.decidedAt,
          decidedBy: sa.decidedBy,
          decisionNote: sa.decisionNote,
        });
        appealsChanged = true;
      }
    }
    if (appealsChanged) {
      nextAppeals = Array.from(localMap.values()).sort((a, b) =>
        b.submittedAt.localeCompare(a.submittedAt),
      );
      mutated = true;
    }
  }

  // 2. Merge Shared Support Ticket replies from Prop Admin
  const sharedTickets = listSharedSupportTickets();
  if (sharedTickets.length > 0) {
    let ticketsChanged = false;
    const updatedTickets = [...nextTickets];
    for (const st of sharedTickets) {
      const idx = updatedTickets.findIndex((t) => t.id === st.id);
      if (idx >= 0) {
        const localTkt = updatedTickets[idx];
        const existingIds = new Set(localTkt.messages.map((m) => m.id));
        const newMsgs = st.messages.filter((m) => !existingIds.has(m.id));
        const mappedStatus: SupportTicketItem["status"] =
          st.status === "closed"
            ? "resolved"
            : st.status === "pending"
              ? "awaiting_trader"
              : "open";
        if (newMsgs.length > 0 || localTkt.status !== mappedStatus) {
          updatedTickets[idx] = {
            ...localTkt,
            status: mappedStatus,
            updatedAt: st.updatedAt.slice(0, 10),
            messages: [
              ...localTkt.messages,
              ...newMsgs.map((m) => ({
                id: m.id,
                sender: (m.role === "trader" ? "trader" : "agent") as "trader" | "agent",
                senderName: m.author,
                body: m.body,
                at: m.createdAt.slice(0, 16).replace("T", " "),
                attachmentName: m.attachmentName,
              })),
            ],
          };
          ticketsChanged = true;
        }
      }
    }
    if (ticketsChanged) {
      nextTickets = updatedTickets;
      mutated = true;
    }
  }

  // 3. Project Prop-Admin / System lifecycle events
  const events: LifecycleEvent[] = readLifecycleLog();
  for (const ev of events) {
    if (processedLifecycleEventIds.has(ev.id)) continue;
    processedLifecycleEventIds.add(ev.id);
    if (ev.actor === "trader") continue;

    const p = ev.payload ?? {};
    const targetAccountId =
      typeof p.accountId === "string"
        ? p.accountId
        : ev.entity.kind === "account"
          ? ev.entity.id
          : undefined;

    switch (ev.name) {
      case "kyc.approved": {
        if (nextKyc.status !== "verified") {
          nextKyc = {
            ...nextKyc,
            status: "verified",
            reviewedAt: ev.at.slice(0, 10),
          };
          pushNotif({
            category: "account",
            title: "KYC Verification Approved",
            body: "Compliance desk verified your identity documents. Payouts are unlocked.",
            href: "/verification",
          });
        }
        break;
      }
      case "kyc.rejected": {
        if (nextKyc.status !== "action_required") {
          nextKyc = {
            ...nextKyc,
            status: "action_required",
            reviewedAt: ev.at.slice(0, 10),
          };
          pushNotif({
            category: "account",
            title: "KYC Action Required",
            body:
              typeof p.reason === "string" && p.reason
                ? p.reason
                : "Please re-submit clear identity documentation.",
            href: "/verification",
          });
        }
        break;
      }
      case "payout.approved":
      case "payout.paid":
      case "payout.rejected": {
        const payId = ev.entity.id;
        const targetStatus: PayoutRecord["status"] =
          ev.name === "payout.paid"
            ? "paid"
            : ev.name === "payout.approved"
              ? "approved"
              : "rejected";
        const idx = nextPayouts.findIndex(
          (pay) => pay.id === payId || pay.txHashOrRef === payId,
        );
        if (idx >= 0 && nextPayouts[idx].status !== targetStatus) {
          const prev = nextPayouts[idx];
          nextPayouts = nextPayouts.map((pay, i) =>
            i === idx
              ? {
                  ...pay,
                  status: targetStatus,
                  settledAt: targetStatus === "paid" ? ev.at : pay.settledAt,
                  reviewNote:
                    typeof p.reason === "string" ? p.reason : pay.reviewNote,
                }
              : pay,
          );
          if (targetStatus === "rejected") {
            nextAccounts = nextAccounts.map((a) =>
              a.id === prev.accountId
                ? {
                    ...a,
                    balance: Number((a.balance + prev.grossProfitUsd).toFixed(2)),
                    equity: Number((a.equity + prev.grossProfitUsd).toFixed(2)),
                  }
                : a,
            );
          }
          pushNotif({
            category: "payout",
            title: `Payout ${prev.id} ${targetStatus.toUpperCase()}`,
            body:
              typeof p.reason === "string" && p.reason
                ? p.reason
                : `${prev.methodLabel} · $${prev.netPayoutUsd.toLocaleString()}`,
            href: `/payout-detail?id=${prev.id}`,
          });
        }
        break;
      }
      case "appeal.accepted":
      case "appeal.rejected": {
        const verdict = ev.name === "appeal.accepted" ? "accepted" : "rejected";
        const appealId = ev.entity.id;
        nextAppeals = nextAppeals.map((a) =>
          a.id === appealId
            ? {
                ...a,
                status: verdict,
                decidedAt: ev.at,
                decidedBy: typeof p.actor === "string" ? p.actor : "Prop Risk Desk",
                decisionNote:
                  typeof p.note === "string"
                    ? p.note
                    : typeof p.reason === "string"
                      ? p.reason
                      : a.decisionNote,
              }
            : a,
        );
        pushNotif({
          category: "risk",
          title: `Appeal ${appealId} ${verdict.toUpperCase()}`,
          body:
            typeof p.note === "string"
              ? p.note
              : `Your breach/outage claim was ${verdict} by Prop Risk Operations.`,
          href: "/account-breach",
        });
        break;
      }
      case "breach.reversed": {
        if (targetAccountId) {
          nextAccounts = nextAccounts.map((a) =>
            a.id === targetAccountId
              ? {
                  ...a,
                  status: "active",
                  phase: a.phase === "breached" ? "phase_1" : a.phase,
                  breachReason: undefined,
                }
              : a,
          );
          pushNotif({
            category: "account",
            title: `Breach Reversed on ${targetAccountId}`,
            body: "Prop Risk Desk reversed the breach and restored trading access.",
            href: `/account-detail?id=${targetAccountId}`,
          });
        }
        break;
      }
      case "account.extended": {
        pushNotif({
          category: "account",
          title: `Evaluation Extended (${targetAccountId ?? s.activeAccountId})`,
          body: "Prop Operations granted an evaluation period extension.",
          href: targetAccountId ? `/account-detail?id=${targetAccountId}` : "/my-accounts",
        });
        break;
      }
      case "account.blocked": {
        if (targetAccountId) {
          nextAccounts = nextAccounts.map((a) =>
            a.id === targetAccountId ? { ...a, status: "locked", phase: "locked" } : a,
          );
          pushNotif({
            category: "risk",
            title: `Account ${targetAccountId} Locked`,
            body:
              typeof p.reason === "string"
                ? p.reason
                : "Trading temporarily locked by Prop Compliance.",
            href: "/account-locked",
          });
        }
        break;
      }
      case "account.re-enabled": {
        if (targetAccountId) {
          nextAccounts = nextAccounts.map((a) =>
            a.id === targetAccountId
              ? {
                  ...a,
                  status: "active",
                  phase: a.phase === "locked" ? "phase_1" : a.phase,
                }
              : a,
          );
          pushNotif({
            category: "account",
            title: `Account ${targetAccountId} Re-Enabled`,
            body: "Trading access has been restored by Prop Operations.",
            href: `/account-detail?id=${targetAccountId}`,
          });
        }
        break;
      }
      case "account.reset": {
        if (targetAccountId) {
          nextAccounts = nextAccounts.map((a) =>
            a.id === targetAccountId
              ? {
                  ...a,
                  status: "active",
                  phase: "phase_1",
                  balance: a.startingBalance,
                  equity: a.startingBalance,
                  dailyStartEquity: a.startingBalance,
                  highWaterMarkEquity: a.startingBalance,
                  tradingDaysCompleted: 0,
                  breachReason: undefined,
                }
              : a,
          );
          pushNotif({
            category: "account",
            title: `Account ${targetAccountId} Reset`,
            body: "Starting balance and drawdown limits have been restored.",
            href: `/account-detail?id=${targetAccountId}`,
          });
        }
        break;
      }
      case "account.manual-pass": {
        if (targetAccountId) {
          nextAccounts = nextAccounts.map((a) => {
            if (a.id !== targetAccountId) return a;
            const nextPhase: AccountPhase = a.phase === "phase_1" ? "phase_2" : "funded";
            return {
              ...a,
              status: "active",
              phase: nextPhase,
              balance: a.startingBalance,
              equity: a.startingBalance,
              dailyStartEquity: a.startingBalance,
              highWaterMarkEquity: a.startingBalance,
              profitTargetPct: nextPhase === "phase_2" ? 5 : 0,
              nextPayoutEligibleDate:
                nextPhase === "funded" ? "Available Now" : "After Phase 2 Pass",
            };
          });
          pushNotif({
            category: "account",
            title: `Evaluation Passed (${targetAccountId})`,
            body: "Prop Operations promoted your evaluation account to the next stage.",
            href: "/evaluation-passed",
          });
        }
        break;
      }
      case "scaling.milestone-reached": {
        if (targetAccountId) {
          const boost = typeof p.newCapitalUsd === "number" ? p.newCapitalUsd : undefined;
          const nextSplit = typeof p.profitSplitPct === "number" ? p.profitSplitPct : undefined;
          nextAccounts = nextAccounts.map((a) => {
            if (a.id !== targetAccountId) return a;
            const newCap = boost ?? Math.round(a.startingBalance * 1.25);
            const delta = Math.max(0, newCap - a.startingBalance);
            return {
              ...a,
              startingBalance: newCap,
              balance: Number((a.balance + delta).toFixed(2)),
              equity: Number((a.equity + delta).toFixed(2)),
              dailyStartEquity: Number((a.dailyStartEquity + delta).toFixed(2)),
              profitSplitPct: nextSplit ?? Math.min(90, a.profitSplitPct + 5),
            };
          });
          pushNotif({
            category: "account",
            title: `Scaling Milestone Unlocked (${targetAccountId})`,
            body: "Your funded allocation and profit split tier have been upgraded.",
            href: "/scaling-tracker",
          });
        }
        break;
      }
      case "support.reply-sent": {
        pushNotif({
          category: "system",
          title: `New Support Reply (${ev.entity.id})`,
          body:
            typeof p.preview === "string"
              ? p.preview
              : "A specialist replied to your support ticket.",
          href: `/ticket-detail?id=${ev.entity.id}`,
        });
        break;
      }
      default:
        break;
    }
  }

  if (mutated) {
    writeState({
      ...s,
      kyc: nextKyc,
      payouts: nextPayouts,
      accounts: nextAccounts,
      appeals: nextAppeals,
      tickets: nextTickets,
      notifications: nextNotifications,
    });
  }
}

function ensureCrossAppBridge(): void {
  if (crossAppBridgeBound || typeof window === "undefined") return;
  crossAppBridgeBound = true;
  window.addEventListener("storage", (e) => {
    if (e.key === LIFECYCLE_LOG_KEY || e.key === null) {
      syncIncomingCrossAppVerdicts();
    }
  });
  subscribeSharedAppeals(() => {
    syncIncomingCrossAppVerdicts();
  });
  subscribeSharedSupportTickets(() => {
    syncIncomingCrossAppVerdicts();
  });
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  if (typeof window === "undefined") {
    return () => {
      listeners.delete(cb);
    };
  }
  ensureCrossAppBridge();
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY || e.key === null) {
      cachedRaw = undefined;
      cb();
    }
  };
  const onCustom = () => {
    cachedRaw = undefined;
    cb();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(STORE_EVENT, onCustom);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(STORE_EVENT, onCustom);
  };
}

export function useTraderStore(): TraderStoreState {
  return useSyncExternalStore(subscribe, readState, () => INITIAL_STATE);
}

export function getActiveAccount(state: TraderStoreState): TraderAccount {
  return (
    state.accounts.find((a) => a.id === state.activeAccountId) ??
    state.accounts[0]
  );
}

/* ------------------------------------------------------------------ */
/* Store Mutations                                                    */
/* ------------------------------------------------------------------ */

export function setActiveAccountId(accountId: string): void {
  const s = readState();
  if (!s.accounts.some((a) => a.id === accountId)) return;
  writeState({ ...s, activeAccountId: accountId });
}

export function toggleTraderDarkMode(dark?: boolean): void {
  const s = readState();
  const nextDark = typeof dark === "boolean" ? dark : !s.profile.darkMode;
  if (typeof document !== "undefined") {
    document.documentElement.classList.toggle("dark", nextDark);
  }
  writeState({
    ...s,
    profile: { ...s.profile, darkMode: nextDark },
  });
}

export type SimulatedOrderResult =
  | { ok: true; id: string }
  | {
      ok: false;
      code?: "HALT" | "LOCKED" | "MARGIN" | "WARNING";
      message: string;
      warnings?: string[];
    };

function createExecutionLogEntry(input: Omit<ExecutionLogItem, "id" | "at">): ExecutionLogItem {
  return {
    id: `LOG-${Date.now().toString(36).slice(-5).toUpperCase()}-${Math.floor(10 + Math.random() * 89)}`,
    at: new Date().toISOString(),
    ...input,
  };
}

export function appendExecutionLog(input: Omit<ExecutionLogItem, "id" | "at">): void {
  const s = readState();
  const entry = createExecutionLogEntry(input);
  writeState({
    ...s,
    executionLog: [entry, ...s.executionLog].slice(0, 80),
  });
}

export function placeSimulatedOrder(input: {
  accountId: string;
  symbol: string;
  side: "BUY" | "SELL";
  lots: number;
  orderKind: "MARKET" | "LIMIT" | "STOP";
  limitPrice?: number;
  stopLoss: number;
  takeProfit: number;
  trailingStopPips?: number;
  timeInForce?: "GTC" | "DAY" | "IOC";
  comment?: string;
  overrideWarnings?: boolean;
}): SimulatedOrderResult {
  const s = readState();
  const gov = readPlatformGovernance();
  if (gov.platformHalt || gov.maintenanceMode) {
    emitLifecycle({
      actor: "system",
      entity: { kind: "account", id: input.accountId },
      name: "trade.blocked",
      payload: {
        accountId: input.accountId,
        symbol: input.symbol,
        reason: gov.haltReason ?? "Trading halted by Platform Operations.",
      },
    });
    return {
      ok: false,
      code: "HALT",
      message: "Trading halted by Platform Operations.",
    };
  }

  const acc = s.accounts.find((a) => a.id === input.accountId);
  if (!acc || acc.status === "breached" || acc.status === "locked") {
    return {
      ok: false,
      code: "LOCKED",
      message: "Selected account cannot accept new orders.",
    };
  }

  const quote =
    s.quotes.find((q) => q.symbol === input.symbol) ??
    s.quotes[0] ??
    MARKET_WATCH_QUOTES[0];
  const price =
    (input.orderKind === "LIMIT" || input.orderKind === "STOP") && input.limitPrice
      ? input.limitPrice
      : input.side === "BUY"
        ? quote.ask
        : quote.bid;

  const orderMetrics = computePositionMetrics({
    symbol: quote.symbol,
    side: input.side,
    lots: input.lots,
    entryPrice: price,
    currentPrice: price,
    stopLoss: input.stopLoss,
    takeProfit: input.takeProfit,
    pipValuePerLot: quote.pipValuePerLot,
    contractSizeUsd: quote.contractSizeUsd,
    leverage: acc.leverage,
  });

  // Free margin check across existing positions on this account
  const usedMargin = s.positions
    .filter((p) => p.accountId === acc.id)
    .reduce((sum, p) => {
      const pq = s.quotes.find((item) => item.symbol === p.symbol) ?? quote;
      const pm = computePositionMetrics({
        symbol: p.symbol,
        side: p.side,
        lots: p.lots,
        entryPrice: p.openPrice,
        currentPrice: p.currentPrice,
        stopLoss: p.stopLoss,
        takeProfit: p.takeProfit,
        pipValuePerLot: pq.pipValuePerLot,
        contractSizeUsd: pq.contractSizeUsd,
        leverage: acc.leverage,
      });
      return sum + pm.marginRequiredUsd;
    }, 0);
  const freeMargin = Math.max(0, Number((acc.equity - usedMargin).toFixed(2)));
  if (orderMetrics.marginRequiredUsd > freeMargin) {
    const shortfall = Number((orderMetrics.marginRequiredUsd - freeMargin).toFixed(2));
    emitLifecycle({
      actor: "system",
      entity: { kind: "account", id: acc.id },
      name: "trade.blocked",
      payload: {
        accountId: acc.id,
        symbol: quote.symbol,
        reason: "Insufficient free margin",
        requiredMarginUsd: orderMetrics.marginRequiredUsd,
        freeMarginUsd: freeMargin,
        shortfallUsd: shortfall,
      },
    });
    return {
      ok: false,
      code: "MARGIN",
      message: `Insufficient free margin: requires $${orderMetrics.marginRequiredUsd.toLocaleString()} vs $${freeMargin.toLocaleString()} available (shortfall $${shortfall.toLocaleString()}).`,
    };
  }

  // Soft pre-trade risk guardrails (SL vs daily loss buffer + Funded ±5m Tier-1 news blackout)
  const dd = computeDrawdownHeadroom({
    startingBalance: acc.startingBalance,
    balance: acc.balance,
    equity: acc.equity,
    dailyStartEquity: acc.dailyStartEquity,
    maxDailyLossPct: acc.maxDailyLossPct,
    maxDrawdownPct: acc.maxDrawdownPct,
    profitTargetPct: acc.profitTargetPct,
    trailingDrawdown: acc.trailingDrawdown,
    highWaterMarkEquity: acc.highWaterMarkEquity,
  });
  const newsGuard = evaluateNewsBlackout(ECONOMIC_CALENDAR_EVENTS, 5);
  const warnings: string[] = [];
  if (input.stopLoss > 0 && orderMetrics.riskUsd > dd.dailyBufferUsd) {
    warnings.push(
      `Stop-loss risk ($${orderMetrics.riskUsd.toLocaleString()}) exceeds remaining daily loss buffer ($${dd.dailyBufferUsd.toLocaleString()}).`,
    );
  }
  const inFundedNewsBlackout =
    acc.phase === "funded" && newsGuard.restrictedActive && Boolean(newsGuard.activeEvent);
  if (inFundedNewsBlackout && newsGuard.activeEvent) {
    warnings.push(
      `Funded ±5m Tier-1 news blackout active: ${newsGuard.activeEvent.title} (${newsGuard.activeEvent.currency}) in ${newsGuard.activeEvent.minutesUntil}m.`,
    );
  }

  if (warnings.length > 0 && !input.overrideWarnings) {
    emitLifecycle({
      actor: "system",
      entity: { kind: "account", id: acc.id },
      name: "trade.blocked",
      payload: {
        accountId: acc.id,
        symbol: quote.symbol,
        warnings,
      },
    });
    return {
      ok: false,
      code: "WARNING",
      message: warnings[0],
      warnings,
    };
  }

  if (inFundedNewsBlackout && input.overrideWarnings && newsGuard.activeEvent) {
    emitLifecycle({
      actor: "system",
      entity: { kind: "compliance", id: acc.id },
      name: "compliance.violation",
      payload: {
        accountId: acc.id,
        ruleCode: "NEWS_WINDOW_VIOLATION",
        symbol: quote.symbol,
        event: newsGuard.activeEvent.title,
      },
    });
  }

  if ((input.orderKind === "LIMIT" || input.orderKind === "STOP") && input.limitPrice) {
    const id = `ORD-${Math.floor(1000 + Math.random() * 9000)}`;
    const orderType: PendingOrder["orderType"] =
      input.orderKind === "STOP"
        ? input.side === "BUY"
          ? "BUY STOP"
          : "SELL STOP"
        : input.side === "BUY"
          ? "BUY LIMIT"
          : "SELL LIMIT";
    const nextOrder: PendingOrder = {
      id,
      accountId: acc.id,
      symbol: quote.symbol,
      orderType,
      lots: input.lots,
      triggerPrice: input.limitPrice,
      stopLoss: input.stopLoss,
      takeProfit: input.takeProfit,
      timeInForce: input.timeInForce ?? "GTC",
      comment: input.comment?.trim() || undefined,
      createdAt: new Date().toISOString(),
      status: "working",
    };
    const logEntry = createExecutionLogEntry({
      accountId: acc.id,
      category: "order",
      symbol: quote.symbol,
      message: `${orderType} ${input.lots.toFixed(2)}L ${quote.symbol} working @ ${input.limitPrice} (${nextOrder.timeInForce})`,
      latencyMs: 9 + Math.floor(Math.random() * 10),
    });
    writeState({
      ...s,
      pendingOrders: [nextOrder, ...s.pendingOrders],
      executionLog: [logEntry, ...s.executionLog].slice(0, 80),
    });
    return { ok: true, id };
  }

  const id = `POS-${Math.floor(1000 + Math.random() * 9000)}`;
  const comm = Number((-7 * input.lots).toFixed(2));
  const trailingPips =
    input.trailingStopPips && input.trailingStopPips > 0
      ? Number(input.trailingStopPips.toFixed(1))
      : undefined;
  const nextPos: OpenPosition = {
    id,
    accountId: acc.id,
    symbol: quote.symbol,
    side: input.side,
    lots: input.lots,
    openPrice: price,
    currentPrice: price,
    stopLoss: input.stopLoss,
    takeProfit: input.takeProfit,
    trailingStopPips: trailingPips,
    peakPrice: price,
    comment: input.comment?.trim() || undefined,
    swapUsd: 0,
    commissionUsd: comm,
    unrealizedPnl: comm,
    openedAt: new Date().toISOString(),
  };

  emitLifecycle({
    actor: "trader",
    entity: { kind: "trade", id },
    name: "trade.opened",
    payload: { accountId: acc.id, symbol: quote.symbol, side: input.side, lots: input.lots },
  });

  const fillLog = createExecutionLogEntry({
    accountId: acc.id,
    category: "fill",
    symbol: quote.symbol,
    message: `MARKET ${input.side} ${input.lots.toFixed(2)}L ${quote.symbol} filled @ ${price}${
      trailingPips ? ` · Trail ${trailingPips}p` : ""
    }${input.comment?.trim() ? ` · "${input.comment.trim()}"` : ""}`,
    latencyMs: 10 + Math.floor(Math.random() * 13),
    slippagePips: Number((Math.random() * 0.2).toFixed(1)),
  });

  writeState({
    ...s,
    positions: [nextPos, ...s.positions],
    executionLog: [fillLog, ...s.executionLog].slice(0, 80),
  });
  return { ok: true, id };
}

function buildLiveBreachForensics(
  acc: TraderAccount,
  causingTrade: ClosedTrade | undefined,
  dd: ReturnType<typeof computeDrawdownHeadroom>,
  nowIso: string,
): BreachForensicsReport {
  const isDailyBreach = dd.dailyBufferUsd <= 0;
  const ruleCode = isDailyBreach ? "DAILY_LOSS_LIMIT" : "MAX_TOTAL_DRAWDOWN";
  const floorUsd = isDailyBreach ? dd.dailyFloorEquity : dd.maxFloorEquity;
  const deltaUsd = Number((acc.equity - floorUsd).toFixed(2));
  const utcPretty = nowIso.replace("T", " ").slice(0, 19) + " UTC";

  return {
    ruleCode,
    ruleName: isDailyBreach
      ? `Max Daily Drawdown (${acc.maxDailyLossPct}% Equity-Based)`
      : `Max Overall Drawdown (${acc.maxDrawdownPct}% ${acc.trailingDrawdown ? "Trailing" : "Static"})`,
    ruleVersion: "v2.4 (Live Risk Engine)",
    occurredAtUtc: nowIso,
    thresholdLabel: `Floor $${floorUsd.toLocaleString()} (-${isDailyBreach ? acc.maxDailyLossPct : acc.maxDrawdownPct}%)`,
    actualValueLabel: `Equity $${acc.equity.toLocaleString()} (${isDailyBreach ? dd.dailyUsedPct : dd.maxUsedPct}% used)`,
    breachDeltaUsd: deltaUsd,
    dailyStartEquityUsd: acc.dailyStartEquity,
    equityAtBreachUsd: acc.equity,
    balanceBeforeBreachUsd: acc.balance,
    causingTrade: causingTrade
      ? {
          ticketId: causingTrade.id,
          symbol: causingTrade.symbol,
          side: causingTrade.side,
          lots: causingTrade.lots,
          entryPrice: causingTrade.entryPrice,
          exitPrice: causingTrade.exitPrice,
          stopLoss: causingTrade.stopLoss,
          realizedPnlUsd: causingTrade.netPnl,
          openedAtUtc: causingTrade.openedAt,
          closedAtUtc: causingTrade.closedAt,
          durationSec: Math.max(15, (causingTrade.durationMins ?? 1) * 60),
          executionNote: `Auto-flattened at ${causingTrade.exitPrice} when account equity breached the $${floorUsd.toLocaleString()} floor.`,
        }
      : {
          ticketId: `LIQ-${acc.id}`,
          symbol: "MULTI",
          side: "BUY",
          lots: 0,
          entryPrice: 0,
          exitPrice: 0,
          stopLoss: 0,
          realizedPnlUsd: deltaUsd,
          openedAtUtc: nowIso,
          closedAtUtc: nowIso,
          durationSec: 1,
          executionNote: `Account equity crossed hard drawdown floor ($${floorUsd.toLocaleString()}).`,
        },
    timeline: [
      {
        timeUtc: `${nowIso.slice(0, 10)} 00:00:00 UTC`,
        event: `Daily equity snapshot locked at $${acc.dailyStartEquity.toLocaleString()} -> Daily loss floor $${dd.dailyFloorEquity.toLocaleString()}.`,
        severity: "info",
      },
      {
        timeUtc: utcPretty,
        event: `Equity reached $${acc.equity.toLocaleString()} (${deltaUsd < 0 ? `$${Math.abs(deltaUsd).toLocaleString()} below` : "at"} ${isDailyBreach ? "daily" : "max"} floor).`,
        severity: "warning",
      },
      {
        timeUtc: utcPretty,
        event: `HARD BREACH: Risk Engine auto-flattened open positions and locked login #${acc.loginId}.`,
        severity: "breach",
      },
    ],
  };
}

function buildClosedTradeFromPosition(
  pos: OpenPosition,
  quote: MarketQuoteItem,
  closedLots: number,
  ratio: number,
  setupTag: string,
  nowIso: string,
  overrideExitPrice?: number,
): ClosedTrade {
  const exitPrice = overrideExitPrice ?? pos.currentPrice;
  const pipStep = getSymbolPipStep(pos.symbol);
  const pips = Number(
    (((exitPrice - pos.openPrice) / pipStep) * (pos.side === "BUY" ? 1 : -1)).toFixed(1),
  );
  const metrics = computePositionMetrics({
    symbol: pos.symbol,
    side: pos.side,
    lots: closedLots,
    entryPrice: pos.openPrice,
    currentPrice: exitPrice,
    stopLoss: pos.stopLoss,
    takeProfit: pos.takeProfit,
    pipValuePerLot: quote.pipValuePerLot,
    contractSizeUsd: quote.contractSizeUsd,
    commissionUsd: Number((pos.commissionUsd * ratio).toFixed(2)),
    swapUsd: Number((pos.swapUsd * ratio).toFixed(2)),
  });
  const realizedNet =
    overrideExitPrice !== undefined
      ? metrics.unrealizedPnlUsd
      : Number((pos.unrealizedPnl * ratio).toFixed(2));
  const rMultiple =
    metrics.riskUsd > 0
      ? Number((realizedNet / metrics.riskUsd).toFixed(2))
      : realizedNet >= 0
        ? 1.2
        : -0.6;
  return {
    id: `TRD-${Math.floor(1000 + Math.random() * 9000)}`,
    accountId: pos.accountId,
    symbol: pos.symbol,
    side: pos.side,
    lots: closedLots,
    entryPrice: pos.openPrice,
    exitPrice,
    stopLoss: pos.stopLoss,
    takeProfit: pos.takeProfit,
    pips,
    commissionUsd: Number((pos.commissionUsd * ratio).toFixed(2)),
    swapUsd: Number((pos.swapUsd * ratio).toFixed(2)),
    netPnl: realizedNet,
    rMultiple,
    durationMins: Math.max(
      4,
      Math.round((Date.now() - Date.parse(pos.openedAt)) / 60000) % 240 || 35,
    ),
    session: "New York",
    setupTag,
    openedAt: pos.openedAt,
    closedAt: nowIso,
  };
}

function evaluateLifecycleAfterUpdate(input: {
  accounts: TraderAccount[];
  positions: OpenPosition[];
  closedTrades: ClosedTrade[];
  quotes: MarketQuoteItem[];
  notifications: NotificationItem[];
  existingAlert: LifecycleAlertItem | null;
  touchedAccountIds: Set<string>;
  nowIso: string;
}): {
  accounts: TraderAccount[];
  positions: OpenPosition[];
  closedTrades: ClosedTrade[];
  notifications: NotificationItem[];
  lastLifecycleAlert: LifecycleAlertItem | null;
} {
  let accounts = [...input.accounts];
  let positions = [...input.positions];
  let closedTrades = [...input.closedTrades];
  let notifications = [...input.notifications];
  let lastLifecycleAlert = input.existingAlert;

  accounts = accounts.map((acc) => {
    if (acc.status === "breached" || acc.status === "locked") return acc;

    const accPositions = positions.filter((p) => p.accountId === acc.id);
    const floating = accPositions.reduce((sum, p) => sum + p.unrealizedPnl, 0);
    const nextEq = Number((acc.balance + floating).toFixed(2));
    const series = [...acc.equitySeries];
    if (series.length > 0) {
      series[series.length - 1] = {
        ...series[series.length - 1],
        balance: acc.balance,
        equity: nextEq,
      };
    }

    // Update trading days if closed trade count on distinct UTC dates grew
    let tradingDaysCompleted = acc.tradingDaysCompleted;
    if (input.touchedAccountIds.has(acc.id)) {
      const distinctDays = new Set(
        closedTrades
          .filter((t) => t.accountId === acc.id)
          .map((t) => t.closedAt.slice(0, 10)),
      ).size;
      if (distinctDays > tradingDaysCompleted) {
        tradingDaysCompleted = distinctDays;
      } else if (tradingDaysCompleted < acc.minTradingDays) {
        tradingDaysCompleted = acc.tradingDaysCompleted + 1;
      }
    }

    const updatedAcc: TraderAccount = {
      ...acc,
      equity: nextEq,
      highWaterMarkEquity: Math.max(acc.highWaterMarkEquity, nextEq),
      tradingDaysCompleted,
      equitySeries: series,
    };

    const dd = computeDrawdownHeadroom({
      startingBalance: updatedAcc.startingBalance,
      balance: updatedAcc.balance,
      equity: updatedAcc.equity,
      dailyStartEquity: updatedAcc.dailyStartEquity,
      maxDailyLossPct: updatedAcc.maxDailyLossPct,
      maxDrawdownPct: updatedAcc.maxDrawdownPct,
      profitTargetPct: updatedAcc.profitTargetPct,
      trailingDrawdown: updatedAcc.trailingDrawdown,
      highWaterMarkEquity: updatedAcc.highWaterMarkEquity,
    });

    // Live Drawdown Breach Detection
    if (dd.dailyBufferUsd <= 0 || dd.maxBufferUsd <= 0) {
      let realizedDelta = 0;
      const liquidatedTrades: ClosedTrade[] = [];
      for (const pos of accPositions) {
        const q =
          input.quotes.find((item) => item.symbol === pos.symbol) ??
          MARKET_WATCH_QUOTES[0];
        const liq = buildClosedTradeFromPosition(
          pos,
          q,
          pos.lots,
          1,
          "Drawdown Breach Liquidation",
          input.nowIso,
        );
        liquidatedTrades.push(liq);
        realizedDelta += liq.netPnl;
      }
      positions = positions.filter((p) => p.accountId !== acc.id);
      if (liquidatedTrades.length > 0) {
        closedTrades = [...liquidatedTrades, ...closedTrades];
      }
      const finalBal = Number((updatedAcc.balance + realizedDelta).toFixed(2));
      const breachedAccBase: TraderAccount = {
        ...updatedAcc,
        balance: finalBal,
        equity: finalBal,
      };
      const causingTrade =
        liquidatedTrades[0] ??
        closedTrades.find((t) => t.accountId === acc.id);
      const forensics = buildLiveBreachForensics(
        breachedAccBase,
        causingTrade,
        dd,
        input.nowIso,
      );
      const reason =
        dd.dailyBufferUsd <= 0
          ? `Daily drawdown limit (${updatedAcc.maxDailyLossPct}%) breached at equity $${finalBal.toLocaleString()}.`
          : `Max total drawdown (${updatedAcc.maxDrawdownPct}%) breached at equity $${finalBal.toLocaleString()}.`;

      emitLifecycle({
        actor: "system",
        entity: { kind: "account", id: acc.id },
        name: "account.failed",
        payload: { accountId: acc.id, ruleCode: forensics.ruleCode, reason },
      });
      emitLifecycle({
        actor: "system",
        entity: { kind: "compliance", id: acc.id },
        name: "compliance.violation",
        payload: { accountId: acc.id, ruleCode: forensics.ruleCode, reason },
      });

      lastLifecycleAlert = {
        id: `ALT-BRC-${Date.now().toString(36)}`,
        type: "breach",
        accountId: acc.id,
        reason,
        at: input.nowIso,
      };
      notifications = [
        {
          id: `NTF-BRC-${Date.now().toString(36)}`,
          category: "risk",
          title: `HARD BREACH: ${acc.id} Liquidated`,
          body: reason,
          at: "Just now",
          read: false,
          href: "/account-breach",
        },
        ...notifications,
      ];

      return {
        ...breachedAccBase,
        phase: "breached",
        status: "breached",
        nextPayoutEligibleDate: "Closed (Breached)",
        breachReason: reason,
        breachForensics: forensics,
      };
    }

    // Live Phase Passed Detection when a trade closed on an evaluation account
    if (
      input.touchedAccountIds.has(acc.id) &&
      (updatedAcc.phase === "phase_1" || updatedAcc.phase === "phase_2")
    ) {
      const check = evaluatePhasePromotion({
        phase: updatedAcc.phase,
        status: updatedAcc.status,
        startingBalance: updatedAcc.startingBalance,
        balance: updatedAcc.balance,
        equity: updatedAcc.equity,
        profitTargetPct: updatedAcc.profitTargetPct,
        tradingDaysCompleted: updatedAcc.tradingDaysCompleted,
        minTradingDays: updatedAcc.minTradingDays,
        openPositionsCount: accPositions.length,
      });
      if (check.eligible) {
        const nextStage = updatedAcc.phase === "phase_1" ? "Phase 2 Verification" : "Funded Live";
        const reason = `${updatedAcc.id} achieved +${updatedAcc.profitTargetPct}% profit target and ${updatedAcc.minTradingDays} min trading days. Ready to promote to ${nextStage}!`;
        lastLifecycleAlert = {
          id: `ALT-PASS-${Date.now().toString(36)}`,
          type: "phase-passed",
          accountId: updatedAcc.id,
          nextStage,
          reason,
          at: input.nowIso,
        };
        notifications = [
          {
            id: `NTF-PASS-${Date.now().toString(36)}`,
            category: "account",
            title: `Target Reached on ${updatedAcc.id}!`,
            body: reason,
            at: "Just now",
            read: false,
            href: "/objectives",
          },
          ...notifications,
        ];
      }
    }

    return updatedAcc;
  });

  return { accounts, positions, closedTrades, notifications, lastLifecycleAlert };
}

export function dismissLifecycleAlert(): void {
  const s = readState();
  if (!s.lastLifecycleAlert) return;
  writeState({ ...s, lastLifecycleAlert: null });
}

export function updatePositionStops(
  positionId: string,
  stopLoss: number,
  takeProfit: number,
): void {
  const s = readState();
  const target = s.positions.find((p) => p.id === positionId);
  if (!target) return;
  const nextSl = Number(stopLoss) || 0;
  const nextTp = Number(takeProfit) || 0;
  const logEntry = createExecutionLogEntry({
    accountId: target.accountId,
    category: "modify",
    symbol: target.symbol,
    message: `Modified ${target.id} (${target.symbol}) SL ${nextSl || "None"} / TP ${nextTp || "None"}`,
    latencyMs: 8 + Math.floor(Math.random() * 8),
  });
  writeState({
    ...s,
    positions: s.positions.map((p) =>
      p.id === positionId ? { ...p, stopLoss: nextSl, takeProfit: nextTp } : p,
    ),
    executionLog: [logEntry, ...s.executionLog].slice(0, 80),
  });
}

export function setPositionTrailingStop(
  positionId: string,
  trailingStopPips: number,
): OpenPosition | null {
  const s = readState();
  const target = s.positions.find((p) => p.id === positionId);
  if (!target) return null;
  const cleanPips = trailingStopPips > 0 ? Number(trailingStopPips.toFixed(1)) : undefined;
  const updated: OpenPosition = {
    ...target,
    trailingStopPips: cleanPips,
    peakPrice: target.currentPrice,
  };
  const logEntry = createExecutionLogEntry({
    accountId: target.accountId,
    category: "modify",
    symbol: target.symbol,
    message: cleanPips
      ? `Enabled ${cleanPips}p Trailing Stop on ${target.id} (${target.symbol})`
      : `Disabled Trailing Stop on ${target.id} (${target.symbol})`,
    latencyMs: 9,
  });
  writeState({
    ...s,
    positions: s.positions.map((p) => (p.id === positionId ? updated : p)),
    executionLog: [logEntry, ...s.executionLog].slice(0, 80),
  });
  return updated;
}

export function updatePendingOrder(
  orderId: string,
  patch: { triggerPrice?: number; stopLoss?: number; takeProfit?: number; lots?: number },
): PendingOrder | null {
  const s = readState();
  const target = s.pendingOrders.find((o) => o.id === orderId);
  if (!target) return null;
  const updated: PendingOrder = {
    ...target,
    triggerPrice:
      typeof patch.triggerPrice === "number" && patch.triggerPrice > 0
        ? patch.triggerPrice
        : target.triggerPrice,
    stopLoss:
      typeof patch.stopLoss === "number" && patch.stopLoss >= 0 ? patch.stopLoss : target.stopLoss,
    takeProfit:
      typeof patch.takeProfit === "number" && patch.takeProfit >= 0
        ? patch.takeProfit
        : target.takeProfit,
    lots: typeof patch.lots === "number" && patch.lots >= 0.01 ? patch.lots : target.lots,
  };
  const logEntry = createExecutionLogEntry({
    accountId: target.accountId,
    category: "modify",
    symbol: target.symbol,
    message: `Modified pending ${target.id} (${target.orderType} ${target.symbol}) trigger @ ${updated.triggerPrice}`,
    latencyMs: 9,
  });
  writeState({
    ...s,
    pendingOrders: s.pendingOrders.map((o) => (o.id === orderId ? updated : o)),
    executionLog: [logEntry, ...s.executionLog].slice(0, 80),
  });
  return updated;
}

export function cancelAllPendingOrders(accountId: string): number {
  const s = readState();
  const count = s.pendingOrders.filter((o) => o.accountId === accountId).length;
  if (count === 0) return 0;
  const logEntry = createExecutionLogEntry({
    accountId,
    category: "order",
    message: `Cancelled all ${count} working pending ${count === 1 ? "order" : "orders"} on ${accountId}`,
    latencyMs: 11,
  });
  writeState({
    ...s,
    pendingOrders: s.pendingOrders.filter((o) => o.accountId !== accountId),
    executionLog: [logEntry, ...s.executionLog].slice(0, 80),
  });
  return count;
}

export function reversePosition(positionId: string): SimulatedOrderResult {
  const s = readState();
  const pos = s.positions.find((p) => p.id === positionId);
  if (!pos) return { ok: false, message: "Position not found." };
  const quote = s.quotes.find((q) => q.symbol === pos.symbol) ?? MARKET_WATCH_QUOTES[0];
  const nextSide: "BUY" | "SELL" = pos.side === "BUY" ? "SELL" : "BUY";
  const dec = getSymbolDecimals(pos.symbol);
  const pip = getSymbolPipStep(pos.symbol);
  const nextEntry = nextSide === "BUY" ? quote.ask : quote.bid;
  const slDist =
    pos.stopLoss > 0 ? Math.max(pip * 8, Math.abs(pos.openPrice - pos.stopLoss)) : pip * 25;
  const tpDist =
    pos.takeProfit > 0 ? Math.max(pip * 12, Math.abs(pos.takeProfit - pos.openPrice)) : slDist * 2;
  const nextSl = Number(
    (nextSide === "BUY" ? nextEntry - slDist : nextEntry + slDist).toFixed(dec),
  );
  const nextTp = Number(
    (nextSide === "BUY" ? nextEntry + tpDist : nextEntry - tpDist).toFixed(dec),
  );

  partialClosePosition(pos.id, 1);
  return placeSimulatedOrder({
    accountId: pos.accountId,
    symbol: pos.symbol,
    side: nextSide,
    lots: pos.lots,
    orderKind: "MARKET",
    stopLoss: nextSl,
    takeProfit: nextTp,
    comment: `Reversed from ${pos.id}`,
    overrideWarnings: true,
  });
}

export function doubleUpPosition(positionId: string): SimulatedOrderResult {
  const s = readState();
  const pos = s.positions.find((p) => p.id === positionId);
  if (!pos) return { ok: false, message: "Position not found." };
  return placeSimulatedOrder({
    accountId: pos.accountId,
    symbol: pos.symbol,
    side: pos.side,
    lots: pos.lots,
    orderKind: "MARKET",
    stopLoss: pos.stopLoss,
    takeProfit: pos.takeProfit,
    comment: `Scale-in on ${pos.id}`,
  });
}

export function closeProfitablePositions(accountId: string): number {
  const s = readState();
  const ids = s.positions
    .filter((p) => p.accountId === accountId && p.unrealizedPnl > 0)
    .map((p) => p.id);
  ids.forEach((id) => partialClosePosition(id, 1));
  return ids.length;
}

export function closeLosingPositions(accountId: string): number {
  const s = readState();
  const ids = s.positions
    .filter((p) => p.accountId === accountId && p.unrealizedPnl < 0)
    .map((p) => p.id);
  ids.forEach((id) => partialClosePosition(id, 1));
  return ids.length;
}

export function addPriceAlert(input: {
  symbol: string;
  condition: "above" | "below";
  targetPrice: number;
  note?: string;
}): PriceAlertItem {
  const s = readState();
  const created: PriceAlertItem = {
    id: `ALR-${Math.floor(100 + Math.random() * 900)}`,
    symbol: input.symbol,
    condition: input.condition,
    targetPrice: input.targetPrice,
    note: input.note?.trim() || undefined,
    active: true,
    createdAt: new Date().toISOString(),
  };
  const logEntry = createExecutionLogEntry({
    accountId: s.activeAccountId,
    category: "alert",
    symbol: input.symbol,
    message: `Alert armed: ${input.symbol} ${input.condition.toUpperCase()} ${input.targetPrice}`,
  });
  writeState({
    ...s,
    priceAlerts: [created, ...s.priceAlerts],
    executionLog: [logEntry, ...s.executionLog].slice(0, 80),
  });
  return created;
}

export function removePriceAlert(alertId: string): void {
  const s = readState();
  writeState({
    ...s,
    priceAlerts: s.priceAlerts.filter((a) => a.id !== alertId),
  });
}

export function togglePriceAlert(alertId: string): void {
  const s = readState();
  writeState({
    ...s,
    priceAlerts: s.priceAlerts.map((a) =>
      a.id === alertId ? { ...a, active: !a.active, triggeredAt: !a.active ? undefined : a.triggeredAt } : a,
    ),
  });
}

export function updatePositionLevels(
  positionId: string,
  sl: number,
  tp: number,
): void {
  updatePositionStops(positionId, sl, tp);
}

export function movePositionToBreakeven(positionId: string): OpenPosition | null {
  const s = readState();
  const target = s.positions.find((p) => p.id === positionId);
  if (!target) return null;
  const updated: OpenPosition = { ...target, stopLoss: target.openPrice };
  writeState({
    ...s,
    positions: s.positions.map((p) => (p.id === positionId ? updated : p)),
  });
  return updated;
}

export function partialClosePosition(
  positionId: string,
  fraction = 1,
): ClosedTrade | null {
  const s = readState();
  const pos = s.positions.find((p) => p.id === positionId);
  if (!pos) return null;

  const clampedFraction = Math.max(0.1, Math.min(1, fraction));
  const closeFraction = clampedFraction >= 0.99 || pos.lots <= 0.02 ? 1 : clampedFraction;
  const closedLots =
    closeFraction === 1 ? pos.lots : Number(Math.max(0.01, pos.lots * closeFraction).toFixed(2));
  const remainingLots =
    closeFraction === 1 ? 0 : Number(Math.max(0, pos.lots - closedLots).toFixed(2));
  const ratio = closedLots / Math.max(0.01, pos.lots);

  const quote = s.quotes.find((q) => q.symbol === pos.symbol) ?? MARKET_WATCH_QUOTES[0];
  const nowIso = new Date().toISOString();
  const closedTrade = buildClosedTradeFromPosition(
    pos,
    quote,
    closedLots,
    ratio,
    closeFraction < 1
      ? `Partial Take Profit (${Math.round(closeFraction * 100)}%)`
      : "Web Terminal Execution",
    nowIso,
  );

  emitLifecycle({
    actor: "trader",
    entity: { kind: "trade", id: closedTrade.id },
    name: "trade.closed",
    payload: {
      accountId: pos.accountId,
      symbol: pos.symbol,
      side: pos.side,
      lots: closedLots,
      netPnl: closedTrade.netPnl,
    },
  });

  const remainingPositions =
    remainingLots <= 0
      ? s.positions.filter((p) => p.id !== positionId)
      : s.positions.map((p) =>
          p.id === positionId
            ? {
                ...p,
                lots: remainingLots,
                commissionUsd: Number((p.commissionUsd * (1 - ratio)).toFixed(2)),
                swapUsd: Number((p.swapUsd * (1 - ratio)).toFixed(2)),
                unrealizedPnl: Number((p.unrealizedPnl * (1 - ratio)).toFixed(2)),
              }
            : p,
        );

  const accountsWithBalance = s.accounts.map((a) =>
    a.id === pos.accountId
      ? { ...a, balance: Number((a.balance + closedTrade.netPnl).toFixed(2)) }
      : a,
  );

  const lifecycleResult = evaluateLifecycleAfterUpdate({
    accounts: accountsWithBalance,
    positions: remainingPositions,
    closedTrades: [closedTrade, ...s.closedTrades],
    quotes: s.quotes,
    notifications: s.notifications,
    existingAlert: s.lastLifecycleAlert,
    touchedAccountIds: new Set([pos.accountId]),
    nowIso,
  });

  writeState({
    ...s,
    accounts: lifecycleResult.accounts,
    positions: lifecycleResult.positions,
    closedTrades: lifecycleResult.closedTrades,
    notifications: lifecycleResult.notifications,
    lastLifecycleAlert: lifecycleResult.lastLifecycleAlert,
  });
  return closedTrade;
}

export function partialClosePositionPercent(
  positionId: string,
  percent: number,
): ClosedTrade | null {
  const clamped = Math.max(10, Math.min(100, Math.round(percent)));
  return partialClosePosition(positionId, clamped / 100);
}

export function closeOpenPosition(positionId: string): void {
  partialClosePosition(positionId, 1);
}

export function closeAllAccountPositions(accountId: string): number {
  const s = readState();
  const ids = s.positions.filter((p) => p.accountId === accountId).map((p) => p.id);
  ids.forEach((id) => partialClosePosition(id, 1));
  return ids.length;
}

export function flattenAllPositions(accountId?: string): number {
  const s = readState();
  const targetAccountId = accountId ?? s.activeAccountId;
  return closeAllAccountPositions(targetAccountId);
}

export function fillPendingOrderNow(orderId: string): OpenPosition | null {
  const s = readState();
  const ord = s.pendingOrders.find((o) => o.id === orderId);
  if (!ord) return null;
  const side: "BUY" | "SELL" = ord.orderType.startsWith("BUY") ? "BUY" : "SELL";
  const comm = Number((-7 * ord.lots).toFixed(2));
  const pos: OpenPosition = {
    id: `POS-${Math.floor(1000 + Math.random() * 9000)}`,
    accountId: ord.accountId,
    symbol: ord.symbol,
    side,
    lots: ord.lots,
    openPrice: ord.triggerPrice,
    currentPrice: ord.triggerPrice,
    stopLoss: ord.stopLoss,
    takeProfit: ord.takeProfit,
    swapUsd: 0,
    commissionUsd: comm,
    unrealizedPnl: comm,
    openedAt: new Date().toISOString(),
  };
  emitLifecycle({
    actor: "trader",
    entity: { kind: "trade", id: pos.id },
    name: "trade.opened",
    payload: { accountId: ord.accountId, symbol: ord.symbol, side, lots: ord.lots },
  });
  writeState({
    ...s,
    pendingOrders: s.pendingOrders.filter((o) => o.id !== orderId),
    positions: [pos, ...s.positions],
  });
  return pos;
}

export function simulateMarketTick(
  bias: "favorable" | "adverse" | "random" = "random",
): {
  filledOrders: string[];
  autoClosedTrades: ClosedTrade[];
  triggeredAlerts: PriceAlertItem[];
} {
  const s = readState();
  const nowIso = new Date().toISOString();

  // Compute active account's net open position direction per symbol (and overall)
  const activePositions = s.positions.filter((p) => p.accountId === s.activeAccountId);
  const overallNetExposure = activePositions.reduce(
    (sum, p) => sum + (p.side === "BUY" ? p.lots : -p.lots),
    0,
  );

  const nextQuotes = s.quotes.map((q) => {
    const pipStep = getSymbolPipStep(q.symbol);
    const decimals = getSymbolDecimals(q.symbol);
    const symbolPositions = activePositions.filter((p) => p.symbol === q.symbol);
    const symbolNet = symbolPositions.reduce(
      (sum, p) => sum + (p.side === "BUY" ? p.lots : -p.lots),
      0,
    );
    const netDir =
      symbolNet !== 0
        ? Math.sign(symbolNet)
        : overallNetExposure !== 0
          ? Math.sign(overallNetExposure)
          : 1;

    const sign =
      bias === "favorable"
        ? netDir
        : bias === "adverse"
          ? -netDir
          : Math.random() > 0.45
            ? 1
            : -1;
    const pipMove = sign * (Math.floor(Math.random() * 7) + 3);
    const delta = pipMove * pipStep;
    const spreadAbs = q.spreadPips * pipStep;
    const nextBid = Number(Math.max(pipStep * 10, q.bid + delta).toFixed(decimals));
    const nextAsk = Number((nextBid + spreadAbs).toFixed(decimals));
    return {
      ...q,
      bid: nextBid,
      ask: nextAsk,
      changePct: Number((q.changePct + sign * 0.08).toFixed(2)),
    };
  });

  let nextNotifications = [...s.notifications];
  let nextPendingOrders: PendingOrder[] = [];
  let workingPositions: OpenPosition[] = [...s.positions];
  const filledOrders: string[] = [];

  // 1. Auto-trigger working LIMIT / STOP orders when bid/ask crosses triggerPrice
  for (const ord of s.pendingOrders) {
    const q = nextQuotes.find((item) => item.symbol === ord.symbol);
    const acc = s.accounts.find((a) => a.id === ord.accountId);
    if (!q || !acc || acc.status === "breached" || acc.status === "locked") {
      nextPendingOrders.push(ord);
      continue;
    }
    const triggered =
      (ord.orderType === "BUY LIMIT" && q.ask <= ord.triggerPrice) ||
      (ord.orderType === "SELL LIMIT" && q.bid >= ord.triggerPrice) ||
      (ord.orderType === "BUY STOP" && q.ask >= ord.triggerPrice) ||
      (ord.orderType === "SELL STOP" && q.bid <= ord.triggerPrice);

    if (!triggered) {
      nextPendingOrders.push(ord);
      continue;
    }

    const side: "BUY" | "SELL" = ord.orderType.startsWith("BUY") ? "BUY" : "SELL";
    const fillPrice = side === "BUY" ? q.ask : q.bid;
    const comm = Number((-7 * ord.lots).toFixed(2));
    const posId = `POS-${Math.floor(1000 + Math.random() * 9000)}`;
    workingPositions = [
      {
        id: posId,
        accountId: ord.accountId,
        symbol: ord.symbol,
        side,
        lots: ord.lots,
        openPrice: fillPrice,
        currentPrice: fillPrice,
        stopLoss: ord.stopLoss,
        takeProfit: ord.takeProfit,
        swapUsd: 0,
        commissionUsd: comm,
        unrealizedPnl: comm,
        openedAt: nowIso,
      },
      ...workingPositions,
    ];
    filledOrders.push(ord.id);
    emitLifecycle({
      actor: "system",
      entity: { kind: "trade", id: posId },
      name: "trade.opened",
      payload: {
        accountId: ord.accountId,
        symbol: ord.symbol,
        side,
        lots: ord.lots,
        fromOrderId: ord.id,
      },
    });
    nextNotifications = [
      {
        id: `NTF-FILL-${Date.now().toString(36)}-${ord.id}`,
        category: "account",
        title: `Working Order Filled: ${ord.orderType} ${ord.symbol}`,
        body: `Order ${ord.id} triggered at ${fillPrice} (${ord.lots}L on ${ord.accountId}).`,
        at: "Just now",
        read: false,
        href: "/web-terminal",
      },
      ...nextNotifications,
    ];
  }

  // 2. Re-mark open positions, ratchet trailing stops & auto-execute SL / TP hits
  const survivingPositions: OpenPosition[] = [];
  const autoClosedTrades: ClosedTrade[] = [];
  const balanceAdjustments = new Map<string, number>();
  const touchedAccountIds = new Set<string>();
  const tickLogs: ExecutionLogItem[] = [];

  for (const p of workingPositions) {
    const q = nextQuotes.find((item) => item.symbol === p.symbol);
    if (!q) {
      survivingPositions.push(p);
      continue;
    }
    const acc = s.accounts.find((a) => a.id === p.accountId);
    const mark = p.side === "BUY" ? q.bid : q.ask;
    const pipStep = getSymbolPipStep(p.symbol);
    const dec = getSymbolDecimals(p.symbol);

    // Live Trailing Stop ratcheting
    let effectiveSl = p.stopLoss;
    let peakPrice = p.peakPrice ?? p.openPrice;
    if (p.trailingStopPips && p.trailingStopPips > 0) {
      const trailDist = p.trailingStopPips * pipStep;
      if (p.side === "BUY") {
        peakPrice = Math.max(peakPrice, mark);
        const candidateSl = Number((peakPrice - trailDist).toFixed(dec));
        if (candidateSl > effectiveSl) {
          effectiveSl = candidateSl;
        }
      } else {
        peakPrice = Math.min(peakPrice, mark);
        const candidateSl = Number((peakPrice + trailDist).toFixed(dec));
        if (effectiveSl === 0 || candidateSl < effectiveSl) {
          effectiveSl = candidateSl;
        }
      }
    }

    const hitSl =
      effectiveSl > 0 &&
      ((p.side === "BUY" && mark <= effectiveSl) ||
        (p.side === "SELL" && mark >= effectiveSl));
    const hitTp =
      p.takeProfit > 0 &&
      ((p.side === "BUY" && mark >= p.takeProfit) ||
        (p.side === "SELL" && mark <= p.takeProfit));

    if (hitSl || hitTp) {
      const execPrice = hitSl ? effectiveSl : p.takeProfit;
      const tag = hitSl
        ? p.trailingStopPips && effectiveSl !== p.stopLoss
          ? "Trailing Stop Triggered"
          : "Stop Loss Triggered"
        : "Take Profit Hit";
      const closed = buildClosedTradeFromPosition(
        { ...p, stopLoss: effectiveSl },
        q,
        p.lots,
        1,
        tag,
        nowIso,
        execPrice,
      );
      autoClosedTrades.push(closed);
      touchedAccountIds.add(p.accountId);
      balanceAdjustments.set(
        p.accountId,
        (balanceAdjustments.get(p.accountId) ?? 0) + closed.netPnl,
      );
      tickLogs.push(
        createExecutionLogEntry({
          accountId: p.accountId,
          category: "fill",
          symbol: p.symbol,
          message: `${tag}: ${p.side} ${p.lots}L ${p.symbol} closed @ ${execPrice} (${closed.netPnl >= 0 ? "+" : ""}$${closed.netPnl.toFixed(2)})`,
          latencyMs: 11,
          slippagePips: 0.0,
        }),
      );
      emitLifecycle({
        actor: "system",
        entity: { kind: "trade", id: closed.id },
        name: "trade.closed",
        payload: {
          accountId: p.accountId,
          symbol: p.symbol,
          side: p.side,
          lots: p.lots,
          netPnl: closed.netPnl,
          reason: tag,
        },
      });
      nextNotifications = [
        {
          id: `NTF-SLTP-${Date.now().toString(36)}-${closed.id}`,
          category: hitSl ? "risk" : "account",
          title: `${tag}: ${p.symbol} (${closed.netPnl >= 0 ? "+" : ""}$${closed.netPnl.toFixed(2)})`,
          body: `${p.side} ${p.lots}L closed at ${execPrice} on ${p.accountId}.`,
          at: "Just now",
          read: false,
          href: `/trade-detail?id=${closed.id}`,
        },
        ...nextNotifications,
      ];
      continue;
    }

    const metrics = computePositionMetrics({
      symbol: p.symbol,
      side: p.side,
      lots: p.lots,
      entryPrice: p.openPrice,
      currentPrice: mark,
      stopLoss: effectiveSl,
      takeProfit: p.takeProfit,
      pipValuePerLot: q.pipValuePerLot,
      contractSizeUsd: q.contractSizeUsd,
      leverage: acc?.leverage ?? 100,
      commissionUsd: p.commissionUsd,
      swapUsd: p.swapUsd,
    });
    survivingPositions.push({
      ...p,
      stopLoss: effectiveSl,
      peakPrice,
      currentPrice: mark,
      unrealizedPnl: metrics.unrealizedPnlUsd,
    });
  }

  // 2b. Evaluate live price alerts
  const triggeredAlerts: PriceAlertItem[] = [];
  const nextPriceAlerts = s.priceAlerts.map((alr) => {
    if (!alr.active) return alr;
    const q = nextQuotes.find((item) => item.symbol === alr.symbol);
    if (!q) return alr;
    const crossed =
      (alr.condition === "above" && q.ask >= alr.targetPrice) ||
      (alr.condition === "below" && q.bid <= alr.targetPrice);
    if (!crossed) return alr;
    const fired: PriceAlertItem = { ...alr, active: false, triggeredAt: nowIso };
    triggeredAlerts.push(fired);
    tickLogs.push(
      createExecutionLogEntry({
        accountId: s.activeAccountId,
        category: "alert",
        symbol: alr.symbol,
        message: `Price Alert triggered: ${alr.symbol} crossed ${alr.condition} ${alr.targetPrice}${alr.note ? ` (${alr.note})` : ""}`,
      }),
    );
    nextNotifications = [
      {
        id: `NTF-ALR-${Date.now().toString(36)}-${alr.id}`,
        category: "news",
        title: `Price Alert: ${alr.symbol} ${alr.condition.toUpperCase()} ${alr.targetPrice}`,
        body: alr.note ?? `${alr.symbol} reached your target level at ${alr.condition === "above" ? q.ask : q.bid}.`,
        at: "Just now",
        read: false,
        href: `/web-terminal?symbol=${alr.symbol}`,
      },
      ...nextNotifications,
    ];
    return fired;
  });

  const accountsWithRealized = s.accounts.map((a) => {
    const delta = balanceAdjustments.get(a.id);
    return delta
      ? { ...a, balance: Number((a.balance + delta).toFixed(2)) }
      : a;
  });

  // 3. Live Drawdown Breach & Phase Passed Detection
  const lifecycleResult = evaluateLifecycleAfterUpdate({
    accounts: accountsWithRealized,
    positions: survivingPositions,
    closedTrades: [...autoClosedTrades, ...s.closedTrades],
    quotes: nextQuotes,
    notifications: nextNotifications,
    existingAlert: s.lastLifecycleAlert,
    touchedAccountIds,
    nowIso,
  });

  writeState({
    ...s,
    quotes: nextQuotes,
    pendingOrders: nextPendingOrders,
    positions: lifecycleResult.positions,
    closedTrades: lifecycleResult.closedTrades,
    accounts: lifecycleResult.accounts,
    notifications: lifecycleResult.notifications,
    lastLifecycleAlert: lifecycleResult.lastLifecycleAlert,
    priceAlerts: nextPriceAlerts,
    executionLog:
      tickLogs.length > 0 ? [...tickLogs, ...s.executionLog].slice(0, 80) : s.executionLog,
  });

  return { filledOrders, autoClosedTrades, triggeredAlerts };
}

export function cancelPendingOrder(orderId: string): void {
  const s = readState();
  writeState({
    ...s,
    pendingOrders: s.pendingOrders.filter((o) => o.id !== orderId),
  });
}

export function addJournalEntry(
  entry: Omit<JournalEntry, "id" | "createdAt">,
): JournalEntry {
  const s = readState();
  const created: JournalEntry = {
    ...entry,
    id: `JRN-${Date.now().toString().slice(-4)}`,
    createdAt: new Date().toISOString().slice(0, 10),
  };
  writeState({ ...s, journal: [created, ...s.journal] });
  return created;
}

export function updateJournalEntry(
  id: string,
  patch: Partial<Omit<JournalEntry, "id">>,
): void {
  const s = readState();
  writeState({
    ...s,
    journal: s.journal.map((j) => (j.id === id ? { ...j, ...patch } : j)),
  });
}

export function deleteJournalEntry(id: string): void {
  const s = readState();
  writeState({ ...s, journal: s.journal.filter((j) => j.id !== id) });
}

export function toggleTradingPlanRule(id: string): void {
  const s = readState();
  writeState({
    ...s,
    tradingPlan: s.tradingPlan.map((r) =>
      r.id === id ? { ...r, active: !r.active } : r,
    ),
  });
}

export function addTradingPlanRule(
  category: TradingPlanRule["category"],
  text: string,
): void {
  const s = readState();
  const next: TradingPlanRule = {
    id: `PLN-${Date.now().toString().slice(-4)}`,
    category,
    text: text.trim(),
    active: true,
    adherencePct: 100,
  };
  writeState({ ...s, tradingPlan: [...s.tradingPlan, next] });
}

export function deleteTradingPlanRule(id: string): void {
  const s = readState();
  writeState({
    ...s,
    tradingPlan: s.tradingPlan.filter((r) => r.id !== id),
  });
}

export function addWithdrawalMethod(input: {
  type: WithdrawalMethodItem["type"];
  label: string;
  destinationMasked: string;
  currency: string;
  network?: string;
  bankName?: string;
  swiftBic?: string;
  beneficiaryName?: string;
  verified?: boolean;
}): WithdrawalMethodItem {
  const s = readState();
  const isCrypto =
    input.type === "usdc_trc20" ||
    input.type === "usdt_trc20" ||
    input.type === "usdc_erc20" ||
    input.type === "usdt_sol" ||
    input.type === "usdc_poly" ||
    input.type === "bitcoin";
  const cooldownDate = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
  const item: WithdrawalMethodItem = {
    id: `WM-${Date.now().toString().slice(-4)}`,
    type: input.type,
    label: input.label,
    destinationMasked: input.destinationMasked,
    currency: input.currency,
    minUsd: input.type === "bank_wire" ? 500 : 100,
    settlementSla: isCrypto
      ? "1–3 hours"
      : input.type === "rise" || input.type === "wise"
        ? "Same business day"
        : "1–2 business days",
    isDefault: s.withdrawalMethods.length === 0,
    verified: input.verified ?? true,
    network: input.network,
    bankName: input.bankName,
    swiftBic: input.swiftBic,
    beneficiaryName: input.beneficiaryName ?? s.profile.fullName,
    cooldownEndsAt: s.profile.withdrawalWhitelistLock ? cooldownDate : undefined,
  };
  emitLifecycle({
    actor: "trader",
    entity: { kind: "payout-method", id: item.id },
    name: "payout-method.added",
    payload: { label: item.label, type: item.type },
  });
  writeState({
    ...s,
    withdrawalMethods: [...s.withdrawalMethods, item],
  });
  return item;
}

export function setDefaultWithdrawalMethod(id: string): void {
  const s = readState();
  writeState({
    ...s,
    withdrawalMethods: s.withdrawalMethods.map((m) => ({
      ...m,
      isDefault: m.id === id,
    })),
  });
}

export function removeWithdrawalMethod(
  id: string,
): { ok: true } | { ok: false; message: string } {
  const s = readState();
  const target = s.withdrawalMethods.find((m) => m.id === id);
  if (!target) {
    return { ok: false, message: "Withdrawal method not found." };
  }
  if (s.withdrawalMethods.length <= 1) {
    return { ok: false, message: "Keep at least one verified payout method on file." };
  }
  if (target.isDefault) {
    return { ok: false, message: "Set another method as default before removing this rail." };
  }
  writeState({
    ...s,
    withdrawalMethods: s.withdrawalMethods.filter((m) => m.id !== id),
  });
  return { ok: true };
}

export function requestTraderPayout(input: {
  accountId: string;
  grossAmountUsd: number;
  methodId: string;
  includeFeeRefund?: boolean;
}): { ok: true; payout: PayoutRecord } | { ok: false; message: string } {
  const s = readState();
  const acc = s.accounts.find((a) => a.id === input.accountId);
  const method = s.withdrawalMethods.find((m) => m.id === input.methodId);
  if (!acc || acc.phase !== "funded") {
    return { ok: false, message: "Only funded accounts can submit payouts." };
  }
  if (s.kyc.status !== "verified") {
    return { ok: false, message: "Complete KYC identity verification before requesting payouts." };
  }
  const openPos = s.positions.filter((p) => p.accountId === acc.id);
  if (openPos.length > 0) {
    return {
      ok: false,
      message: `Close all ${openPos.length} open ${openPos.length === 1 ? "position" : "positions"} on ${acc.id} before submitting a payout request.`,
    };
  }
  if (!method) {
    return { ok: false, message: "Select a valid withdrawal method." };
  }
  if (input.grossAmountUsd < method.minUsd) {
    return {
      ok: false,
      message: `${method.label} requires a minimum withdrawal of $${method.minUsd.toLocaleString()}.`,
    };
  }
  const availableProfit = Math.max(0, acc.balance - acc.startingBalance);
  if (input.grossAmountUsd <= 0 || input.grossAmountUsd > availableProfit) {
    return {
      ok: false,
      message: `Requested profit exceeds withdrawable balance ($${availableProfit.toLocaleString()}).`,
    };
  }
  const processingFeeUsd = method.type === "bank_wire" ? 25 : 0;
  const feeRefundUsd =
    input.includeFeeRefund && acc.completedPayouts === 0
      ? acc.startingBalance >= 200_000
        ? 999
        : acc.startingBalance >= 100_000
          ? 529
          : acc.startingBalance >= 50_000
            ? 319
            : 199
      : 0;
  const traderProfitShareUsd = Number(
    ((input.grossAmountUsd * acc.profitSplitPct) / 100).toFixed(2),
  );
  const netPayoutUsd = Math.max(
    0,
    Number((traderProfitShareUsd + feeRefundUsd - processingFeeUsd).toFixed(2)),
  );
  const safetyBufferKeptUsd = Number(
    Math.max(0, availableProfit - input.grossAmountUsd).toFixed(2),
  );
  const payout: PayoutRecord = {
    id: `PAY-${Math.floor(4500 + Math.random() * 5000)}`,
    accountId: acc.id,
    grossProfitUsd: input.grossAmountUsd,
    traderSharePct: acc.profitSplitPct,
    netPayoutUsd,
    feeRefundUsd: feeRefundUsd > 0 ? feeRefundUsd : undefined,
    processingFeeUsd: processingFeeUsd > 0 ? processingFeeUsd : undefined,
    safetyBufferKeptUsd,
    methodLabel: method.label,
    status: "requested",
    requestedAt: new Date().toISOString(),
    txHashOrRef: `REQ-${Date.now().toString().slice(-6)}`,
  };

  emitLifecycle({
    actor: "trader",
    entity: { kind: "payout", id: payout.id },
    name: "payout.requested",
    payload: {
      accountId: acc.id,
      grossProfitUsd: input.grossAmountUsd,
      netPayoutUsd,
      method: method.label,
    },
  });

  publishCrossAppEvent({
    type: "payout.requested",
    source: "trader",
    tenantId: "tenant-alpha",
    actor: s.profile.fullName,
    title: `Payout Requested: $${netPayoutUsd.toLocaleString()} (${payout.id})`,
    detail: `${s.profile.fullName} requested $${input.grossAmountUsd.toLocaleString()} gross ($${netPayoutUsd.toLocaleString()} net at ${acc.profitSplitPct}% split) from ${acc.id} via ${method.label}.`,
    severity: "warning",
    targetView: "payouts-pending",
  });

  writeState({
    ...s,
    payouts: [payout, ...s.payouts],
    accounts: s.accounts.map((a) =>
      a.id === acc.id
        ? {
            ...a,
            balance: Number((a.balance - input.grossAmountUsd).toFixed(2)),
            equity: Number((a.equity - input.grossAmountUsd).toFixed(2)),
          }
        : a,
    ),
    notifications: [
      {
        id: `NTF-${Date.now()}`,
        category: "payout",
        title: `Payout Request ${payout.id} Submitted ($${netPayoutUsd.toLocaleString()})`,
        body: `Routed to ${method.label}. Risk desk automated audit queued.`,
        at: "Just now",
        read: false,
        href: `/payout-detail?id=${payout.id}`,
      },
      ...s.notifications,
    ],
  });

  return { ok: true, payout };
}

export function advancePayoutStatus(payoutId: string): PayoutRecord | null {
  const s = readState();
  const target = s.payouts.find((p) => p.id === payoutId);
  if (!target) return null;

  let nextStatus: PayoutRecord["status"] = target.status;
  if (target.status === "requested") nextStatus = "under_review";
  else if (target.status === "under_review") nextStatus = "approved";
  else if (target.status === "approved" || target.status === "processing") nextStatus = "paid";
  else return target;

  const settledAt =
    nextStatus === "paid" ? new Date().toISOString() : target.settledAt;
  const updated: PayoutRecord = {
    ...target,
    status: nextStatus,
    settledAt,
  };

  // Only credit completedPayouts & totalWithdrawnUsd when settled as paid
  const nextAccounts =
    nextStatus === "paid"
      ? s.accounts.map((a) =>
          a.id === target.accountId
            ? {
                ...a,
                completedPayouts: a.completedPayouts + 1,
                totalWithdrawnUsd: Number((a.totalWithdrawnUsd + target.netPayoutUsd).toFixed(2)),
              }
            : a,
        )
      : s.accounts;

  writeState({
    ...s,
    accounts: nextAccounts,
    payouts: s.payouts.map((p) => (p.id === payoutId ? updated : p)),
    notifications: [
      {
        id: `NTF-PAY-${Date.now().toString().slice(-5)}`,
        category: "payout",
        title: `Payout ${updated.id} moved to ${nextStatus.replace("_", " ").toUpperCase()}`,
        body: `${updated.methodLabel} · $${updated.netPayoutUsd.toLocaleString("en-US", { minimumFractionDigits: 2 })}`,
        at: "Just now",
        read: false,
        href: `/payout-detail?id=${updated.id}`,
      },
      ...s.notifications,
    ],
  });
  return updated;
}

export function completeEmbeddedKycAndAgreement(input: {
  fullName: string;
  country: string;
  documentType: KycState["documentType"];
  idFrontName: string;
  idBackName: string;
  selfieName: string;
  eSignedName: string;
}): void {
  const s = readState();
  const nowIso = new Date().toISOString();
  const today = nowIso.slice(0, 10);
  const agrId = `DOC-AGR-${Date.now().toString().slice(-4)}`;

  emitLifecycle({
    actor: "trader",
    entity: { kind: "kyc", id: "self" },
    name: "kyc.approved",
    payload: {
      applicant: input.fullName,
      country: input.country,
      documentType: input.documentType,
      source: "embedded-payout-wizard",
    },
  });

  writeState({
    ...s,
    profile: {
      ...s.profile,
      fullName: input.fullName.trim() || s.profile.fullName,
      country: input.country.trim() || s.profile.country,
      eSignedAt: nowIso,
    },
    kyc: {
      ...s.kyc,
      status: "verified",
      provider: s.kyc.provider ?? "Sumsub",
      fullName: input.fullName.trim() || s.kyc.fullName,
      country: input.country.trim() || s.kyc.country,
      documentType: input.documentType,
      addressVerified: true,
      selfieLivenessPassed: true,
      agreementSignedAt: nowIso,
      submittedAt: today,
      reviewedAt: today,
    },
    signedAgreementIds: Array.from(new Set([...s.signedAgreementIds, "DOC-6", agrId])),
    documents: [
      {
        id: agrId,
        kind: "agreement",
        title: "Signed Funded Trader Payout & Services Agreement",
        subtitle: `Digitally e-signed by ${input.eSignedName.trim()} (${input.idFrontName}, ${input.idBackName}, ${input.selfieName})`,
        accountId: s.activeAccountId,
        issuedAt: today,
        refCode: `AGR-FUNDED-${Date.now().toString().slice(-5)}`,
      },
      ...s.documents,
    ],
    notifications: [
      {
        id: `NTF-KYC-${Date.now().toString().slice(-5)}`,
        category: "account",
        title: "KYC Verified & Funded Agreement Signed",
        body: "Identity liveness and Funded Trader Agreement approved. Payout withdrawals are now unlocked.",
        at: "Just now",
        read: false,
        href: "/payout-request",
      },
      ...s.notifications,
    ],
  });
}

export function promoteEvaluationAccount(
  accountId: string,
  options?: { simulatePass?: boolean },
): { ok: true; nextPhase: AccountPhase; certificateId: string } | { ok: false; message: string } {
  const s = readState();
  const acc = s.accounts.find((a) => a.id === accountId);
  if (!acc || (acc.phase !== "phase_1" && acc.phase !== "phase_2")) {
    return { ok: false, message: "Only Phase 1 or Phase 2 accounts can be promoted." };
  }
  const openPos = s.positions.filter((p) => p.accountId === acc.id);
  const check = evaluatePhasePromotion({
    phase: acc.phase,
    status: acc.status,
    startingBalance: acc.startingBalance,
    balance: acc.balance,
    equity: acc.equity,
    profitTargetPct: acc.profitTargetPct,
    tradingDaysCompleted: acc.tradingDaysCompleted,
    minTradingDays: acc.minTradingDays,
    openPositionsCount: openPos.length,
  });

  if (!check.eligible && !options?.simulatePass) {
    return { ok: false, message: check.reason };
  }

  const nextPhase: AccountPhase = acc.phase === "phase_1" ? "phase_2" : "funded";
  const nextLabel =
    nextPhase === "phase_2"
      ? `$${Math.round(acc.startingBalance / 1000)}K Phase 2 Verification`
      : `$${Math.round(acc.startingBalance / 1000)}K Funded Live`;
  const certId = `DOC-${Date.now()}`;
  const refCode = `CERT-${acc.id}-${nextPhase.toUpperCase()}`;

  const nextDocs: TraderDocumentItem[] = [
    {
      id: certId,
      kind: "certificate",
      title:
        nextPhase === "funded"
          ? `Funded Trader Official Certificate — $${Math.round(acc.startingBalance / 1000)}K`
          : `Phase 1 Passed Certificate — $${Math.round(acc.startingBalance / 1000)}K`,
      subtitle:
        nextPhase === "funded"
          ? `Verified Phase 2 completion on ${acc.id}`
          : `Verified Phase 1 target completion on ${acc.id}`,
      accountId: acc.id,
      issuedAt: new Date().toISOString().slice(0, 10),
      refCode,
    },
    ...s.documents,
  ];

  writeState({
    ...s,
    accounts: s.accounts.map((a) =>
      a.id === acc.id
        ? {
            ...a,
            phase: nextPhase,
            label: nextLabel,
            balance: a.startingBalance,
            equity: a.startingBalance,
            dailyStartEquity: a.startingBalance,
            highWaterMarkEquity: a.startingBalance,
            profitTargetPct: nextPhase === "phase_2" ? 5 : 0,
            tradingDaysCompleted: 0,
            nextPayoutEligibleDate:
              nextPhase === "funded" ? "Available Now" : "After Phase 2 Pass",
            equitySeries: [
              { day: "Promoted", equity: a.startingBalance, balance: a.startingBalance },
            ],
          }
        : a,
    ),
    positions: s.positions.filter((p) => p.accountId !== acc.id),
    documents: nextDocs,
    notifications: [
      {
        id: `NTF-${Date.now()}`,
        category: "account",
        title:
          nextPhase === "funded"
            ? `${acc.id} Upgraded to Funded Live!`
            : `${acc.id} Advanced to Phase 2 Verification`,
        body: `Certificate ${refCode} issued. Open Evaluation Passed to review credentials & agreements.`,
        at: "Just now",
        read: false,
        href: "/evaluation-passed",
      },
      ...s.notifications,
    ],
  });

  return { ok: true, nextPhase, certificateId: certId };
}

const MAX_FIRM_ALLOCATION_USD = 400_000;

export function claimScalingUpgrade(
  accountId: string,
): { ok: true; newCapitalUsd: number; splitPct: number } | { ok: false; message: string } {
  const s = readState();
  const acc = s.accounts.find((a) => a.id === accountId);
  if (!acc || acc.phase !== "funded") {
    return { ok: false, message: "Scaling upgrades apply to active Funded accounts." };
  }
  const openPos = s.positions.filter((p) => p.accountId === acc.id);
  if (openPos.length > 0) {
    return {
      ok: false,
      message: `Close all ${openPos.length} open ${openPos.length === 1 ? "position" : "positions"} on ${acc.id} before applying a scaling upgrade.`,
    };
  }
  const baseCap = acc.baseCapitalUsd ?? acc.startingBalance;
  const currentLevel = acc.scalingLevel ?? 0;
  const cumRetPct =
    ((acc.equity - acc.startingBalance + acc.totalWithdrawnUsd) / baseCap) * 100;
  const milestone = resolveScalingMilestone({
    baseCapitalUsd: baseCap,
    cumulativeReturnPct: Math.max(0, cumRetPct),
    completedPayouts: acc.completedPayouts,
  });

  if (milestone.currentTier.level <= currentLevel) {
    return {
      ok: false,
      message: milestone.nextTier
        ? `Complete +${milestone.returnGapPct}% more cumulative profit and ${milestone.payoutsGap} more ${milestone.payoutsGap === 1 ? "payout" : "payouts"} to unlock ${milestone.nextTier.name}.`
        : "This account is already at the highest eligible scaling tier.",
    };
  }

  const newCap = Math.min(MAX_FIRM_ALLOCATION_USD, milestone.currentCapitalUsd);
  if (newCap <= acc.startingBalance && milestone.currentTier.profitSplitPct <= acc.profitSplitPct) {
    return {
      ok: false,
      message: `Account has reached the $${MAX_FIRM_ALLOCATION_USD.toLocaleString()} single-account allocation cap.`,
    };
  }
  const splitPct = Math.max(acc.profitSplitPct, milestone.currentTier.profitSplitPct);
  const delta = Math.max(0, newCap - acc.startingBalance);
  const historyEntry = {
    id: `SCL-${Date.now().toString(36).slice(-5).toUpperCase()}`,
    at: new Date().toISOString().slice(0, 10),
    fromUsd: acc.startingBalance,
    toUsd: newCap,
    newSplitPct: splitPct,
    tierLabel: milestone.currentTier.name,
  };

  writeState({
    ...s,
    accounts: s.accounts.map((a) =>
      a.id === acc.id
        ? {
            ...a,
            baseCapitalUsd: baseCap,
            scalingLevel: milestone.currentTier.level,
            scalingHistory: [historyEntry, ...(a.scalingHistory ?? [])],
            startingBalance: newCap,
            balance: Number((a.balance + delta).toFixed(2)),
            equity: Number((a.equity + delta).toFixed(2)),
            dailyStartEquity: Number((a.dailyStartEquity + delta).toFixed(2)),
            highWaterMarkEquity: Math.max(a.highWaterMarkEquity, Number((a.equity + delta).toFixed(2))),
            profitSplitPct: splitPct,
            label: `$${Math.round(newCap / 1000)}K Scaled Funded`,
          }
        : a,
    ),
    notifications: [
      {
        id: `NTF-SCL-${Date.now().toString(36)}`,
        category: "account",
        title: `Scaling Applied: ${acc.id} → $${newCap.toLocaleString()} (${splitPct}% Split)`,
        body: `Upgraded to ${milestone.currentTier.name}. Daily and max drawdown limits adjusted proportionally.`,
        at: "Just now",
        read: false,
        href: "/scaling-tracker",
      },
      ...s.notifications,
    ],
  });
  return { ok: true, newCapitalUsd: newCap, splitPct };
}

export function signFundedAgreement(docId: string): void {
  const s = readState();
  if (s.signedAgreementIds.includes(docId)) return;
  writeState({
    ...s,
    signedAgreementIds: [...s.signedAgreementIds, docId],
  });
}

export function resetBreachedAccount(accountId: string): TraderAccount | null {
  const s = readState();
  const acc = s.accounts.find((a) => a.id === accountId);
  if (!acc) return null;
  const refreshed: TraderAccount = {
    ...acc,
    phase: "phase_1",
    status: "active",
    label: `$${Math.round(acc.startingBalance / 1000)}K Reset Phase 1`,
    balance: acc.startingBalance,
    equity: acc.startingBalance,
    dailyStartEquity: acc.startingBalance,
    highWaterMarkEquity: acc.startingBalance,
    profitTargetPct: 8,
    tradingDaysCompleted: 0,
    breachReason: undefined,
    equitySeries: [{ day: "Reset", equity: acc.startingBalance, balance: acc.startingBalance }],
  };
  writeState({
    ...s,
    activeAccountId: refreshed.id,
    accounts: s.accounts.map((a) => (a.id === acc.id ? refreshed : a)),
  });
  return refreshed;
}

export function resetTraderDemoStore(): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
      window.localStorage.removeItem("pfaas:trader:journey");
      window.localStorage.removeItem("pfaas:trader:verificationDraft");
      window.sessionStorage.removeItem("pfaas:trader:verificationDraft");
    } catch {
      /* ignore */
    }
  }
  clearLifecycleLog();
  resetGlobalIncidentBanners();
  clearCrossAppEvents();
  cachedRaw = undefined;
  writeState(INITIAL_STATE);
}

export function applyTraderDemoPersona(persona: TraderDemoPersona): void {
  const s = readState();
  const hasAcc = (id: string) => s.accounts.some((a) => a.id === id);
  const ensureSeedAcc = (id: string) => {
    if (hasAcc(id)) return s.accounts;
    const seed = INITIAL_STATE.accounts.find((a) => a.id === id);
    return seed ? [seed, ...s.accounts] : s.accounts;
  };

  if (persona === "phase1") {
    const accounts = ensureSeedAcc("ACC-77105");
    writeState({
      ...s,
      accounts,
      activeAccountId: "ACC-77105",
      kyc: {
        ...s.kyc,
        status: "not_started",
        agreementSignedAt: undefined,
      },
      notifications: [
        {
          id: `NTF-PER-${Date.now().toString().slice(-5)}`,
          category: "account",
          title: "Demo Persona: Phase-1 Evaluation Trader Active",
          body: "Switched to ACC-77105 ($50K Phase 1) with pending KYC verification state.",
          at: "Just now",
          read: false,
          href: "/dashboard",
        },
        ...s.notifications,
      ],
    });
    return;
  }

  if (persona === "breached") {
    const accounts = ensureSeedAcc("ACC-61020").map((a) => {
      if (a.id !== "ACC-61020") return a;
      const seedBreached = INITIAL_STATE.accounts.find((sa) => sa.id === "ACC-61020");
      return seedBreached ?? a;
    });
    writeState({
      ...s,
      accounts,
      activeAccountId: "ACC-61020",
      notifications: [
        {
          id: `NTF-PER-${Date.now().toString().slice(-5)}`,
          category: "risk",
          title: "Demo Persona: Breached Account Forensics Active",
          body: "Switched to ACC-61020 ($25K Classic — Daily Loss Limit Breach). Inspect cause & reset options.",
          at: "Just now",
          read: false,
          href: "/account-breach",
        },
        ...s.notifications,
      ],
    });
    return;
  }

  if (persona === "affiliate") {
    const accounts = ensureSeedAcc("ACC-90210");
    writeState({
      ...s,
      accounts,
      activeAccountId: "ACC-90210",
      kyc: {
        ...s.kyc,
        status: "verified",
        agreementSignedAt: s.kyc.agreementSignedAt ?? INITIAL_STATE.kyc.agreementSignedAt,
      },
      referralStats: {
        referredTraders: Math.max(18, s.referralStats.referredTraders),
        earnedCommissionUsd: Math.max(1420, s.referralStats.earnedCommissionUsd),
        availableCommissionUsd: Math.max(340, s.referralStats.availableCommissionUsd),
      },
      notifications: [
        {
          id: `NTF-PER-${Date.now().toString().slice(-5)}`,
          category: "payout",
          title: "Demo Persona: Affiliate Partner Active",
          body: "Unclaimed partner commissions ready to settle on /referrals with active coupon manager.",
          at: "Just now",
          read: false,
          href: "/referrals",
        },
        ...s.notifications,
      ],
    });
    return;
  }

  // Default: "funded"
  const accounts = ensureSeedAcc("ACC-90210");
  writeState({
    ...s,
    accounts,
    activeAccountId: "ACC-90210",
    kyc: {
      ...s.kyc,
      status: "verified",
      agreementSignedAt: s.kyc.agreementSignedAt ?? INITIAL_STATE.kyc.agreementSignedAt,
    },
    notifications: [
      {
        id: `NTF-PER-${Date.now().toString().slice(-5)}`,
        category: "account",
        title: "Demo Persona: Funded Live Trader Active",
        body: "Switched to ACC-90210 ($200K Prime Funded) with verified KYC & payout eligibility.",
        at: "Just now",
        read: false,
        href: "/payout-request",
      },
      ...s.notifications,
    ],
  });
}

export function completeChallengePurchase(input: {
  challengeId: string;
  platform: TradingPlatformType;
  paymentMethodLabel: string;
  amountPaidUsd: number;
  discountCode?: string;
  affiliateCode?: string;
  addons?: {
    split90?: boolean;
    noMinDays?: boolean;
    resetProtection?: boolean;
    biWeeklyPayouts?: boolean;
  };
}): { purchase: PurchaseRecord; account: TraderAccount } {
  const s = readState();
  const catalog = getMergedChallengeCatalog();
  const item =
    catalog.find((c) => c.id === input.challengeId) ??
    catalog.find((c) => c.popular) ??
    catalog[0];
  if (input.discountCode) {
    redeemSharedPromoCoupon(input.discountCode);
    emitLifecycle({
      actor: "trader",
      entity: { kind: "coupon", id: input.discountCode.trim().toUpperCase() },
      name: "coupon.redeemed",
      payload: {
        code: input.discountCode.trim().toUpperCase(),
        challengeId: item.id,
        amountPaidUsd: input.amountPaidUsd,
      },
    });
  }
  const accountId = `ACC-${Math.floor(10000 + Math.random() * 89999)}`;
  const orderNumber = `ORD-2026-${Math.floor(1000 + Math.random() * 8999)}`;
  const phase: AccountPhase =
    item.model === "Instant Funded" ? "funded" : "phase_1";
  const effectiveSplit = input.addons?.split90
    ? Math.max(90, item.profitSplitPct)
    : item.profitSplitPct;
  const effectiveMinDays = input.addons?.noMinDays ? 0 : item.minTradingDays;
  const addonTags: string[] = [];
  if (input.addons?.split90) addonTags.push("90% Split");
  if (input.addons?.noMinDays) addonTags.push("0 Min Days");
  if (input.addons?.resetProtection) addonTags.push("Reset Protection");
  if (input.addons?.biWeeklyPayouts) addonTags.push("Bi-Weekly Payouts");
  const fullPlanLabel =
    addonTags.length > 0 ? `${item.name} (${addonTags.join(", ")})` : item.name;
  const credSuffix = Math.floor(1000 + Math.random() * 9000);
  const masterPassword = `Apx#${credSuffix}Trd!`;
  const investorPassword = `Inv#${credSuffix}View`;

  const newAccount: TraderAccount = {
    id: accountId,
    label: `$${Math.round(item.accountSizeUsd / 1000)}K ${
      phase === "funded" ? "Instant Funded" : "Phase 1 Evaluation"
    }`,
    programName: fullPlanLabel,
    phase,
    status: "active",
    platform: input.platform,
    server: `Apex-${input.platform.replace(/\s+/g, "")}-01`,
    loginId: String(Math.floor(10_000_000 + Math.random() * 89_000_000)),
    credentials: {
      masterPassword,
      investorPassword,
    },
    biWeeklyPayouts: Boolean(input.addons?.biWeeklyPayouts),
    leverage: item.leverage,
    startingBalance: item.accountSizeUsd,
    balance: item.accountSizeUsd,
    equity: item.accountSizeUsd,
    dailyStartEquity: item.accountSizeUsd,
    highWaterMarkEquity: item.accountSizeUsd,
    trailingDrawdown: item.trailingDrawdown,
    maxDailyLossPct: item.maxDailyLossPct,
    maxDrawdownPct: item.maxDrawdownPct,
    profitTargetPct: item.profitTargetStep1Pct,
    tradingDaysCompleted: 0,
    minTradingDays: effectiveMinDays,
    profitSplitPct: effectiveSplit,
    completedPayouts: 0,
    totalWithdrawnUsd: 0,
    nextPayoutEligibleDate:
      phase === "funded" ? "After +5% Profit" : "After Evaluation",
    createdAt: new Date().toISOString().slice(0, 10),
    equitySeries: [
      { day: "Start", equity: item.accountSizeUsd, balance: item.accountSizeUsd },
    ],
  };

  const purchase: PurchaseRecord = {
    id: `PUR-${Date.now().toString().slice(-4)}`,
    orderNumber,
    planName: fullPlanLabel,
    accountSizeUsd: item.accountSizeUsd,
    platform: input.platform,
    amountPaidUsd: Number(input.amountPaidUsd.toFixed(2)),
    discountCode: input.discountCode,
    affiliateCode: input.affiliateCode?.trim() || undefined,
    paymentMethodLabel: input.paymentMethodLabel,
    status: "completed",
    purchasedAt: new Date().toISOString(),
    provisionedAccountId: accountId,
  };

  emitLifecycle({
    actor: "trader",
    entity: { kind: "purchase", id: orderNumber },
    name: "purchase.completed",
    payload: {
      planName: item.name,
      accountId,
      amountPaidUsd: purchase.amountPaidUsd,
      method: input.paymentMethodLabel,
    },
  });

  publishCrossAppEvent({
    type: "challenge.purchased",
    source: "trader",
    tenantId: "tenant-alpha",
    actor: s.profile.fullName,
    title: `Challenge Purchased: ${item.name} ($${purchase.amountPaidUsd.toLocaleString()})`,
    detail: `${s.profile.fullName} purchased ${fullPlanLabel} on ${input.platform} (${orderNumber} · ${accountId}) via ${input.paymentMethodLabel}.`,
    severity: "info",
    targetView: "purchase-queue",
  });

  writeState({
    ...s,
    activeAccountId: accountId,
    accounts: [newAccount, ...s.accounts],
    purchases: [purchase, ...s.purchases],
    documents: [
      {
        id: `DOC-${Date.now()}`,
        kind: "invoice",
        title: `Invoice ${orderNumber} — ${item.name}`,
        subtitle: `Paid via ${input.paymentMethodLabel}`,
        accountId,
        issuedAt: new Date().toISOString().slice(0, 10),
        amountLabel: `$${purchase.amountPaidUsd.toFixed(2)}`,
        refCode: orderNumber,
      },
      ...s.documents,
    ],
  });

  return { purchase, account: newAccount };
}

export function submitKycVerification(patch: Partial<KycState>): void {
  const s = readState();
  const nextKyc: KycState = {
    ...s.kyc,
    ...patch,
    status: "in_review",
    submittedAt: new Date().toISOString().slice(0, 10),
  };
  emitLifecycle({
    actor: "trader",
    entity: { kind: "kyc", id: s.profile.traderId },
    name: "kyc.submitted",
    payload: { country: nextKyc.country, documentType: nextKyc.documentType },
  });
  writeState({ ...s, kyc: nextKyc });
}

export function updateProfileSettings(patch: Partial<TraderProfileState>): void {
  const s = readState();
  const nextProfile = { ...s.profile, ...patch };
  if (typeof document !== "undefined" && typeof patch.rtlEnabled === "boolean") {
    document.documentElement.dir = patch.rtlEnabled ? "rtl" : "ltr";
  }
  writeState({ ...s, profile: nextProfile });
}

export function completeTraderSignup(input: {
  fullName: string;
  email: string;
  country: string;
  eSignedName: string;
}): void {
  const s = readState();
  const nowIso = new Date().toISOString();
  writeState({
    ...s,
    profile: {
      ...s.profile,
      fullName: input.fullName.trim() || s.profile.fullName,
      email: input.email.trim() || s.profile.email,
      country: input.country,
      emailVerified: true,
      eSignedAt: nowIso,
    },
    kyc: {
      ...s.kyc,
      fullName: input.fullName.trim() || s.kyc.fullName,
      country: input.country,
      agreementSignedAt: nowIso,
    },
    documents: [
      {
        id: `DOC-SIGN-${Date.now().toString().slice(-4)}`,
        kind: "agreement",
        title: "E-Signed Trader Terms & Risk Disclosure",
        subtitle: `Digitally signed by ${input.eSignedName.trim()} (${input.country})`,
        issuedAt: nowIso.slice(0, 10),
        refCode: `ESIGN-${Date.now().toString().slice(-6)}`,
      },
      ...s.documents,
    ],
  });
}

export function changeTraderPassword(): void {
  const s = readState();
  writeState({
    ...s,
    profile: {
      ...s.profile,
      passwordUpdatedAt: new Date().toISOString().slice(0, 10),
    },
  });
}

export function updateNotificationPrefs(
  patch: Partial<TraderProfileState["notifPrefs"]>,
): void {
  const s = readState();
  writeState({
    ...s,
    profile: {
      ...s.profile,
      notifPrefs: { ...s.profile.notifPrefs, ...patch },
    },
  });
}

export function markAllNotificationsRead(): void {
  const s = readState();
  writeState({
    ...s,
    notifications: s.notifications.map((n) => ({ ...n, read: true })),
  });
}

export function markNotificationRead(id: string, read = true): void {
  const s = readState();
  writeState({
    ...s,
    notifications: s.notifications.map((n) =>
      n.id === id ? { ...n, read } : n,
    ),
  });
}

export function revokeSession(sessionId: string): void {
  const s = readState();
  writeState({
    ...s,
    sessions: s.sessions.filter((ses) => ses.id !== sessionId || ses.current),
  });
}

export function createApiToken(name: string, scopes: string[]): ApiTokenItem {
  const s = readState();
  const token: ApiTokenItem = {
    id: `TOK-${Date.now().toString().slice(-4)}`,
    name: name.trim() || "Custom Read Token",
    prefix: `apex_live_${Math.random().toString(36).slice(2, 6)}••••••••`,
    scopes,
    createdAt: new Date().toISOString().slice(0, 10),
    lastUsed: "Never",
    status: "active",
  };
  writeState({ ...s, apiTokens: [token, ...s.apiTokens] });
  return token;
}

export function revokeApiToken(id: string): void {
  const s = readState();
  writeState({
    ...s,
    apiTokens: s.apiTokens.map((t) =>
      t.id === id ? { ...t, status: "revoked" } : t,
    ),
  });
}

export function createSupportTicket(input: {
  subject: string;
  category: SupportTicketItem["category"];
  priority: SupportTicketItem["priority"];
  accountId?: string;
  linkedEntityType?: "account" | "payout" | "trade";
  linkedEntityId?: string;
  attachmentName?: string;
  body: string;
}): SupportTicketItem {
  const s = readState();
  const ticketId = `TKT-${Math.floor(3200 + Math.random() * 6000)}`;
  const nowStr = new Date().toISOString().slice(0, 10);
  const ticket: SupportTicketItem = {
    id: ticketId,
    subject: input.subject.trim(),
    category: input.category,
    priority: input.priority,
    status: "open",
    accountId: input.accountId,
    linkedEntityType: input.linkedEntityType,
    linkedEntityId: input.linkedEntityId,
    attachmentName: input.attachmentName,
    updatedAt: nowStr,
    messages: [
      {
        id: `MSG-${Date.now()}`,
        sender: "trader",
        senderName: s.profile.fullName,
        body: input.body.trim(),
        at: "Just now",
        attachmentName: input.attachmentName,
      },
    ],
  };

  createSharedSupportTicket({
    id: ticketId,
    tenantId: s.profile.tenantId,
    traderId: s.profile.traderId,
    traderName: s.profile.fullName,
    traderEmail: s.profile.email,
    subject: ticket.subject,
    category: ticket.category,
    priority: ticket.priority,
    linkedEntityType: input.linkedEntityType,
    linkedEntityId: input.linkedEntityId ?? input.accountId,
    body: input.body.trim(),
    attachmentName: input.attachmentName,
  });

  emitLifecycle({
    actor: "trader",
    entity: { kind: "support", id: ticketId },
    name: "support.ticket-created",
    payload: {
      subject: ticket.subject,
      category: ticket.category,
      priority: ticket.priority,
      linkedEntityType: input.linkedEntityType,
      linkedEntityId: input.linkedEntityId ?? input.accountId,
    },
  });

  writeState({ ...s, tickets: [ticket, ...s.tickets] });
  return ticket;
}

export function replyToSupportTicket(
  ticketId: string,
  body: string,
  attachmentName?: string,
): void {
  const s = readState();
  replySharedSupportTicket(
    ticketId,
    {
      author: s.profile.fullName,
      role: "trader",
      body: body.trim(),
      attachmentName,
    },
    "open",
  );
  emitLifecycle({
    actor: "trader",
    entity: { kind: "support", id: ticketId },
    name: "support.reply-sent",
    payload: { preview: body.trim().slice(0, 100) },
  });
  writeState({
    ...s,
    tickets: s.tickets.map((t) =>
      t.id === ticketId
        ? {
            ...t,
            status: "open",
            updatedAt: new Date().toISOString().slice(0, 10),
            messages: [
              ...t.messages,
              {
                id: `MSG-${Date.now()}`,
                sender: "trader",
                senderName: s.profile.fullName,
                body: body.trim(),
                at: "Just now",
                attachmentName,
              },
            ],
          }
        : t,
    ),
  });
}

export function simulateSupportSpecialistReply(ticketId: string): void {
  const s = readState();
  const target = s.tickets.find((t) => t.id === ticketId);
  if (!target) return;
  const replyText = target.linkedEntityId
    ? `Thank you for reaching out, ${s.profile.fullName.split(" ")[0]}. Our specialist desk audited ${target.linkedEntityType ?? "record"} ${target.linkedEntityId} and verified all bridge telemetry logs. Everything is synced and ready for your next action.`
    : `Hi ${s.profile.fullName.split(" ")[0]}, our specialist desk has reviewed your inquiry ("${target.subject}") and updated your account telemetry. Reply here if you need any further assistance.`;

  replySharedSupportTicket(
    ticketId,
    {
      author: "Maya · Senior Prop Desk Specialist",
      role: "agent",
      body: replyText,
    },
    "pending",
  );

  writeState({
    ...s,
    tickets: s.tickets.map((t) =>
      t.id === ticketId
        ? {
            ...t,
            status: "awaiting_trader",
            updatedAt: new Date().toISOString().slice(0, 10),
            messages: [
              ...t.messages,
              {
                id: `MSG-AGT-${Date.now().toString(36)}`,
                sender: "agent",
                senderName: "Maya · Senior Prop Desk Specialist",
                body: replyText,
                at: "Just now",
              },
            ],
          }
        : t,
    ),
  });
}

export function updateSupportTicketStatus(
  ticketId: string,
  status: SupportTicketItem["status"],
): void {
  const s = readState();
  updateSharedSupportTicketStatus(
    ticketId,
    status === "resolved" ? "closed" : status === "awaiting_trader" ? "pending" : "open",
  );
  writeState({
    ...s,
    tickets: s.tickets.map((t) =>
      t.id === ticketId
        ? { ...t, status, updatedAt: new Date().toISOString().slice(0, 10) }
        : t,
    ),
  });
}

export function joinCompetition(
  compId: string,
): { ok: true; competitionAccountId: string } | { ok: false; message: string } {
  const s = readState();
  const target = s.competitions.find((c) => c.id === compId);
  if (!target) {
    return { ok: false, message: "Competition not found." };
  }
  const check = validateCompetitionAction(target, "join");
  if (!check.ok) {
    return { ok: false, message: check.reason };
  }
  const accountId =
    target.competitionAccountId ??
    `CMP-${target.id.replace(/^cmp-/, "").slice(0, 4).toUpperCase()}-${s.profile.traderId.slice(-5)}`;
  const newNotification: NotificationItem = {
    id: `NTF-CMP-${Date.now().toString().slice(-5)}`,
    title: `Registered: ${target.title}`,
    body: `Tournament demo account ${accountId} provisioned (${formatUsdLabel(target.startingEquityUsd ?? 100_000)} balance).`,
    category: "account",
    at: "Just now",
    read: false,
    href: `/competitions/${target.id}`,
  };

  const startEquity = target.startingEquityUsd ?? 100_000;
  const compAccount: TraderAccount = {
    id: accountId,
    label: `Competition $${Math.round(startEquity / 1000)}K`,
    programName: target.title,
    phase: "competition",
    stage: "Competition",
    status: "active",
    platform: "MetaTrader 5",
    server: "ApexMarkets-Comp01",
    loginId: String(Math.floor(90_000_000 + Math.random() * 9_000_000)),
    leverage: target.leverage ?? 50,
    startingBalance: startEquity,
    balance: startEquity,
    equity: startEquity,
    dailyStartEquity: startEquity,
    highWaterMarkEquity: startEquity,
    trailingDrawdown: false,
    maxDailyLossPct: target.maxDailyLossPct ?? 5,
    maxDrawdownPct: target.maxDrawdownPct ?? 10,
    profitTargetPct: 0,
    tradingDaysCompleted: 0,
    minTradingDays: target.minTradingDays ?? 5,
    profitSplitPct: 0,
    completedPayouts: 0,
    totalWithdrawnUsd: 0,
    nextPayoutEligibleDate: "Prize Pool Settlement",
    createdAt: new Date().toISOString().slice(0, 10),
    equitySeries: [{ day: "Start", equity: startEquity, balance: startEquity }],
  };

  const nextAccounts = s.accounts.some((a) => a.id === accountId)
    ? s.accounts
    : [...s.accounts, compAccount];

  writeState({
    ...s,
    accounts: nextAccounts,
    notifications: [newNotification, ...s.notifications],
    competitions: s.competitions.map((c) =>
      c.id === compId
        ? {
            ...c,
            joined: true,
            entrants: c.entrants + 1,
            myRank: c.myRank ?? (c.status === "live" ? 412 : c.entrants + 1),
            myReturnPct: c.myReturnPct ?? 0,
            myDailyDrawdownUsedPct: c.myDailyDrawdownUsedPct ?? 0,
            myMaxDrawdownUsedPct: c.myMaxDrawdownUsedPct ?? 0,
            myTradesCount: c.myTradesCount ?? 0,
            myTradingDays: c.myTradingDays ?? 0,
            competitionAccountId: accountId,
          }
        : c,
    ),
  });
  return { ok: true, competitionAccountId: accountId };
}

export function leaveCompetition(
  compId: string,
): { ok: true } | { ok: false; message: string } {
  const s = readState();
  const target = s.competitions.find((c) => c.id === compId);
  if (!target) {
    return { ok: false, message: "Competition not found." };
  }
  const check = validateCompetitionAction(target, "withdraw");
  if (!check.ok) {
    return { ok: false, message: check.reason };
  }
  const removedAccountId = target.competitionAccountId;
  const remainingAccounts = removedAccountId
    ? s.accounts.filter((a) => a.id !== removedAccountId)
    : s.accounts;
  const nextActiveAccountId =
    removedAccountId && s.activeAccountId === removedAccountId
      ? (remainingAccounts[0]?.id ?? s.activeAccountId)
      : s.activeAccountId;

  writeState({
    ...s,
    accounts: remainingAccounts,
    activeAccountId: nextActiveAccountId,
    competitions: s.competitions.map((c) =>
      c.id === compId
        ? {
            ...c,
            joined: false,
            entrants: Math.max(0, c.entrants - 1),
          }
        : c,
    ),
  });
  return { ok: true };
}

function formatUsdLabel(amount: number): string {
  return `$${amount.toLocaleString("en-US")}`;
}

export function claimReferralCommission():
  | { ok: true; payout: PayoutRecord }
  | { ok: false; message: string } {
  const s = readState();
  const avail = s.referralStats.availableCommissionUsd;
  if (avail <= 0) {
    return { ok: false, message: "No unclaimed affiliate commission available." };
  }
  const defaultMethod =
    s.withdrawalMethods.find((m) => m.isDefault) ?? s.withdrawalMethods[0];
  const payout: PayoutRecord = {
    id: `PAY-AFF-${Math.floor(1000 + Math.random() * 8999)}`,
    accountId: "PARTNER-AFFILIATE",
    grossProfitUsd: avail,
    traderSharePct: 100,
    netPayoutUsd: avail,
    methodLabel: defaultMethod?.label ?? "USDC (TRC-20 Wallet)",
    status: "processing",
    requestedAt: new Date().toISOString(),
    txHashOrRef: `AFF-${Date.now().toString().slice(-6)}`,
    reviewNote: "Partner referral commission claim (15% tier)",
  };
  writeState({
    ...s,
    payouts: [payout, ...s.payouts],
    referralStats: {
      ...s.referralStats,
      availableCommissionUsd: 0,
    },
  });
  return { ok: true, payout };
}

export function createAffiliateCoupon(
  code: string,
  discountPct: number,
): { ok: true; coupon: AffiliateCouponItem } | { ok: false; message: string } {
  const s = readState();
  const cleanCode = code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
  if (cleanCode.length < 3 || cleanCode.length > 20) {
    return { ok: false, message: "Coupon code must be 3–20 letters or numbers." };
  }
  if (s.affiliateCoupons.some((c) => c.code.toUpperCase() === cleanCode)) {
    return { ok: false, message: `Code ${cleanCode} already exists.` };
  }
  const clampedPct = Math.max(5, Math.min(25, Math.round(discountPct)));
  const coupon: AffiliateCouponItem = {
    id: `CPN-${Date.now().toString().slice(-4)}`,
    code: cleanCode,
    discountPct: clampedPct,
    redemptions: 0,
    revenueUsd: 0,
    active: true,
    createdAt: new Date().toISOString().slice(0, 10),
  };
  upsertSharedPromoCoupon({
    code: cleanCode,
    discountPct: clampedPct,
    source: "affiliate",
    description: `${clampedPct}% partner discount by ${s.profile.fullName}`,
    affiliateCode: s.profile.referralCode,
    active: true,
    redemptions: 0,
  });
  writeState({
    ...s,
    affiliateCoupons: [coupon, ...s.affiliateCoupons],
  });
  return { ok: true, coupon };
}

export function toggleAffiliateCoupon(id: string): void {
  const s = readState();
  writeState({
    ...s,
    affiliateCoupons: s.affiliateCoupons.map((c) =>
      c.id === id ? { ...c, active: !c.active } : c,
    ),
  });
}

/* ------------------------------------------------------------------ */
/* Appeals, Password Rotation, Reset Checkout, Consultations & Tax    */
/* ------------------------------------------------------------------ */

export function submitBreachOrOutageAppeal(input: {
  accountId: string;
  kind: "breach-dispute" | "outage-claim";
  symbol?: string;
  affectedTradeIds: string[];
  reason: string;
  windowStart?: string;
  windowEnd?: string;
}): TraderAppealItem {
  const s = readState();
  const shared: SharedTraderAppeal = submitSharedTraderAppeal({
    tenantId: s.profile.tenantId,
    traderId: s.profile.traderId,
    traderName: s.profile.fullName,
    accountId: input.accountId,
    kind: input.kind,
    symbol: input.symbol,
    affectedTradeIds: input.affectedTradeIds,
    reason: input.reason.trim(),
    windowStart: input.windowStart,
    windowEnd: input.windowEnd,
  });

  const appeal: TraderAppealItem = {
    id: shared.id,
    accountId: shared.accountId,
    kind: shared.kind,
    symbol: shared.symbol,
    affectedTradeIds: shared.affectedTradeIds,
    reason: shared.reason,
    windowStart: shared.windowStart,
    windowEnd: shared.windowEnd,
    status: shared.status,
    submittedAt: shared.submittedAt,
  };

  emitLifecycle({
    actor: "trader",
    entity: { kind: "appeal", id: appeal.id },
    name: "appeal.claim-submitted",
    payload: {
      accountId: appeal.accountId,
      kind: appeal.kind,
      affectedTradeIds: appeal.affectedTradeIds,
      reason: appeal.reason,
      windowStart: appeal.windowStart,
      windowEnd: appeal.windowEnd,
    },
  });

  publishCrossAppEvent({
    type: "incident.published",
    source: "trader",
    tenantId: "tenant-alpha",
    actor: s.profile.fullName,
    title:
      appeal.kind === "outage-claim"
        ? `Outage Claim Filed: ${appeal.id} (${appeal.accountId})`
        : `Breach Appeal Filed: ${appeal.id} (${appeal.accountId})`,
    detail: `${s.profile.fullName} submitted ${appeal.kind} covering ${appeal.affectedTradeIds.length} ${appeal.affectedTradeIds.length === 1 ? "trade" : "trades"}: ${appeal.reason.slice(0, 140)}`,
    severity: "warning",
    targetView: "appeals-queue",
  });

  writeState({
    ...s,
    appeals: [appeal, ...s.appeals.filter((a) => a.id !== appeal.id)],
    notifications: [
      {
        id: `NTF-APL-${Date.now().toString(36)}`,
        category: "risk",
        title: `${appeal.kind === "outage-claim" ? "Outage Claim" : "Breach Appeal"} ${appeal.id} Submitted`,
        body: `Routed to Prop Risk Forensics Queue for ${appeal.accountId}.`,
        at: "Just now",
        read: false,
        href: appeal.kind === "outage-claim" ? "/outage-claim" : "/account-breach",
      },
      ...s.notifications,
    ],
  });

  return appeal;
}

export function rotateAccountPassword(
  accountId: string,
  kind: "master" | "investor",
): string | null {
  const s = readState();
  const acc = s.accounts.find((a) => a.id === accountId);
  if (!acc) return null;
  const rand = Math.floor(1000 + Math.random() * 9000);
  const tag = Math.random().toString(36).slice(2, 5).toUpperCase();
  const nextPassword =
    kind === "master" ? `ApX#${rand}!${tag}` : `Inv#${rand}!${tag}`;
  const currentCreds = acc.credentials ?? {
    masterPassword: `ApX#${acc.loginId.slice(-4)}!Trd`,
    investorPassword: `Inv#${acc.loginId.slice(-4)}!Obs`,
  };
  const updatedCreds =
    kind === "master"
      ? { ...currentCreds, masterPassword: nextPassword }
      : { ...currentCreds, investorPassword: nextPassword };

  emitLifecycle({
    actor: "trader",
    entity: { kind: "account", id: acc.id },
    name: "account.password-reset",
    payload: { accountId: acc.id, kind, platform: acc.platform },
  });

  writeState({
    ...s,
    accounts: s.accounts.map((a) =>
      a.id === acc.id ? { ...a, credentials: updatedCreds } : a,
    ),
    notifications: [
      {
        id: `NTF-PWD-${Date.now().toString(36)}`,
        category: "account",
        title: `${kind === "master" ? "Master" : "Investor"} Password Rotated (${acc.id})`,
        body: `New ${acc.platform} login password synced to bridge server ${acc.server}.`,
        at: "Just now",
        read: false,
        href: `/trading-credentials?id=${acc.id}`,
      },
      ...s.notifications,
    ],
  });

  return nextPassword;
}

export function completeResetCheckout(input: {
  accountId: string;
  paymentMethodLabel: string;
  amountPaidUsd: number;
  discountCode?: string;
}): { purchase: PurchaseRecord; account: TraderAccount } | null {
  const s = readState();
  const acc = s.accounts.find((a) => a.id === input.accountId);
  if (!acc) return null;

  if (input.discountCode) {
    redeemSharedPromoCoupon(input.discountCode);
    emitLifecycle({
      actor: "trader",
      entity: { kind: "coupon", id: input.discountCode.trim().toUpperCase() },
      name: "coupon.redeemed",
      payload: {
        code: input.discountCode.trim().toUpperCase(),
        accountId: acc.id,
        mode: "reset",
      },
    });
  }

  const orderNumber = `RST-2026-${Math.floor(1000 + Math.random() * 8999)}`;
  const refreshed: TraderAccount = {
    ...acc,
    phase: "phase_1",
    status: "active",
    label: `$${Math.round(acc.startingBalance / 1000)}K Reset Phase 1`,
    balance: acc.startingBalance,
    equity: acc.startingBalance,
    dailyStartEquity: acc.startingBalance,
    highWaterMarkEquity: acc.startingBalance,
    profitTargetPct: 8,
    tradingDaysCompleted: 0,
    breachReason: undefined,
    breachForensics: undefined,
    nextPayoutEligibleDate: "After Evaluation",
    equitySeries: [
      { day: "Reset", equity: acc.startingBalance, balance: acc.startingBalance },
    ],
  };

  const purchase: PurchaseRecord = {
    id: `PUR-RST-${Date.now().toString().slice(-4)}`,
    orderNumber,
    planName: `Discounted Account Reset · ${acc.programName}`,
    accountSizeUsd: acc.startingBalance,
    platform: acc.platform,
    amountPaidUsd: Number(input.amountPaidUsd.toFixed(2)),
    discountCode: input.discountCode,
    paymentMethodLabel: input.paymentMethodLabel,
    status: "completed",
    purchasedAt: new Date().toISOString(),
    provisionedAccountId: refreshed.id,
  };

  emitLifecycle({
    actor: "trader",
    entity: { kind: "account", id: refreshed.id },
    name: "account.reset",
    payload: {
      accountId: refreshed.id,
      orderNumber,
      amountPaidUsd: purchase.amountPaidUsd,
    },
  });

  emitLifecycle({
    actor: "trader",
    entity: { kind: "purchase", id: orderNumber },
    name: "purchase.completed",
    payload: {
      planName: purchase.planName,
      accountId: refreshed.id,
      amountPaidUsd: purchase.amountPaidUsd,
      method: input.paymentMethodLabel,
    },
  });

  publishCrossAppEvent({
    type: "challenge.purchased",
    source: "trader",
    tenantId: "tenant-alpha",
    actor: s.profile.fullName,
    title: `Account Reset Completed: ${refreshed.id} ($${purchase.amountPaidUsd.toFixed(2)})`,
    detail: `${s.profile.fullName} completed discounted reset checkout for ${refreshed.id} (${orderNumber}) via ${input.paymentMethodLabel}.`,
    severity: "info",
    targetView: "purchase-queue",
  });

  writeState({
    ...s,
    activeAccountId: refreshed.id,
    accounts: s.accounts.map((a) => (a.id === refreshed.id ? refreshed : a)),
    purchases: [purchase, ...s.purchases],
    documents: [
      {
        id: `DOC-RST-${Date.now()}`,
        kind: "invoice",
        title: `Invoice ${orderNumber} — Account Reset (${refreshed.id})`,
        subtitle: `Paid via ${input.paymentMethodLabel}`,
        accountId: refreshed.id,
        issuedAt: new Date().toISOString().slice(0, 10),
        amountLabel: `$${purchase.amountPaidUsd.toFixed(2)}`,
        refCode: orderNumber,
      },
      ...s.documents,
    ],
    notifications: [
      {
        id: `NTF-RST-${Date.now().toString(36)}`,
        category: "account",
        title: `Account ${refreshed.id} Reset & Restored`,
        body: `Balance restored to $${refreshed.startingBalance.toLocaleString()} (Order ${orderNumber}).`,
        at: "Just now",
        read: false,
        href: `/account-detail?id=${refreshed.id}`,
      },
      ...s.notifications,
    ],
  });

  return { purchase, account: refreshed };
}

export function bookRiskConsultation(input: {
  accountId: string;
  slot: string;
  topic: string;
}): RiskConsultationItem {
  const s = readState();
  const item: RiskConsultationItem = {
    id: `RSK-${Math.floor(1000 + Math.random() * 9000)}`,
    accountId: input.accountId,
    slot: input.slot.trim(),
    topic: input.topic.trim(),
    status: "scheduled",
    createdAt: new Date().toISOString().slice(0, 10),
  };
  writeState({
    ...s,
    consultations: [item, ...s.consultations],
  });
  return item;
}

export function cancelRiskConsultation(id: string): void {
  const s = readState();
  writeState({
    ...s,
    consultations: s.consultations.map((c) =>
      c.id === id ? { ...c, status: "cancelled" } : c,
    ),
  });
}

export function rescheduleRiskConsultation(
  id: string,
  slot: string,
  topic: string,
): void {
  const s = readState();
  writeState({
    ...s,
    consultations: s.consultations.map((c) =>
      c.id === id
        ? { ...c, slot: slot.trim(), topic: topic.trim(), status: "scheduled" }
        : c,
    ),
  });
}

export function submitTaxResidencyForm(input: {
  formType: "W-8BEN" | "W-9";
  legalName: string;
  country: string;
  tinLast4: string;
}): void {
  const s = readState();
  const nowIso = new Date().toISOString();
  const today = nowIso.slice(0, 10);
  const docId = `DOC-TAX-${Date.now().toString().slice(-4)}`;
  writeState({
    ...s,
    taxResidency: {
      formType: input.formType,
      legalName: input.legalName.trim(),
      country: input.country.trim(),
      tinLast4: input.tinLast4.trim().slice(-4),
      signedAt: nowIso,
      status: "signed",
    },
    documents: [
      {
        id: docId,
        kind: "tax",
        title: `Signed ${input.formType} Tax Residency Certificate`,
        subtitle: `E-signed by ${input.legalName.trim()} (${input.country.trim()} · TIN ••••${input.tinLast4.trim().slice(-4)})`,
        issuedAt: today,
        refCode: `${input.formType}-${today.replace(/-/g, "")}`,
      },
      ...s.documents,
    ],
  });
}

export function regenerateRecoveryCodes(): string[] {
  const s = readState();
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const makePart = (len: number) =>
    Array.from({ length: len }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
  const codes = Array.from({ length: 8 }, () => `APX${makePart(1)}-${makePart(4)}`);
  writeState({ ...s, recoveryCodes: codes });
  return codes;
}

export function toggleAnnouncementAcknowledged(announcementId: string): boolean {
  const s = readState();
  const current = s.acknowledgedAnnouncementIds ?? [];
  const exists = current.includes(announcementId);
  const next = exists
    ? current.filter((id) => id !== announcementId)
    : [...current, announcementId];
  writeState({ ...s, acknowledgedAnnouncementIds: next });
  return !exists;
}

export function toggleLearningLesson(lessonId: string): boolean {
  const s = readState();
  const exists = s.learningCompletedIds.includes(lessonId);
  const awarded = s.learningAwardedIds ?? [...s.learningCompletedIds];
  const alreadyAwarded = awarded.includes(lessonId);
  const next = exists
    ? s.learningCompletedIds.filter((id) => id !== lessonId)
    : [...s.learningCompletedIds, lessonId];
  const grantPts = !exists && !alreadyAwarded;
  const nextLedger: LoyaltyLedgerItem[] = grantPts
    ? [
        {
          id: `LP-${Date.now().toString(36).slice(-5).toUpperCase()}`,
          at: new Date().toISOString().slice(0, 10),
          delta: 150,
          reason: `Completed Academy module (${lessonId})`,
        },
        ...(s.loyaltyLedger ?? []),
      ]
    : s.loyaltyLedger ?? [];
  writeState({
    ...s,
    learningCompletedIds: next,
    learningAwardedIds: grantPts ? [...awarded, lessonId] : awarded,
    loyaltyPoints: grantPts ? s.loyaltyPoints + 150 : s.loyaltyPoints,
    loyaltyLedger: nextLedger,
  });
  return !exists;
}

export function issueAcademyCertificate(): TraderDocumentItem {
  const s = readState();
  const existing = s.documents.find((d) => d.refCode.startsWith("ACAD-CERT-"));
  if (existing) return existing;
  const today = new Date().toISOString().slice(0, 10);
  const cert: TraderDocumentItem = {
    id: `DOC-ACAD-${Date.now().toString().slice(-4)}`,
    kind: "certificate",
    title: "Prop Desk Risk & Execution Certification",
    subtitle: `Awarded to ${s.profile.fullName} upon passing all Trading Academy curriculum quizzes`,
    issuedAt: today,
    refCode: `ACAD-CERT-${today.replace(/-/g, "")}`,
  };
  writeState({
    ...s,
    documents: [cert, ...s.documents],
    notifications: [
      {
        id: `NTF-ACAD-${Date.now().toString(36)}`,
        category: "account",
        title: "Academy Certification Issued!",
        body: "Your Prop Desk Risk & Execution Certificate is now archived in Certificates.",
        at: "Just now",
        read: false,
        href: "/certificates",
      },
      ...s.notifications,
    ],
  });
  return cert;
}

export function redeemLoyaltyReward(
  rewardId: string,
  costPoints: number,
  promoCode?: string,
  rewardTitle?: string,
): { ok: true; code?: string } | { ok: false; message: string } {
  const s = readState();
  if (s.loyaltyPoints < costPoints) {
    return {
      ok: false,
      message: `Requires ${costPoints.toLocaleString()} pts (you have ${s.loyaltyPoints.toLocaleString()} pts).`,
    };
  }
  const uniqueCode =
    promoCode ??
    `APEX-${rewardId.slice(0, 4).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
  upsertSharedPromoCoupon({
    code: uniqueCode,
    discountPct: costPoints >= 2000 ? 25 : costPoints >= 1200 ? 15 : 10,
    source: "prop-admin",
    description: rewardTitle ?? `Personal loyalty reward (${rewardId})`,
    active: true,
  });
  const redemption: RewardRedemptionItem = {
    id: `RDM-${Date.now().toString(36).slice(-5).toUpperCase()}`,
    rewardId,
    title: rewardTitle ?? rewardId,
    costPoints,
    code: uniqueCode,
    redeemedAt: new Date().toISOString().slice(0, 10),
    status: "unused",
  };
  const ledgerEntry: LoyaltyLedgerItem = {
    id: `LP-${Date.now().toString(36).slice(-5).toUpperCase()}`,
    at: new Date().toISOString().slice(0, 10),
    delta: -costPoints,
    reason: `Redeemed ${rewardTitle ?? rewardId}`,
    refCode: uniqueCode,
  };
  writeState({
    ...s,
    loyaltyPoints: s.loyaltyPoints - costPoints,
    loyaltyLedger: [ledgerEntry, ...(s.loyaltyLedger ?? [])],
    redeemedRewardIds: [rewardId, ...s.redeemedRewardIds],
    rewardRedemptions: [redemption, ...(s.rewardRedemptions ?? [])],
    notifications: [
      {
        id: `NTF-RWD-${Date.now().toString(36)}`,
        category: "account",
        title: `Loyalty Reward Unlocked: ${uniqueCode}`,
        body: `Redeemed ${costPoints.toLocaleString()} pts for ${rewardTitle ?? rewardId}.`,
        at: "Just now",
        read: false,
        href: `/checkout?promo=${uniqueCode}`,
      },
      ...s.notifications,
    ],
  });
  return { ok: true, code: uniqueCode };
}
