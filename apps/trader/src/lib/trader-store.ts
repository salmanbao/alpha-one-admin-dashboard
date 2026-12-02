"use client";

import { useSyncExternalStore } from "react";
import { emitLifecycle } from "@pfaas/lifecycle";
import type {
  EconomicEventNotice,
  TraderTradeRecord,
} from "@pfaas/platform-core";

export type AccountPhase =
  | "phase_1"
  | "phase_2"
  | "funded"
  | "provisioning"
  | "breached"
  | "locked";

export type TradingPlatformType = "MetaTrader 5" | "cTrader" | "TradeLocker";

export interface TraderAccount {
  id: string;
  label: string;
  programName: string;
  phase: AccountPhase;
  status: "active" | "passed" | "breached" | "provisioning" | "locked";
  platform: TradingPlatformType;
  server: string;
  loginId: string;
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
  type: "bank_wire" | "usdc_trc20" | "wise" | "bitcoin";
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
  status: "paid" | "processing" | "under_review" | "rejected";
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
  fullName: string;
  country: string;
  documentType: "Passport" | "National ID" | "Driver License";
  documentLast4: string;
  addressVerified: boolean;
  selfieLivenessPassed: boolean;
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
  monthLabel: string;
  prizePoolUsd: number;
  entrants: number;
  status: "live" | "upcoming" | "completed";
  joined: boolean;
  myRank?: number;
  myReturnPct?: number;
  rulesSummary: string;
  prizes: Array<{ place: string; reward: string }>;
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
  twoFactorEnabled: boolean;
  darkMode: boolean;
  notifPrefs: {
    drawdownAlerts: boolean;
    payoutUpdates: boolean;
    highImpactNews: boolean;
    marketingDigest: boolean;
    emailChannel: boolean;
    pushChannel: boolean;
  };
}

