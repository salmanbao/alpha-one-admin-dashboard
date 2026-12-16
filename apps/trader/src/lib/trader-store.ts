"use client";

import { useSyncExternalStore } from "react";
import { clearLifecycleLog, emitLifecycle } from "@pfaas/lifecycle";
import {
  clearCrossAppEvents,
  publishCrossAppEvent,
  resetGlobalIncidentBanners,
} from "@pfaas/platform-core";
import {
  computePositionMetrics,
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

export type TradingPlatformType = "MetaTrader 5" | "cTrader" | "TradeLocker";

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
  createdAt: string;
  status: "working" | "filled" | "cancelled";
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
  type: "bank_wire" | "usdc_trc20" | "usdt_trc20" | "rise" | "wise" | "bitcoin";
  label: string;
  destinationMasked: string;
  currency: string;
  minUsd: number;
  settlementSla: string;
  isDefault: boolean;
  verified: boolean;
}

export interface PayoutRecord {
  id: string;
  accountId: string;
  grossProfitUsd: number;
  traderSharePct: number;
  netPayoutUsd: number;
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
  updatedAt: string;
  messages: Array<{
    id: string;
    sender: "trader" | "agent";
    senderName: string;
    body: string;
    at: string;
  }>;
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
  competitions: CompetitionItem[];
  documents: TraderDocumentItem[];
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
  { symbol: "USDJPY", bid: 153.482, ask: 153.494, spreadPips: 1.2, changePct: -0.34, pipValuePerLot: 6.52, contractSizeUsd: 100_000, session: "Asian / NY", swapLong: 8.6, swapShort: -14.2, sessionOpen: false, sessionWindow: "Tokyo Closed · NY Active" },
  { symbol: "BTCUSD", bid: 96420.0, ask: 96452.0, spreadPips: 32.0, changePct: 2.15, pipValuePerLot: 1, contractSizeUsd: 96_400, session: "24/7 Crypto", swapLong: -24.0, swapShort: -12.0, sessionOpen: true, sessionWindow: "24/7 Live" },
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
          return seedAcc?.breachForensics && !acc.breachForensics
            ? { ...acc, breachForensics: seedAcc.breachForensics }
            : acc;
        }),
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
            ? parsed.quotes.map((q) => {
                const seed = MARKET_WATCH_QUOTES.find((m) => m.symbol === q.symbol) ?? MARKET_WATCH_QUOTES[0];
                return {
                  ...seed,
                  ...q,
                  swapLong: typeof q.swapLong === "number" ? q.swapLong : seed.swapLong,
                  swapShort: typeof q.swapShort === "number" ? q.swapShort : seed.swapShort,
                  sessionOpen: typeof q.sessionOpen === "boolean" ? q.sessionOpen : seed.sessionOpen,
                  sessionWindow: q.sessionWindow ?? seed.sessionWindow,
                };
              })
            : INITIAL_STATE.quotes,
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

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  if (typeof window === "undefined") {
    return () => {
      listeners.delete(cb);
    };
  }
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

export function placeSimulatedOrder(input: {
  accountId: string;
  symbol: string;
  side: "BUY" | "SELL";
  lots: number;
  orderKind: "MARKET" | "LIMIT" | "STOP";
  limitPrice?: number;
  stopLoss: number;
  takeProfit: number;
}): { ok: true; id: string } | { ok: false; message: string } {
  const s = readState();
  const acc = s.accounts.find((a) => a.id === input.accountId);
  if (!acc || acc.status === "breached" || acc.status === "locked") {
    return { ok: false, message: "Selected account cannot accept new orders." };
  }
  const quote =
    s.quotes.find((q) => q.symbol === input.symbol) ??
    s.quotes[0] ??
    MARKET_WATCH_QUOTES[0];
  const price = input.side === "BUY" ? quote.ask : quote.bid;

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
      createdAt: new Date().toISOString(),
      status: "working",
    };
    writeState({ ...s, pendingOrders: [nextOrder, ...s.pendingOrders] });
    return { ok: true, id };
  }

  const id = `POS-${Math.floor(1000 + Math.random() * 9000)}`;
  const comm = Number((-7 * input.lots).toFixed(2));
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

  writeState({
    ...s,
    positions: [nextPos, ...s.positions],
  });
  return { ok: true, id };
}