export interface TraderStoreState {
  profile: TraderProfileState;
  activeAccountId: string;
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
  { symbol: "EURUSD", bid: 1.08412, ask: 1.08419, spreadPips: 0.7, changePct: 0.24, pipValuePerLot: 10, contractSizeUsd: 100_000, session: "London / NY" },
  { symbol: "GBPUSD", bid: 1.26834, ask: 1.26845, spreadPips: 1.1, changePct: -0.18, pipValuePerLot: 10, contractSizeUsd: 100_000, session: "London / NY" },
  { symbol: "XAUUSD", bid: 2648.40, ask: 2648.72, spreadPips: 3.2, changePct: 0.86, pipValuePerLot: 10, contractSizeUsd: 100_000, session: "Global Metals" },
  { symbol: "NAS100", bid: 20942.5, ask: 20944.0, spreadPips: 1.5, changePct: 1.12, pipValuePerLot: 1, contractSizeUsd: 20_000, session: "New York" },
  { symbol: "US30", bid: 44125.0, ask: 44127.2, spreadPips: 2.2, changePct: 0.45, pipValuePerLot: 1, contractSizeUsd: 44_000, session: "New York" },
  { symbol: "USDJPY", bid: 153.482, ask: 153.494, spreadPips: 1.2, changePct: -0.34, pipValuePerLot: 6.52, contractSizeUsd: 100_000, session: "Asian / NY" },
  { symbol: "BTCUSD", bid: 96420.0, ask: 96452.0, spreadPips: 32.0, changePct: 2.15, pipValuePerLot: 1, contractSizeUsd: 96_400, session: "24/7 Crypto" },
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
    twoFactorEnabled: true,
    darkMode: false,
    notifPrefs: {
      drawdownAlerts: true,
      payoutUpdates: true,
      highImpactNews: true,
      marketingDigest: false,
      emailChannel: true,
      pushChannel: true,
    },
  },
  activeAccountId: "ACC-90210",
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
      createdAt: "2026-09-08",
      equitySeries: [
        { day: "Sep 08", equity: 25_000, balance: 25_000 },
        { day: "Sep 11", equity: 25_420, balance: 25_420 },
        { day: "Sep 14", equity: 24_980, balance: 24_980 },
        { day: "Sep 15", equity: 23_690, balance: 23_690 },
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
      type: "usdc_trc20",
      label: "USDC (TRC-20 Wallet)",
      destinationMasked: "TY7v••••9kL2",
      currency: "USD",
      minUsd: 100,
      settlementSla: "1–3 hours",
      isDefault: true,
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
    fullName: "Alex Rivera",
    country: "United States",
    documentType: "Passport",
    documentLast4: "8492",
    addressVerified: true,
    selfieLivenessPassed: true,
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
      monthLabel: "Dec 1 – Dec 31, 2026",
      prizePoolUsd: 25_000,
      entrants: 1_840,
      status: "live",
      joined: true,
      myRank: 34,
      myReturnPct: 7.42,
      rulesSummary: "5% max daily drawdown · 10% max overall loss · $100K demo equity",
      prizes: [
        { place: "1st Place", reward: "$10,000 Cash + $200K Funded Account" },
        { place: "2nd Place", reward: "$5,000 Cash + $100K Funded Account" },
        { place: "3rd–10th", reward: "$1,000 Cash + $50K Challenge" },
      ],
    },
    {
      id: "cmp-jan-2027",
      title: "New Year Macro Cup",
      monthLabel: "Jan 4 – Jan 31, 2027",
      prizePoolUsd: 35_000,
      entrants: 620,
      status: "upcoming",
      joined: false,
      rulesSummary: "4% max daily drawdown · 8% max loss · Zero EA restrictions",
      prizes: [
        { place: "1st Place", reward: "$15,000 Cash + $200K Prime Account" },
        { place: "2nd–5th", reward: "$3,500 Cash + $100K Challenge" },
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
      cachedState = { ...INITIAL_STATE, ...parsed };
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
  orderKind: "MARKET" | "LIMIT";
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
    MARKET_WATCH_QUOTES.find((q) => q.symbol === input.symbol) ??
    MARKET_WATCH_QUOTES[0];
  const price = input.side === "BUY" ? quote.ask : quote.bid;

  if (input.orderKind === "LIMIT" && input.limitPrice) {
    const id = `ORD-${Math.floor(1000 + Math.random() * 9000)}`;
    const nextOrder: PendingOrder = {
      id,
      accountId: acc.id,
      symbol: quote.symbol,
      orderType: input.side === "BUY" ? "BUY LIMIT" : "SELL LIMIT",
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

export function closeOpenPosition(positionId: string): void {
  const s = readState();
  const pos = s.positions.find((p) => p.id === positionId);
  if (!pos) return;
  const closedTrade: ClosedTrade = {
    id: `TRD-${Math.floor(1000 + Math.random() * 9000)}`,
    accountId: pos.accountId,
    symbol: pos.symbol,
    side: pos.side,
    lots: pos.lots,
    entryPrice: pos.openPrice,
    exitPrice: pos.currentPrice,
    stopLoss: pos.stopLoss,
    takeProfit: pos.takeProfit,
    pips: Number(((pos.currentPrice - pos.openPrice) * (pos.side === "BUY" ? 100 : -100)).toFixed(1)),
    commissionUsd: pos.commissionUsd,
    swapUsd: pos.swapUsd,
    netPnl: Number(pos.unrealizedPnl.toFixed(2)),
    rMultiple: pos.unrealizedPnl >= 0 ? 1.2 : -0.6,
    durationMins: 35,
    session: "New York",
    setupTag: "Web Terminal Execution",
    openedAt: pos.openedAt,
    closedAt: new Date().toISOString(),
  };

  const accounts = s.accounts.map((a) => {
    if (a.id !== pos.accountId) return a;
    const nextBal = Number((a.balance + closedTrade.netPnl).toFixed(2));
    return {
      ...a,
      balance: nextBal,
      equity: nextBal,
      highWaterMarkEquity: Math.max(a.highWaterMarkEquity, nextBal),
    };
  });

  writeState({
    ...s,
    accounts,
    positions: s.positions.filter((p) => p.id !== positionId),
    closedTrades: [closedTrade, ...s.closedTrades],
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
    settlementSla: input.type === "usdc_trc20" ? "1–3 hours" : "1–2 business days",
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
  if (!method) {
    return { ok: false, message: "Select a valid withdrawal method." };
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
    status: "under_review",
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

export function completeChallengePurchase(input: {
  challengeId: string;
  platform: TradingPlatformType;
  paymentMethodLabel: string;
  amountPaidUsd: number;
  discountCode?: string;
}): { purchase: PurchaseRecord; account: TraderAccount } {
  const s = readState();
  const item =
    CHALLENGE_CATALOG.find((c) => c.id === input.challengeId) ??
    CHALLENGE_CATALOG[2];
  const accountId = `ACC-${Math.floor(10000 + Math.random() * 89999)}`;
  const orderNumber = `ORD-2026-${Math.floor(1000 + Math.random() * 8999)}`;
  const phase: AccountPhase =
    item.model === "Instant Funded" ? "funded" : "phase_1";

  const newAccount: TraderAccount = {
    id: accountId,
    label: `$${Math.round(item.accountSizeUsd / 1000)}K ${
      phase === "funded" ? "Instant Funded" : "Phase 1 Evaluation"
    }`,
    programName: item.name,
    phase,
    status: "active",
    platform: input.platform,
    server: `Apex-${input.platform.replace(/\s+/g, "")}-01`,
    loginId: String(Math.floor(10_000_000 + Math.random() * 89_000_000)),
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
    minTradingDays: item.minTradingDays,
    profitSplitPct: item.profitSplitPct,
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
    planName: item.name,
    accountSizeUsd: item.accountSizeUsd,
    platform: input.platform,
    amountPaidUsd: Number(input.amountPaidUsd.toFixed(2)),
    discountCode: input.discountCode,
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
  writeState({ ...s, profile: { ...s.profile, ...patch } });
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

export function joinCompetition(compId: string): void {
  const s = readState();
  writeState({
    ...s,
    competitions: s.competitions.map((c) =>
      c.id === compId
        ? {
            ...c,
            joined: true,
            entrants: c.joined ? c.entrants : c.entrants + 1,
            myRank: c.myRank ?? 412,
            myReturnPct: c.myReturnPct ?? 0,
          }
        : c,
    ),
  });
}