export function updatePositionStops(
  positionId: string,
  stopLoss: number,
  takeProfit: number,
): void {
  const s = readState();
  writeState({
    ...s,
    positions: s.positions.map((p) =>
      p.id === positionId
        ? { ...p, stopLoss: Number(stopLoss) || 0, takeProfit: Number(takeProfit) || 0 }
        : p,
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

  const pipStep = getSymbolPipStep(pos.symbol);
  const quote = s.quotes.find((q) => q.symbol === pos.symbol) ?? MARKET_WATCH_QUOTES[0];
  const pips = Number(
    (((pos.currentPrice - pos.openPrice) / pipStep) * (pos.side === "BUY" ? 1 : -1)).toFixed(1),
  );
  const realizedNet = Number((pos.unrealizedPnl * ratio).toFixed(2));
  const metrics = computePositionMetrics({
    symbol: pos.symbol,
    side: pos.side,
    lots: closedLots,
    entryPrice: pos.openPrice,
    currentPrice: pos.currentPrice,
    stopLoss: pos.stopLoss,
    takeProfit: pos.takeProfit,
    pipValuePerLot: quote.pipValuePerLot,
    contractSizeUsd: quote.contractSizeUsd,
  });
  const rMultiple =
    metrics.riskUsd > 0
      ? Number((realizedNet / metrics.riskUsd).toFixed(2))
      : realizedNet >= 0
        ? 1.2
        : -0.6;

  const nowIso = new Date().toISOString();
  const closedTrade: ClosedTrade = {
    id: `TRD-${Math.floor(1000 + Math.random() * 9000)}`,
    accountId: pos.accountId,
    symbol: pos.symbol,
    side: pos.side,
    lots: closedLots,
    entryPrice: pos.openPrice,
    exitPrice: pos.currentPrice,
    stopLoss: pos.stopLoss,
    takeProfit: pos.takeProfit,
    pips,
    commissionUsd: Number((pos.commissionUsd * ratio).toFixed(2)),
    swapUsd: Number((pos.swapUsd * ratio).toFixed(2)),
    netPnl: realizedNet,
    rMultiple,
    durationMins: Math.max(4, Math.round((Date.now() - Date.parse(pos.openedAt)) / 60000) % 240 || 35),
    session: "New York",
    setupTag: closeFraction < 1 ? `Partial Take Profit (${Math.round(closeFraction * 100)}%)` : "Web Terminal Execution",
    openedAt: pos.openedAt,
    closedAt: nowIso,
  };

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

  const accounts = s.accounts.map((a) => {
    if (a.id !== pos.accountId) return a;
    const nextBal = Number((a.balance + closedTrade.netPnl).toFixed(2));
    const floatingRemaining = remainingPositions
      .filter((p) => p.accountId === a.id)
      .reduce((sum, p) => sum + p.unrealizedPnl, 0);
    const nextEq = Number((nextBal + floatingRemaining).toFixed(2));
    const series = [...a.equitySeries];
    if (series.length > 0) {
      series[series.length - 1] = {
        ...series[series.length - 1],
        balance: nextBal,
        equity: nextEq,
      };
    }
    return {
      ...a,
      balance: nextBal,
      equity: nextEq,
      highWaterMarkEquity: Math.max(a.highWaterMarkEquity, nextEq),
      equitySeries: series,
    };
  });

  writeState({
    ...s,
    accounts,
    positions: remainingPositions,
    closedTrades: [closedTrade, ...s.closedTrades],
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
  writeState({
    ...s,
    pendingOrders: s.pendingOrders.filter((o) => o.id !== orderId),
    positions: [pos, ...s.positions],
  });
  return pos;
}

export function simulateMarketTick(
  bias: "favorable" | "adverse" | "random" = "random",
): void {
  const s = readState();
  const nextQuotes = s.quotes.map((q) => {
    const pipStep = getSymbolPipStep(q.symbol);
    const decimals = getSymbolDecimals(q.symbol);
    const sign =
      bias === "favorable"
        ? 1
        : bias === "adverse"
          ? -1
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

  const nextPositions = s.positions.map((p) => {
    const q = nextQuotes.find((item) => item.symbol === p.symbol);
    if (!q) return p;
    const acc = s.accounts.find((a) => a.id === p.accountId);
    const mark = p.side === "BUY" ? q.bid : q.ask;
    const metrics = computePositionMetrics({
      symbol: p.symbol,
      side: p.side,
      lots: p.lots,
      entryPrice: p.openPrice,
      currentPrice: mark,
      stopLoss: p.stopLoss,
      takeProfit: p.takeProfit,
      pipValuePerLot: q.pipValuePerLot,
      contractSizeUsd: q.contractSizeUsd,
      leverage: acc?.leverage ?? 100,
      commissionUsd: p.commissionUsd,
      swapUsd: p.swapUsd,
    });
    return {
      ...p,
      currentPrice: mark,
      unrealizedPnl: metrics.unrealizedPnlUsd,
    };
  });

  const nextAccounts = s.accounts.map((a) => {
    if (a.status === "breached" || a.status === "locked") return a;
    const floating = nextPositions
      .filter((p) => p.accountId === a.id)
      .reduce((sum, p) => sum + p.unrealizedPnl, 0);
    const nextEq = Number((a.balance + floating).toFixed(2));
    const series = [...a.equitySeries];
    if (series.length > 0) {
      series[series.length - 1] = {
        ...series[series.length - 1],
        equity: nextEq,
      };
    }
    return {
      ...a,
      equity: nextEq,
      highWaterMarkEquity: Math.max(a.highWaterMarkEquity, nextEq),
      equitySeries: series,
    };
  });

  writeState({
    ...s,
    quotes: nextQuotes,
    positions: nextPositions,
    accounts: nextAccounts,
  });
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
}): WithdrawalMethodItem {
  const s = readState();
  const item: WithdrawalMethodItem = {
    id: `WM-${Date.now().toString().slice(-4)}`,
    type: input.type,
    label: input.label,
    destinationMasked: input.destinationMasked,
    currency: input.currency,
    minUsd: input.type === "bank_wire" ? 500 : 100,
    settlementSla:
      input.type === "usdc_trc20" || input.type === "usdt_trc20"
        ? "1–3 hours"
        : input.type === "rise" || input.type === "wise"
          ? "Same business day"
          : "1–2 business days",
    isDefault: s.withdrawalMethods.length === 0,
    verified: true,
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
      message: `Close all ${openPos.length} open position(s) on ${acc.id} before submitting a payout request.`,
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
  const netPayoutUsd = Number(
    ((input.grossAmountUsd * acc.profitSplitPct) / 100).toFixed(2),
  );
  const payout: PayoutRecord = {
    id: `PAY-${Math.floor(4500 + Math.random() * 5000)}`,
    accountId: acc.id,
    grossProfitUsd: input.grossAmountUsd,
    traderSharePct: acc.profitSplitPct,
    netPayoutUsd,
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
            totalWithdrawnUsd: Number((a.totalWithdrawnUsd + netPayoutUsd).toFixed(2)),
            completedPayouts: a.completedPayouts + 1,
          }
        : a,
    ),
    notifications: [
      {
        id: `NTF-${Date.now()}`,
        category: "payout",
        title: `Payout Request ${payout.id} Submitted ($${netPayoutUsd.toLocaleString()})`,
        body: `Routed to ${method.label}. Risk team automated check queued.`,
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

  writeState({
    ...s,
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

export function claimScalingUpgrade(
  accountId: string,
): { ok: true; newCapitalUsd: number; splitPct: number } | { ok: false; message: string } {
  const s = readState();
  const acc = s.accounts.find((a) => a.id === accountId);
  if (!acc || acc.phase !== "funded") {
    return { ok: false, message: "Scaling upgrades apply to active Funded accounts." };
  }
  const cumRetPct =
    ((acc.equity - acc.startingBalance + acc.totalWithdrawnUsd) / acc.startingBalance) * 100;
  const milestone = resolveScalingMilestone({
    baseCapitalUsd: acc.startingBalance,
    cumulativeReturnPct: Math.max(0, cumRetPct),
    completedPayouts: acc.completedPayouts,
  });

  if (milestone.currentTier.level === 0) {
    return {
      ok: false,
      message: `Complete +${milestone.returnGapPct}% more cumulative profit and ${milestone.payoutsGap} payout(s) to unlock ${milestone.nextTier?.name ?? "next tier"}.`,
    };
  }

  const newCap = milestone.currentCapitalUsd;
  const splitPct = milestone.currentTier.profitSplitPct;
  const delta = Math.max(0, newCap - acc.startingBalance);

  writeState({
    ...s,
    accounts: s.accounts.map((a) =>
      a.id === acc.id
        ? {
            ...a,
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
  const item =
    CHALLENGE_CATALOG.find((c) => c.id === input.challengeId) ??
    CHALLENGE_CATALOG.find((c) => c.popular) ??
    CHALLENGE_CATALOG[0];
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
  body: string;
}): SupportTicketItem {
  const s = readState();
  const ticket: SupportTicketItem = {
    id: `TKT-${Math.floor(3200 + Math.random() * 6000)}`,
    subject: input.subject.trim(),
    category: input.category,
    priority: input.priority,
    status: "open",
    accountId: input.accountId,
    updatedAt: new Date().toISOString().slice(0, 10),
    messages: [
      {
        id: `MSG-${Date.now()}`,
        sender: "trader",
        senderName: s.profile.fullName,
        body: input.body.trim(),
        at: "Just now",
      },
    ],
  };
  writeState({ ...s, tickets: [ticket, ...s.tickets] });
  return ticket;
}

export function replyToSupportTicket(ticketId: string, body: string): void {
  const s = readState();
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
