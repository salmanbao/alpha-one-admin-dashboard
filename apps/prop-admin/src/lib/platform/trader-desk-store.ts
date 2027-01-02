"use client";

/**
 * Prop Firm Admin — Persisted State Store for the 14 Trader-Management Consoles
 * and 5 Role-Tailored Desk Workbenches.
 *
 * Uses localStorage + hydration-safe cached snapshots via `useSyncExternalStore`,
 * bridges cross-app records from `@pfaas/platform-core`, and logs every operator
 * mutation to `recordAudit`.
 */

import { useSyncExternalStore } from "react";
import { recordAudit } from "@/lib/audit";
import {
  readSignedAgreements,
  type MergeCandidateAccount,
} from "@pfaas/platform-core";
import type {
  NearBreachCandidate,
  OutageClaimItem,
  PayoutCycleTrade,
} from "./trader-desk-logic";

/* -------------------------------------------------------------------------- */
/* Store Types                                                                */
/* -------------------------------------------------------------------------- */

export type OverviewDeskRole =
  | "ceo"
  | "risk"
  | "finance"
  | "support"
  | "growth";

export interface PrePayoutAuditCase {
  id: string;
  payoutRef: string;
  traderId: string;
  traderName: string;
  accountId: string;
  programName: string;
  startingBalanceUsd: number;
  profitSplitPct: number;
  requestedAt: string;
  status: "pending_audit" | "clean_pass" | "partial_deduction" | "soft_warning" | "hard_breach";
  deductedTicketIds: string[];
  decisionNote?: string;
  decidedBy?: string;
  decidedAt?: string;
  trades: PayoutCycleTrade[];
}

export interface ExecutionForensicCase {
  id: string;
  disputeRef: string;
  traderId: string;
  traderName: string;
  accountId: string;
  symbol: string;
  side: "BUY" | "SELL";
  lots: number;
  orderType: "STOP_LOSS" | "MARKET_ENTRY" | "TAKE_PROFIT";
  serverCluster: string;
  timestampMsUtc: string;
  requestedPrice: number;
  executedPrice: number;
  lpReferencePrice: number;
  pipSize: number;
  pipValuePerLotUsd: number;
  stoppedOut: boolean;
  status: "open" | "refund_approved" | "position_restored" | "rejected_fair_fill";
  resolutionNote?: string;
  ticks: Array<{ offsetMs: number; bid: number; ask: number; lpMid: number }>;
}

export interface NewsEmbargoEvent {
  id: string;
  title: string;
  currency: string;
  impact: "high" | "medium";
  scheduledUtc: string;
  windowMinutes: 2 | 5;
  enforcement: "auto_deduct" | "hard_breach";
  affectedTiers: string[];
  preNewsLeverageDrop: boolean;
  reducedLeverage: string;
  active: boolean;
}

export interface AccountMergeRequest {
  id: string;
  traderId: string;
  traderName: string;
  traderEmail: string;
  requestedAt: string;
  sources: MergeCandidateAccount[];
  maxAllocationCapUsd: number;
  status: "pending" | "merged" | "rejected";
  mergedAccountId?: string;
  decisionNote?: string;
}

export interface InactivityAccountRecord {
  id: string;
  accountId: string;
  traderId: string;
  traderName: string;
  traderEmail: string;
  programName: string;
  accountSizeUsd: number;
  lastTradeDate: string;
  daysSinceLastTrade: number;
  graceExtensionDays: number;
  graceReason?: string;
  warningSentCount: number;
  status: "monitored" | "warned" | "grace_active" | "breached_archived";
}

export interface BulkFleetBatch {
  id: string;
  actionType: "time_extension" | "free_retry" | "balance_credit" | "group_migration";
  cohortSummary: string;
  affectedCount: number;
  parameterLabel: string;
  requestedBy: string;
  approvedBy?: string;
  status: "awaiting_four_eyes" | "executed" | "rolled_back";
  createdAt: string;
  executedAt?: string;
}

export interface CommercialFulfillmentOrder {
  id: string;
  orderRef: string;
  traderId: string;
  traderName: string;
  accountId: string;
  itemType: "account_reset" | "breach_retry_25off" | "extension_14d" | "split_upgrade_90";
  amountPaidUsd: number;
  paidAt: string;
  bridgeStatus: "synced" | "failed_retry" | "pending_verify";
  bridgeServer: string;
  errorDetail?: string;
}

export interface ShadowSessionLog {
  id: string;
  traderId: string;
  traderName: string;
  operatorName: string;
  startedAt: string;
  reason: string;
}

export interface ContractTaxRecord {
  id: string;
  accountId: string;
  traderId: string;
  traderName: string;
  traderEmail: string;
  country: string;
  contractVersion: string;
  signedAtIso: string;
  ipAddress: string;
  auditHash: string;
  reSignRequired: boolean;
  formType: "W-9" | "W-8BEN" | "W-8BEN-E";
  maskedTin: string;
  tinMatched: boolean;
  ytdPayoutsUsd: number;
  filed1099Status: "pending" | "exported" | "not_applicable";
}

export interface VipTraderProfile {
  id: string;
  traderId: string;
  traderName: string;
  traderEmail: string;
  accountManager: string;
  customSplitPct: number;
  payoutCadence: "biweekly" | "weekly" | "on_demand_48h";
  challengeFeesPaidUsd: number;
  addonFeesPaidUsd: number;
  totalPayoutsUsd: number;
  aBookNetPnlUsd: number;
  nextCheckInDate: string;
  lastRewardSent?: string;
  notes: string;
}

export interface ProgramModelBlueprint {
  id: string;
  name: string;
  modelType: "instant_funding" | "pay_after_pass" | "three_step_bootcamp" | "free_14d_trial";
  accountSizeUsd: number;
  upfrontFeeUsd: number;
  deferredActivationFeeUsd: number;
  drawdownMode: "Static 6%" | "Trailing EOD 8%" | "Intraday Trailing 5%" | "Static 10%";
  profitSplitPct: number;
  monthlyLeadsOrStarts: number;
  passOrConversionRatePct: number;
  expectedPayoutCostPerPassUsd: number;
  conversionNudgeEnabled: boolean;
  published: boolean;
}

export interface SocialProofItem {
  id: string;
  certificateId: string;
  traderAlias: string;
  countryFlag: string;
  payoutAmountUsd: number;
  programName: string;
  paidAt: string;
  discordPublished: boolean;
  tickerPublished: boolean;
  reviewInviteSent: boolean;
  reviewChannel: "Trustpilot" | "Google";
}

export interface TraderDeskState {
  activeDeskRole: OverviewDeskRole;
  prePayoutCases: PrePayoutAuditCase[];
  forensicCases: ExecutionForensicCase[];
  nearBreachWatchlist: NearBreachCandidate[];
  nearBreachPingsSent: Record<string, string>;
  newsEmbargoes: NewsEmbargoEvent[];
  mergeRequests: AccountMergeRequest[];
  inactivityQueue: InactivityAccountRecord[];
  bulkBatches: BulkFleetBatch[];
  fulfillmentOrders: CommercialFulfillmentOrder[];
  outageClaims: OutageClaimItem[];
  shadowLogs: ShadowSessionLog[];
  contractTaxRecords: ContractTaxRecord[];
  vipTraders: VipTraderProfile[];
  programModels: ProgramModelBlueprint[];
  socialProofItems: SocialProofItem[];
}

/* -------------------------------------------------------------------------- */
/* Seed Data                                                                  */
/* -------------------------------------------------------------------------- */

const DEFAULT_STATE: TraderDeskState = {
  activeDeskRole: "ceo",
  prePayoutCases: [
    {
      id: "PPA-8801",
      payoutRef: "PAY-2026-4410",
      traderId: "TR-1001",
      traderName: "Alex Rivera",
      accountId: "ACC-90210",
      programName: "$100K 2-Step Funded",
      startingBalanceUsd: 100_000,
      profitSplitPct: 80,
      requestedAt: "2026-12-17T14:15:00Z",
      status: "pending_audit",
      deductedTicketIds: [],
      trades: [
        {
          ticketId: "TK-90411",
          symbol: "XAUUSD",
          side: "BUY",
          lots: 2.0,
          openTimeUtc: "2026-12-12T13:29:10Z",
          closeTimeUtc: "2026-12-12T13:34:40Z",
          durationSeconds: 330,
          pnlUsd: 1840,
          tradingDay: "2026-12-12",
          secondsFromHighImpactNews: -50,
          marginUsedPct: 18,
        },
        {
          ticketId: "TK-90428",
          symbol: "EURUSD",
          side: "SELL",
          lots: 2.5,
          openTimeUtc: "2026-12-13T09:10:00Z",
          closeTimeUtc: "2026-12-13T11:42:00Z",
          durationSeconds: 9120,
          pnlUsd: 2150,
          tradingDay: "2026-12-13",
          marginUsedPct: 14,
        },
        {
          ticketId: "TK-90462",
          symbol: "NAS100",
          side: "BUY",
          lots: 3.0,
          openTimeUtc: "2026-12-14T15:01:02Z",
          closeTimeUtc: "2026-12-14T15:01:21Z",
          durationSeconds: 19,
          pnlUsd: 790,
          tradingDay: "2026-12-14",
          marginUsedPct: 24,
        },
        {
          ticketId: "TK-90490",
          symbol: "GBPUSD",
          side: "BUY",
          lots: 2.0,
          openTimeUtc: "2026-12-15T08:40:00Z",
          closeTimeUtc: "2026-12-15T12:15:00Z",
          durationSeconds: 12900,
          pnlUsd: 1420,
          tradingDay: "2026-12-15",
          marginUsedPct: 12,
        },
      ],
    },
    {
      id: "PPA-8802",
      payoutRef: "PAY-2026-4418",
      traderId: "TR-1044",
      traderName: "Elena Rostova",
      accountId: "ACC-88412",
      programName: "$200K Prime Funded",
      startingBalanceUsd: 200_000,
      profitSplitPct: 85,
      requestedAt: "2026-12-17T16:05:00Z",
      status: "pending_audit",
      deductedTicketIds: [],
      trades: [
        {
          ticketId: "TK-91002",
          symbol: "US30",
          side: "SELL",
          lots: 4.0,
          prevLots: 1.5,
          openTimeUtc: "2026-12-14T14:30:00Z",
          closeTimeUtc: "2026-12-14T14:55:00Z",
          durationSeconds: 1500,
          pnlUsd: 5400,
          tradingDay: "2026-12-14",
          marginUsedPct: 81,
        },
        {
          ticketId: "TK-91019",
          symbol: "EURUSD",
          side: "BUY",
          lots: 2.0,
          openTimeUtc: "2026-12-15T10:15:00Z",
          closeTimeUtc: "2026-12-15T14:20:00Z",
          durationSeconds: 14700,
          pnlUsd: 1950,
          tradingDay: "2026-12-15",
          marginUsedPct: 11,
        },
        {
          ticketId: "TK-91044",
          symbol: "USDJPY",
          side: "SELL",
          lots: 2.0,
          openTimeUtc: "2026-12-16T07:05:00Z",
          closeTimeUtc: "2026-12-16T09:50:00Z",
          durationSeconds: 9900,
          pnlUsd: 1620,
          tradingDay: "2026-12-16",
          marginUsedPct: 12,
        },
      ],
    },
    {
      id: "PPA-8803",
      payoutRef: "PAY-2026-4425",
      traderId: "TR-1099",
      traderName: "Marcus Vance",
      accountId: "ACC-74209",
      programName: "$100K Instant Pro",
      startingBalanceUsd: 100_000,
      profitSplitPct: 80,
      requestedAt: "2026-12-17T18:20:00Z",
      status: "pending_audit",
      deductedTicketIds: [],
      trades: [
        {
          ticketId: "TK-92101",
          symbol: "EURUSD",
          side: "BUY",
          lots: 1.5,
          openTimeUtc: "2026-12-11T09:00:00Z",
          closeTimeUtc: "2026-12-11T13:15:00Z",
          durationSeconds: 15300,
          pnlUsd: 980,
          tradingDay: "2026-12-11",
          marginUsedPct: 10,
        },
        {
          ticketId: "TK-92114",
          symbol: "GBPUSD",
          side: "SELL",
          lots: 1.5,
          openTimeUtc: "2026-12-12T10:00:00Z",
          closeTimeUtc: "2026-12-12T15:00:00Z",
          durationSeconds: 18000,
          pnlUsd: 1040,
          tradingDay: "2026-12-12",
          marginUsedPct: 10,
        },
        {
          ticketId: "TK-92130",
          symbol: "XAUUSD",
          side: "BUY",
          lots: 1.0,
          openTimeUtc: "2026-12-13T11:20:00Z",
          closeTimeUtc: "2026-12-13T14:40:00Z",
          durationSeconds: 12000,
          pnlUsd: 1120,
          tradingDay: "2026-12-13",
          marginUsedPct: 11,
        },
        {
          ticketId: "TK-92155",
          symbol: "USDJPY",
          side: "BUY",
          lots: 1.5,
          openTimeUtc: "2026-12-15T08:15:00Z",
          closeTimeUtc: "2026-12-15T12:00:00Z",
          durationSeconds: 13500,
          pnlUsd: 960,
          tradingDay: "2026-12-15",
          marginUsedPct: 9,
        },
      ],
    },
  ],
  forensicCases: [
    {
      id: "FOR-501",
      disputeRef: "DISP-2026-991",
      traderId: "TR-1022",
      traderName: "Darius Okafor",
      accountId: "ACC-81204",
      symbol: "XAUUSD",
      side: "BUY",
      lots: 3.0,
      orderType: "STOP_LOSS",
      serverCluster: "MT5-LD4-02",
      timestampMsUtc: "2026-12-17T13:30:00.412Z",
      requestedPrice: 2644.5,
      executedPrice: 2645.18,
      lpReferencePrice: 2644.62,
      pipSize: 0.1,
      pipValuePerLotUsd: 10,
      stoppedOut: true,
      status: "open",
      ticks: [
        { offsetMs: -400, bid: 2644.32, ask: 2644.44, lpMid: 2644.38 },
        { offsetMs: -250, bid: 2644.38, ask: 2644.52, lpMid: 2644.45 },
        { offsetMs: -100, bid: 2644.42, ask: 2644.58, lpMid: 2644.51 },
        { offsetMs: 0, bid: 2644.48, ask: 2645.18, lpMid: 2644.62 },
        { offsetMs: 120, bid: 2644.52, ask: 2644.72, lpMid: 2644.60 },
        { offsetMs: 280, bid: 2644.46, ask: 2644.62, lpMid: 2644.54 },
        { offsetMs: 450, bid: 2644.40, ask: 2644.54, lpMid: 2644.47 },
      ],
    },
    {
      id: "FOR-502",
      disputeRef: "DISP-2026-994",
      traderId: "TR-1071",
      traderName: "Sofia Lindqvist",
      accountId: "ACC-93112",
      symbol: "EURUSD",
      side: "SELL",
      lots: 5.0,
      orderType: "MARKET_ENTRY",
      serverCluster: "cTrader-NY4-01",
      timestampMsUtc: "2026-12-17T14:00:01.108Z",
      requestedPrice: 1.0542,
      executedPrice: 1.05408,
      lpReferencePrice: 1.05414,
      pipSize: 0.0001,
      pipValuePerLotUsd: 10,
      stoppedOut: false,
      status: "open",
      ticks: [
        { offsetMs: -300, bid: 1.05422, ask: 1.05426, lpMid: 1.05424 },
        { offsetMs: -150, bid: 1.05419, ask: 1.05424, lpMid: 1.05421 },
        { offsetMs: 0, bid: 1.05408, ask: 1.05418, lpMid: 1.05414 },
        { offsetMs: 150, bid: 1.05412, ask: 1.05419, lpMid: 1.05415 },
        { offsetMs: 300, bid: 1.05415, ask: 1.05421, lpMid: 1.05418 },
      ],
    },
  ],
  nearBreachWatchlist: [
    {
      accountId: "ACC-90418",
      traderName: "Liam Patel",
      accountSizeUsd: 200_000,
      dailyLossUsedPct: 4.62,
      dailyLossLimitPct: 5.0,
      maxDdUsedPct: 7.4,
      maxDdLimitPct: 10.0,
      floatingPnlUsd: -9240,
      routingMode: "B-Book",
      flattenOnly: false,
    },
    {
      accountId: "ACC-88710",
      traderName: "Hannah Meyer",
      accountSizeUsd: 100_000,
      dailyLossUsedPct: 4.35,
      dailyLossLimitPct: 5.0,
      maxDdUsedPct: 9.45,
      maxDdLimitPct: 10.0,
      floatingPnlUsd: -4350,
      routingMode: "B-Book",
      flattenOnly: false,
    },
    {
      accountId: "ACC-79124",
      traderName: "Kenji Takahashi",
      accountSizeUsd: 150_000,
      dailyLossUsedPct: 4.1,
      dailyLossLimitPct: 5.0,
      maxDdUsedPct: 8.95,
      maxDdLimitPct: 10.0,
      floatingPnlUsd: -6150,
      routingMode: "A-Book",
      flattenOnly: false,
    },
    {
      accountId: "ACC-91205",
      traderName: "Claire Beaumont",
      accountSizeUsd: 50_000,
      dailyLossUsedPct: 3.85,
      dailyLossLimitPct: 5.0,
      maxDdUsedPct: 6.2,
      maxDdLimitPct: 10.0,
      floatingPnlUsd: -1925,
      routingMode: "B-Book",
      flattenOnly: false,
    },
  ],
  nearBreachPingsSent: {},
  newsEmbargoes: [
    {
      id: "NEWS-01",
      title: "US Core CPI (MoM & YoY)",
      currency: "USD",
      impact: "high",
      scheduledUtc: "2026-12-18T13:30:00Z",
      windowMinutes: 2,
      enforcement: "auto_deduct",
      affectedTiers: ["2-Step Funded", "Instant Funding"],
      preNewsLeverageDrop: true,
      reducedLeverage: "1:30",
      active: true,
    },
    {
      id: "NEWS-02",
      title: "FOMC Rate Decision & Powell Press Conference",
      currency: "USD",
      impact: "high",
      scheduledUtc: "2026-12-18T19:00:00Z",
      windowMinutes: 5,
      enforcement: "hard_breach",
      affectedTiers: ["2-Step Funded", "1-Step Funded", "Instant Funding"],
      preNewsLeverageDrop: true,
      reducedLeverage: "1:20",
      active: true,
    },
    {
      id: "NEWS-03",
      title: "ECB Monetary Policy Statement",
      currency: "EUR",
      impact: "high",
      scheduledUtc: "2026-12-19T13:15:00Z",
      windowMinutes: 2,
      enforcement: "auto_deduct",
      affectedTiers: ["2-Step Funded"],
      preNewsLeverageDrop: false,
      reducedLeverage: "1:50",
      active: true,
    },
    {
      id: "NEWS-04",
      title: "US Non-Farm Payrolls (NFP)",
      currency: "USD",
      impact: "high",
      scheduledUtc: "2026-12-20T13:30:00Z",
      windowMinutes: 5,
      enforcement: "auto_deduct",
      affectedTiers: ["All Funded Tiers"],
      preNewsLeverageDrop: true,
      reducedLeverage: "1:30",
      active: true,
    },
  ],
  mergeRequests: [
    {
      id: "MRG-2026-01",
      traderId: "TR-1001",
      traderName: "Alex Rivera",
      traderEmail: "alex.rivera@apexmarkets.io",
      requestedAt: "2026-12-17T11:20:00Z",
      maxAllocationCapUsd: 400_000,
      status: "pending",
      sources: [
        {
          id: "ACC-90210",
          programName: "2-Step Standard Funded",
          phase: "funded",
          status: "active",
          startingBalance: 100_000,
          openPositionCount: 0,
        },
        {
          id: "ACC-90288",
          programName: "2-Step Standard Funded",
          phase: "funded",
          status: "active",
          startingBalance: 100_000,
          openPositionCount: 0,
        },
      ],
    },
    {
      id: "MRG-2026-02",
      traderId: "TR-1044",
      traderName: "Elena Rostova",
      traderEmail: "elena.r@propdesk.co",
      requestedAt: "2026-12-17T15:40:00Z",
      maxAllocationCapUsd: 400_000,
      status: "pending",
      sources: [
        {
          id: "ACC-88412",
          programName: "Prime Funded",
          phase: "funded",
          status: "active",
          startingBalance: 200_000,
          openPositionCount: 1,
        },
        {
          id: "ACC-88450",
          programName: "Prime Funded",
          phase: "funded",
          status: "active",
          startingBalance: 250_000,
          openPositionCount: 0,
        },
      ],
    },
  ],
  inactivityQueue: [
    {
      id: "INA-01",
      accountId: "ACC-71022",
      traderId: "TR-1120",
      traderName: "Mateo Silva",
      traderEmail: "mateo.silva@fxmail.com",
      programName: "$100K 2-Step Funded",
      accountSizeUsd: 100_000,
      lastTradeDate: "2026-11-17",
      daysSinceLastTrade: 31,
      graceExtensionDays: 0,
      warningSentCount: 3,
      status: "warned",
    },
    {
      id: "INA-02",
      accountId: "ACC-74811",
      traderId: "TR-1188",
      traderName: "Priya Nair",
      traderEmail: "priya.nair@quant.in",
      programName: "$50K 1-Step Evaluation",
      accountSizeUsd: 50_000,
      lastTradeDate: "2026-11-19",
      daysSinceLastTrade: 29,
      graceExtensionDays: 0,
      warningSentCount: 2,
      status: "warned",
    },
    {
      id: "INA-03",
      accountId: "ACC-80115",
      traderId: "TR-1204",
      traderName: "Lucas Weber",
      traderEmail: "l.weber@alpine.ch",
      programName: "$200K Prime Funded",
      accountSizeUsd: 200_000,
      lastTradeDate: "2026-11-21",
      daysSinceLastTrade: 27,
      graceExtensionDays: 0,
      warningSentCount: 1,
      status: "monitored",
    },
    {
      id: "INA-04",
      accountId: "ACC-82904",
      traderId: "TR-1231",
      traderName: "Nadia Al-Mansoor",
      traderEmail: "nadia@gulftrading.ae",
      programName: "$100K Instant Pro",
      accountSizeUsd: 100_000,
      lastTradeDate: "2026-11-26",
      daysSinceLastTrade: 22,
      graceExtensionDays: 0,
      warningSentCount: 1,
      status: "monitored",
    },
  ],
  bulkBatches: [
    {
      id: "BLK-2026-14",
      actionType: "time_extension",
      cohortSummary: "MT5-LD4-02 · All Active Phase-1 ($100K)",
      affectedCount: 142,
      parameterLabel: "+14 Calendar Days (Holiday Buffer)",
      requestedBy: "Sarah Chen (Head of Ops)",
      approvedBy: "David Thorne (CRO)",
      status: "executed",
      createdAt: "2026-12-16T09:10:00Z",
      executedAt: "2026-12-16T09:18:00Z",
    },
    {
      id: "BLK-2026-15",
      actionType: "group_migration",
      cohortSummary: "cTrader-NY4-01 · EU Funded Cohort",
      affectedCount: 38,
      parameterLabel: "Migrate group -> EU-Funded-ZeroComm-V2",
      requestedBy: "Sarah Chen (Head of Ops)",
      status: "awaiting_four_eyes",
      createdAt: "2026-12-17T17:45:00Z",
    },
  ],
  fulfillmentOrders: [
    {
      id: "FUL-301",
      orderRef: "ORD-99102",
      traderId: "TR-1001",
      traderName: "Alex Rivera",
      accountId: "ACC-90210",
      itemType: "split_upgrade_90",
      amountPaidUsd: 129,
      paidAt: "2026-12-17T16:10:00Z",
      bridgeStatus: "synced",
      bridgeServer: "MT5-LD4-01",
    },
    {
      id: "FUL-302",
      orderRef: "ORD-99118",
      traderId: "TR-1071",
      traderName: "Sofia Lindqvist",
      accountId: "ACC-93112",
      itemType: "account_reset",
      amountPaidUsd: 199,
      paidAt: "2026-12-17T17:22:00Z",
      bridgeStatus: "failed_retry",
      bridgeServer: "MT5-LD4-02",
      errorDetail: "MT5 Manager timeout during balance zeroing (ERR_RET_TIMEOUT)",
    },
    {
      id: "FUL-303",
      orderRef: "ORD-99131",
      traderId: "TR-1120",
      traderName: "Mateo Silva",
      accountId: "ACC-71022",
      itemType: "breach_retry_25off",
      amountPaidUsd: 374,
      paidAt: "2026-12-17T18:05:00Z",
      bridgeStatus: "pending_verify",
      bridgeServer: "cTrader-NY4-01",
    },
    {
      id: "FUL-304",
      orderRef: "ORD-99144",
      traderId: "TR-1204",
      traderName: "Lucas Weber",
      accountId: "ACC-80115",
      itemType: "extension_14d",
      amountPaidUsd: 79,
      paidAt: "2026-12-17T18:40:00Z",
      bridgeStatus: "synced",
      bridgeServer: "MatchTrader-EU-01",
    },
  ],
  outageClaims: [
    {
      claimId: "CLM-7001",
      accountId: "ACC-90418",
      traderName: "Liam Patel",
      serverCluster: "MT5-LD4-02",
      fillTimestampIso: "2026-12-17T14:12:30Z",
      claimedLossUsd: 1480,
      breachTriggered: true,
      status: "pending",
    },
    {
      claimId: "CLM-7002",
      accountId: "ACC-88710",
      traderName: "Hannah Meyer",
      serverCluster: "MT5-LD4-02",
      fillTimestampIso: "2026-12-17T14:29:15Z",
      claimedLossUsd: 920,
      breachTriggered: false,
      status: "pending",
    },
    {
      claimId: "CLM-7003",
      accountId: "ACC-79124",
      traderName: "Kenji Takahashi",
      serverCluster: "MT5-LD4-02",
      fillTimestampIso: "2026-12-17T14:41:02Z",
      claimedLossUsd: 2150,
      breachTriggered: true,
      status: "pending",
    },
    {
      claimId: "CLM-7004",
      accountId: "ACC-91205",
      traderName: "Claire Beaumont",
      serverCluster: "cTrader-NY4-01",
      fillTimestampIso: "2026-12-17T16:10:00Z",
      claimedLossUsd: 410,
      breachTriggered: false,
      status: "pending",
    },
  ],
  shadowLogs: [
    {
      id: "SHD-101",
      traderId: "TR-1001",
      traderName: "Alex Rivera",
      operatorName: "Maya Lin (Tier-2 Support)",
      startedAt: "2026-12-17T15:10:00Z",
      reason: "Verified payout eligibility banner & consistency progress bar",
    },
  ],
  contractTaxRecords: [
    {
      id: "CTX-01",
      accountId: "ACC-90210",
      traderId: "TR-1001",
      traderName: "Alex Rivera",
      traderEmail: "alex.rivera@apexmarkets.io",
      country: "United States",
      contractVersion: "v4.2-ICA-2026",
      signedAtIso: "2026-08-14T10:22:00Z",
      ipAddress: "104.28.42.119",
      auditHash: "9f84a2c7e1b04d6f89c3b71a4e5d209c8a1b7c3f2e6d4a90b1c8e7f3a2d15640",
      reSignRequired: false,
      formType: "W-9",
      maskedTin: "*****4821",
      tinMatched: true,
      ytdPayoutsUsd: 28_400,
      filed1099Status: "pending",
    },
    {
      id: "CTX-02",
      accountId: "ACC-88412",
      traderId: "TR-1044",
      traderName: "Elena Rostova",
      traderEmail: "elena.r@propdesk.co",
      country: "United Kingdom",
      contractVersion: "v4.1-ICA-2025",
      signedAtIso: "2023-11-28T09:10:00Z",
      ipAddress: "82.132.210.44",
      auditHash: "4c10e8a9b7d21f5e30a4c98b6d2e117f9c4b2a8e5d1f30c6b9a2e4d8f1c03729",
      reSignRequired: true,
      formType: "W-8BEN",
      maskedTin: "******9044",
      tinMatched: true,
      ytdPayoutsUsd: 41_900,
      filed1099Status: "not_applicable",
    },
    {
      id: "CTX-03",
      accountId: "ACC-74209",
      traderId: "TR-1099",
      traderName: "Marcus Vance",
      traderEmail: "m.vance@quantflow.io",
      country: "United States",
      contractVersion: "v4.2-ICA-2026",
      signedAtIso: "2026-03-04T14:50:00Z",
      ipAddress: "172.58.111.18",
      auditHash: "7a22d1f8c4e90b3a65d1e84f2c9a07b3e5d2c1f8a4b690d3e7c2f5a1b8e49201",
      reSignRequired: false,
      formType: "W-9",
      maskedTin: "*****9102",
      tinMatched: false,
      ytdPayoutsUsd: 16_250,
      filed1099Status: "pending",
    },
  ],
  vipTraders: [
    {
      id: "VIP-01",
      traderId: "TR-1099",
      traderName: "Marcus Vance",
      traderEmail: "m.vance@quantflow.io",
      accountManager: "Julian Vance (VIP Desk Lead)",
      customSplitPct: 95,
      payoutCadence: "weekly",
      challengeFeesPaidUsd: 14_800,
      addonFeesPaidUsd: 2_400,
      totalPayoutsUsd: 64_200,
      aBookNetPnlUsd: 78_500,
      nextCheckInDate: "2026-12-22",
      lastRewardSent: "Custom Matte-Black Funded Plaque + Dubai Summit Pass",
      notes: "Consistent NY-session FX swing trader; 100% A-Book hedged at LMAX LD4.",
    },
    {
      id: "VIP-02",
      traderId: "TR-1044",
      traderName: "Elena Rostova",
      traderEmail: "elena.r@propdesk.co",
      accountManager: "Julian Vance (VIP Desk Lead)",
      customSplitPct: 90,
      payoutCadence: "weekly",
      challengeFeesPaidUsd: 9_600,
      addonFeesPaidUsd: 1_850,
      totalPayoutsUsd: 41_900,
      aBookNetPnlUsd: 48_100,
      nextCheckInDate: "2026-12-24",
      lastRewardSent: "VIP Hoodie Box + Priority Wire Lane",
      notes: "Active Discord ambassador; eligible for $400K merged allocation.",
    },
    {
      id: "VIP-03",
      traderId: "TR-1001",
      traderName: "Alex Rivera",
      traderEmail: "alex.rivera@apexmarkets.io",
      accountManager: "Rachel Kim (Senior AM)",
      customSplitPct: 85,
      payoutCadence: "on_demand_48h",
      challengeFeesPaidUsd: 6_900,
      addonFeesPaidUsd: 920,
      totalPayoutsUsd: 28_400,
      aBookNetPnlUsd: 31_200,
      nextCheckInDate: "2026-12-27",
      notes: "High referral velocity (18 funded referrals in Q4).",
    },
  ],
  programModels: [
    {
      id: "PM-01",
      name: "$50K Instant Funded Direct",
      modelType: "instant_funding",
      accountSizeUsd: 50_000,
      upfrontFeeUsd: 1299,
      deferredActivationFeeUsd: 0,
      drawdownMode: "Trailing EOD 8%",
      profitSplitPct: 75,
      monthlyLeadsOrStarts: 180,
      passOrConversionRatePct: 24,
      expectedPayoutCostPerPassUsd: 1900,
      conversionNudgeEnabled: false,
      published: true,
    },
    {
      id: "PM-02",
      name: "$100K Pay-After-You-Pass Eval",
      modelType: "pay_after_pass",
      accountSizeUsd: 100_000,
      upfrontFeeUsd: 49,
      deferredActivationFeeUsd: 499,
      drawdownMode: "Static 10%",
      profitSplitPct: 80,
      monthlyLeadsOrStarts: 950,
      passOrConversionRatePct: 16,
      expectedPayoutCostPerPassUsd: 620,
      conversionNudgeEnabled: true,
      published: true,
    },
    {
      id: "PM-03",
      name: "$100K 3-Step Low-Cost Bootcamp",
      modelType: "three_step_bootcamp",
      accountSizeUsd: 100_000,
      upfrontFeeUsd: 119,
      deferredActivationFeeUsd: 215,
      drawdownMode: "Static 6%",
      profitSplitPct: 80,
      monthlyLeadsOrStarts: 620,
      passOrConversionRatePct: 11,
      expectedPayoutCostPerPassUsd: 780,
      conversionNudgeEnabled: true,
      published: true,
    },
    {
      id: "PM-04",
      name: "Free 14-Day Demo Trial Funnel",
      modelType: "free_14d_trial",
      accountSizeUsd: 50_000,
      upfrontFeeUsd: 0,
      deferredActivationFeeUsd: 299,
      drawdownMode: "Intraday Trailing 5%",
      profitSplitPct: 80,
      monthlyLeadsOrStarts: 2400,
      passOrConversionRatePct: 9.5,
      expectedPayoutCostPerPassUsd: 140,
      conversionNudgeEnabled: true,
      published: true,
    },
  ],
  socialProofItems: [
    {
      id: "SP-01",
      certificateId: "CERT-PAY-94012",
      traderAlias: "M. Vance (USA)",
      countryFlag: "US",
      payoutAmountUsd: 14_820,
      programName: "$200K Prime Funded",
      paidAt: "2026-12-17T12:40:00Z",
      discordPublished: true,
      tickerPublished: true,
      reviewInviteSent: true,
      reviewChannel: "Trustpilot",
    },
    {
      id: "SP-02",
      certificateId: "CERT-PAY-94018",
      traderAlias: "E. Rostova (UK)",
      countryFlag: "GB",
      payoutAmountUsd: 8_940,
      programName: "$200K Prime Funded",
      paidAt: "2026-12-17T15:10:00Z",
      discordPublished: false,
      tickerPublished: false,
      reviewInviteSent: false,
      reviewChannel: "Trustpilot",
    },
    {
      id: "SP-03",
      certificateId: "CERT-PAY-94025",
      traderAlias: "A. Rivera (USA)",
      countryFlag: "US",
      payoutAmountUsd: 5_260,
      programName: "$100K 2-Step Funded",
      paidAt: "2026-12-17T17:55:00Z",
      discordPublished: false,
      tickerPublished: false,
      reviewInviteSent: false,
      reviewChannel: "Google",
    },
  ],
};

/* -------------------------------------------------------------------------- */
/* Hydration-Safe Store Engine                                                */
/* -------------------------------------------------------------------------- */

const STORAGE_KEY = "pfaas:prop-admin:trader-desk:v1";
const listeners = new Set<() => void>();
let cachedState: TraderDeskState = DEFAULT_STATE;
let hydrated = false;

function hydrateOnce(): void {
  if (hydrated || typeof window === "undefined") return;
  hydrated = true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<TraderDeskState>;
      cachedState = { ...DEFAULT_STATE, ...parsed };
    }
    // Bridge any newly signed agreements from Trader Portal (/funded-agreement)
    const liveSigned = readSignedAgreements();
    const existingAccountIds = new Set(cachedState.contractTaxRecords.map((r) => r.accountId));
    const bridged: ContractTaxRecord[] = [];
    for (const rec of Object.values(liveSigned)) {
      if (!existingAccountIds.has(rec.accountId)) {
        bridged.push({
          id: `CTX-LIVE-${rec.accountId}`,
          accountId: rec.accountId,
          traderId: rec.accountId,
          traderName: rec.signerFullName,
          traderEmail: rec.signerEmail,
          country: rec.taxCountry,
          contractVersion: rec.contractVersion,
          signedAtIso: rec.signedAt,
          ipAddress: rec.ipAddress,
          auditHash: rec.auditHash,
          reSignRequired: false,
          formType: rec.taxFormType,
          maskedTin: rec.taxTinMasked,
          tinMatched: true,
          ytdPayoutsUsd: 0,
          filed1099Status: rec.taxFormType === "W-9" ? "pending" : "not_applicable",
        });
      }
    }
    if (bridged.length > 0) {
      cachedState = {
        ...cachedState,
        contractTaxRecords: [...bridged, ...cachedState.contractTaxRecords],
      };
    }
  } catch {
    cachedState = DEFAULT_STATE;
  }
}

function updateState(updater: (prev: TraderDeskState) => TraderDeskState): void {
  hydrateOnce();
  cachedState = updater(cachedState);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cachedState));
    } catch {
      // ignore storage quota errors
    }
  }
  listeners.forEach((fn) => fn());
}

function subscribe(fn: () => void): () => void {
  hydrateOnce();
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function getSnapshot(): TraderDeskState {
  hydrateOnce();
  return cachedState;
}

function getServerSnapshot(): TraderDeskState {
  return DEFAULT_STATE;
}

export function useTraderDeskStore(): TraderDeskState {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/* -------------------------------------------------------------------------- */
/* Cross-App Read: Platform Admin Market Calendar Broadcast                   */
/* -------------------------------------------------------------------------- */

export interface PlatformCalendarBroadcast {
  id: string;
  title: string;
  currency: string;
  scheduledUtc: string;
  source: string;
}

export function readPlatformMarketCalendarBroadcasts(): PlatformCalendarBroadcast[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem("pfaas:shared:market-calendar");
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Array<Record<string, unknown>>;
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, 8).map((item, idx) => ({
      id: String(item.id ?? `PLAT-CAL-${idx}`),
      title: String(item.title ?? item.name ?? "Platform Market Holiday / Embargo"),
      currency: String(item.currency ?? item.market ?? "GLOBAL"),
      scheduledUtc: String(item.date ?? item.scheduledUtc ?? "2026-12-25T00:00:00Z"),
      source: "Platform Super Admin Broadcast",
    }));
  } catch {
    return [];
  }
}

/* -------------------------------------------------------------------------- */
/* Store Actions                                                              */
/* -------------------------------------------------------------------------- */

export function setOverviewDeskRole(role: OverviewDeskRole): void {
  updateState((s) => ({ ...s, activeDeskRole: role }));
}

export function togglePrePayoutTicketDeduction(caseId: string, ticketId: string): void {
  updateState((s) => ({
    ...s,
    prePayoutCases: s.prePayoutCases.map((c) => {
      if (c.id !== caseId) return c;
      const exists = c.deductedTicketIds.includes(ticketId);
      return {
        ...c,
        deductedTicketIds: exists
          ? c.deductedTicketIds.filter((id) => id !== ticketId)
          : [...c.deductedTicketIds, ticketId],
      };
    }),
  }));
}

export function setPrePayoutDeductedTickets(caseId: string, ticketIds: string[]): void {
  const uniqueIds = [...new Set(ticketIds)];
  updateState((s) => ({
    ...s,
    prePayoutCases: s.prePayoutCases.map((c) =>
      c.id === caseId ? { ...c, deductedTicketIds: uniqueIds } : c,
    ),
  }));
}

export function reopenPrePayoutAudit(
  caseId: string,
  reason: string,
  actor: string,
): void {
  const trimmed = reason.trim() || "Reopened for supplemental forensic review.";
  updateState((s) => ({
    ...s,
    prePayoutCases: s.prePayoutCases.map((c) =>
      c.id === caseId
        ? {
            ...c,
            status: "pending_audit",
            decisionNote: trimmed,
            decidedBy: undefined,
            decidedAt: undefined,
          }
        : c,
    ),
  }));
  recordAudit({
    action: "Pre-Payout Audit -> reopened",
    entity: "payout",
    entityId: caseId,
    summary: trimmed,
    severity: "warning",
    module: "risk",
    actor,
  });
}

export function decidePrePayoutAudit(
  caseId: string,
  outcome: PrePayoutAuditCase["status"],
  note: string,
  actor: string,
): void {
  updateState((s) => ({
    ...s,
    prePayoutCases: s.prePayoutCases.map((c) =>
      c.id === caseId
        ? {
            ...c,
            status: outcome,
            decisionNote: note,
            decidedBy: actor,
            decidedAt: new Date().toISOString(),
          }
        : c,
    ),
  }));
  recordAudit({
    action: `Pre-Payout Audit -> ${outcome.replace(/_/g, " ")}`,
    entity: "payout",
    entityId: caseId,
    summary: note || `Completed pre-payout behavior audit (${outcome}).`,
    severity: outcome === "hard_breach" ? "critical" : outcome === "partial_deduction" ? "warning" : "info",
  });
}

export function resolveForensicCase(
  caseId: string,
  status: ExecutionForensicCase["status"],
  note: string,
): void {
  updateState((s) => ({
    ...s,
    forensicCases: s.forensicCases.map((c) =>
      c.id === caseId ? { ...c, status, resolutionNote: note } : c,
    ),
  }));
  recordAudit({
    action: `Execution Forensics -> ${status.replace(/_/g, " ")}`,
    entity: "risk",
    entityId: caseId,
    summary: note,
    severity: status === "position_restored" ? "warning" : "info",
  });
}

export function reopenForensicCase(
  caseId: string,
  reason: string,
  actor: string,
): void {
  const trimmed = reason.trim() || "Reopened for supplemental tick-level verification.";
  updateState((s) => ({
    ...s,
    forensicCases: s.forensicCases.map((c) =>
      c.id === caseId ? { ...c, status: "open", resolutionNote: trimmed } : c,
    ),
  }));
  recordAudit({
    action: "Execution Forensics -> reopened",
    entity: "risk",
    entityId: caseId,
    summary: trimmed,
    severity: "warning",
    module: "risk",
    actor,
  });
}

export function sendNearBreachPing(accountId: string, channel: string): void {
  const ts = new Date().toISOString();
  updateState((s) => ({
    ...s,
    nearBreachPingsSent: { ...s.nearBreachPingsSent, [accountId]: `${channel} @ ${ts}` },
  }));
  recordAudit({
    action: "Sent Near-Breach Drawdown Ping",
    entity: "risk",
    entityId: accountId,
    summary: `Dispatched urgent drawdown alert via ${channel}.`,
    severity: "warning",
  });
}

export function toggleNearBreachFlattenOnly(accountId: string): void {
  let nextVal = false;
  updateState((s) => ({
    ...s,
    nearBreachWatchlist: s.nearBreachWatchlist.map((c) => {
      if (c.accountId !== accountId) return c;
      nextVal = !c.flattenOnly;
      return { ...c, flattenOnly: nextVal };
    }),
  }));
  recordAudit({
    action: nextVal ? "Armed Flatten-Only Restriction" : "Cleared Flatten-Only Restriction",
    entity: "risk",
    entityId: accountId,
    summary: nextVal
      ? "Account restricted to closing existing positions only."
      : "Normal order entry restored on account.",
    severity: nextVal ? "critical" : "info",
  });
}

export function toggleNearBreachRouting(accountId: string): void {
  let nextMode: "A-Book" | "B-Book" = "A-Book";
  updateState((s) => ({
    ...s,
    nearBreachWatchlist: s.nearBreachWatchlist.map((c) => {
      if (c.accountId !== accountId) return c;
      nextMode = c.routingMode === "A-Book" ? "B-Book" : "A-Book";
      return { ...c, routingMode: nextMode };
    }),
  }));
  recordAudit({
    action: `Shifted Account Routing -> ${nextMode}`,
    entity: "risk",
    entityId: accountId,
    summary: `Moved live order flow to ${nextMode} execution book.`,
    severity: "warning",
  });
}

export function setNearBreachFlattenOnlyState(
  accountIds: string[],
  flattenOnly: boolean,
  actor: string,
): void {
  const idSet = new Set(accountIds);
  if (idSet.size === 0) return;
  updateState((s) => ({
    ...s,
    nearBreachWatchlist: s.nearBreachWatchlist.map((c) =>
      idSet.has(c.accountId) ? { ...c, flattenOnly } : c,
    ),
  }));
  recordAudit({
    action: flattenOnly
      ? "Bulk Armed Flatten-Only Restriction"
      : "Bulk Cleared Flatten-Only Restriction",
    entity: "risk",
    entityId: [...idSet].join(","),
    summary: `${flattenOnly ? "Armed" : "Cleared"} Flatten-Only across ${idSet.size} account(s).`,
    severity: flattenOnly ? "warning" : "info",
    module: "risk",
    actor,
  });
}

export function setNearBreachRoutingState(
  accountIds: string[],
  routingMode: "A-Book" | "B-Book",
  actor: string,
): void {
  const idSet = new Set(accountIds);
  if (idSet.size === 0) return;
  updateState((s) => ({
    ...s,
    nearBreachWatchlist: s.nearBreachWatchlist.map((c) =>
      idSet.has(c.accountId) ? { ...c, routingMode } : c,
    ),
  }));
  recordAudit({
    action: `Bulk Shifted Account Routing -> ${routingMode}`,
    entity: "risk",
    entityId: [...idSet].join(","),
    summary: `Moved ${idSet.size} account(s) to ${routingMode} execution book.`,
    severity: "warning",
    module: "risk",
    actor,
  });
}

export function forceFlattenNearBreachAccount(
  accountId: string,
  reason: string,
  actor: string,
): void {
  const trimmed = reason.trim() || "Emergency close-all executed from Near-Breach Radar.";
  updateState((s) => ({
    ...s,
    nearBreachWatchlist: s.nearBreachWatchlist.map((c) =>
      c.accountId === accountId
        ? { ...c, flattenOnly: true, floatingPnlUsd: 0 }
        : c,
    ),
  }));
  recordAudit({
    action: "Emergency Force-Flatten Executed",
    entity: "risk",
    entityId: accountId,
    summary: trimmed,
    severity: "critical",
    module: "risk",
    actor,
  });
}

export function updateNewsEmbargo(
  id: string,
  patch: Partial<NewsEmbargoEvent>,
): void {
  updateState((s) => ({
    ...s,
    newsEmbargoes: s.newsEmbargoes.map((e) => (e.id === id ? { ...e, ...patch } : e)),
  }));
  recordAudit({
    action: "Updated News Embargo Control",
    entity: "risk",
    entityId: id,
    summary: `Updated embargo configuration (${JSON.stringify(patch)}).`,
    severity: "info",
  });
}

export function addNewsEmbargo(evt: Omit<NewsEmbargoEvent, "id">): void {
  const id = `NEWS-${Date.now().toString(36).toUpperCase().slice(-4)}`;
  updateState((s) => ({
    ...s,
    newsEmbargoes: [{ ...evt, id }, ...s.newsEmbargoes],
  }));
  recordAudit({
    action: "Scheduled News Embargo Window",
    entity: "risk",
    entityId: id,
    summary: `${evt.title} (${evt.currency}) · ±${evt.windowMinutes}m · ${evt.enforcement}`,
    severity: "info",
  });
}

export function deleteNewsEmbargo(id: string, actor: string): void {
  updateState((s) => ({
    ...s,
    newsEmbargoes: s.newsEmbargoes.filter((e) => e.id !== id),
  }));
  recordAudit({
    action: "Deleted News Embargo Window",
    entity: "risk",
    entityId: id,
    summary: `Removed scheduled embargo ${id}.`,
    severity: "warning",
    module: "risk",
    actor,
  });
}

export function setNewsEmbargoesActive(
  ids: string[],
  active: boolean,
  actor: string,
): void {
  const idSet = new Set(ids);
  if (idSet.size === 0) return;
  updateState((s) => ({
    ...s,
    newsEmbargoes: s.newsEmbargoes.map((e) =>
      idSet.has(e.id) ? { ...e, active } : e,
    ),
  }));
  recordAudit({
    action: active ? "Bulk Armed News Embargoes" : "Bulk Disarmed News Embargoes",
    entity: "risk",
    entityId: [...idSet].join(","),
    summary: `${active ? "Armed" : "Disarmed"} ${idSet.size} embargo event(s).`,
    severity: active ? "info" : "warning",
    module: "risk",
    actor,
  });
}

export function createAccountMergeRequest(
  input: Omit<AccountMergeRequest, "id" | "requestedAt" | "status">,
): AccountMergeRequest {
  const request: AccountMergeRequest = {
    ...input,
    id: `MRG-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`,
    requestedAt: new Date().toISOString(),
    status: "pending",
  };
  updateState((s) => ({
    ...s,
    mergeRequests: [request, ...s.mergeRequests],
  }));
  recordAudit({
    action: "Created Account Merge Request",
    entity: "account",
    entityId: request.id,
    summary: `Queued merge for ${request.traderName}: ${request.sources.map((a) => a.id).join(" + ")}`,
    severity: "info",
  });
  return request;
}

export function refreshMergeSourceFlatCheck(
  requestId: string,
  accountId: string,
): void {
  updateState((s) => ({
    ...s,
    mergeRequests: s.mergeRequests.map((m) =>
      m.id === requestId
        ? {
            ...m,
            sources: m.sources.map((src) =>
              src.id === accountId ? { ...src, openPositionCount: 0 } : src,
            ),
          }
        : m,
    ),
  }));
  recordAudit({
    action: "Re-polled Bridge Flat Check",
    entity: "account",
    entityId: accountId,
    summary: `Verified 0 open positions on ${accountId} for merge request ${requestId}`,
    severity: "info",
  });
}

export function decideAccountMerge(
  id: string,
  status: "merged" | "rejected",
  note: string,
): void {
  const mergedAccountId =
    status === "merged" ? `ACC-MRG-${Date.now().toString().slice(-5)}` : undefined;
  updateState((s) => ({
    ...s,
    mergeRequests: s.mergeRequests.map((m) =>
      m.id === id ? { ...m, status, decisionNote: note, mergedAccountId } : m,
    ),
  }));
  recordAudit({
    action: status === "merged" ? "Approved Funded Account Merge" : "Rejected Account Merge",
    entity: "account",
    entityId: id,
    summary: mergedAccountId ? `Created combined funded login ${mergedAccountId}. ${note}` : note,
    severity: "info",
  });
}

export function grantInactivityGraceDays(
  id: string,
  days: number,
  reason: string,
): void {
  const safeDays = Math.max(1, Math.round(days));
  updateState((s) => ({
    ...s,
    inactivityQueue: s.inactivityQueue.map((item) =>
      item.id === id
        ? {
            ...item,
            graceExtensionDays: item.graceExtensionDays + safeDays,
            graceReason: reason,
            status: "grace_active",
          }
        : item,
    ),
  }));
  recordAudit({
    action: `Inactivity Sweeper -> grant grace +${safeDays}d`,
    entity: "account",
    entityId: id,
    summary: reason,
    severity: "info",
  });
}

export function reinstateArchivedInactivityAccount(
  id: string,
  graceDays: number,
  reason: string,
): void {
  const safeDays = Math.max(0, Math.round(graceDays));
  updateState((s) => ({
    ...s,
    inactivityQueue: s.inactivityQueue.map((item) =>
      item.id === id
        ? {
            ...item,
            graceExtensionDays: item.graceExtensionDays + safeDays,
            graceReason: `Reinstated: ${reason}`,
            status: "grace_active",
          }
        : item,
    ),
  }));
  recordAudit({
    action: "Reinstated archived dormant account",
    entity: "account",
    entityId: id,
    summary: `Reinstated with +${safeDays}d grace — ${reason}`,
    severity: "warning",
  });
}

export function actOnInactivityAccount(
  id: string,
  action: "send_warning" | "grant_grace_7d" | "breach_archive",
  reason?: string,
): void {
  updateState((s) => ({
    ...s,
    inactivityQueue: s.inactivityQueue.map((item) => {
      if (item.id !== id) return item;
      if (action === "send_warning") {
        return { ...item, warningSentCount: item.warningSentCount + 1, status: "warned" };
      }
      if (action === "grant_grace_7d") {
        return {
          ...item,
          graceExtensionDays: item.graceExtensionDays + 7,
          graceReason: reason ?? "Medical / Holiday Exemption",
          status: "grace_active",
        };
      }
      return { ...item, status: "breached_archived" };
    }),
  }));
  recordAudit({
    action: `Inactivity Sweeper -> ${action.replace(/_/g, " ")}`,
    entity: "account",
    entityId: id,
    summary: reason ?? `Executed ${action} from 30-day inactivity sweeper.`,
    severity: action === "breach_archive" ? "warning" : "info",
  });
}

export function queueBulkFleetBatch(
  batch: Omit<BulkFleetBatch, "id" | "status" | "createdAt">,
): void {
  const id = `BLK-${Date.now().toString(36).toUpperCase().slice(-5)}`;
  updateState((s) => ({
    ...s,
    bulkBatches: [
      { ...batch, id, status: "awaiting_four_eyes", createdAt: new Date().toISOString() },
      ...s.bulkBatches,
    ],
  }));
  recordAudit({
    action: "Queued Bulk Fleet Operation (4-Eyes Pending)",
    entity: "account",
    entityId: id,
    summary: `${batch.actionType}: ${batch.affectedCount} accounts · ${batch.parameterLabel}`,
    severity: "warning",
  });
}

export function transitionBulkFleetBatch(
  id: string,
  nextStatus: "executed" | "rolled_back",
  approver: string,
): void {
  updateState((s) => ({
    ...s,
    bulkBatches: s.bulkBatches.map((b) =>
      b.id === id
        ? {
            ...b,
            status: nextStatus,
            approvedBy: nextStatus === "executed" ? approver : b.approvedBy,
            executedAt: nextStatus === "executed" ? new Date().toISOString() : b.executedAt,
          }
        : b,
    ),
  }));
  recordAudit({
    action: nextStatus === "executed" ? "Approved & Executed Bulk Batch" : "Rolled Back Bulk Batch",
    entity: "account",
    entityId: id,
    summary: `Operator ${approver} transitioned batch ${id} to ${nextStatus}.`,
    severity: nextStatus === "rolled_back" ? "critical" : "warning",
  });
}

export function retryFulfillmentBridgeSync(id: string): void {
  updateState((s) => ({
    ...s,
    fulfillmentOrders: s.fulfillmentOrders.map((o) =>
      o.id === id ? { ...o, bridgeStatus: "synced", errorDetail: undefined } : o,
    ),
  }));
  recordAudit({
    action: "Verified & Synced Commercial Fulfillment Order",
    entity: "order",
    entityId: id,
    summary: "Bridge reset/add-on entitlement verified on broker server.",
    severity: "info",
  });
}

export function bulkCompensateOutageClaims(
  claimIds: string[],
  mode: "credited" | "reversed",
  note: string,
): void {
  const idSet = new Set(claimIds);
  updateState((s) => ({
    ...s,
    outageClaims: s.outageClaims.map((c) =>
      idSet.has(c.claimId) ? { ...c, status: mode } : c,
    ),
  }));
  recordAudit({
    action: `Bulk Outage Compensation (${mode})`,
    entity: "support",
    entityId: claimIds.join(","),
    summary: `Applied ${mode} to ${claimIds.length} outage claim(s). ${note}`,
    severity: "warning",
  });
}

export function logShadowSession(
  traderId: string,
  traderName: string,
  operatorName: string,
  reason: string,
): void {
  const entry: ShadowSessionLog = {
    id: `SHD-${Date.now().toString(36).toUpperCase().slice(-4)}`,
    traderId,
    traderName,
    operatorName,
    startedAt: new Date().toISOString(),
    reason,
  };
  updateState((s) => ({ ...s, shadowLogs: [entry, ...s.shadowLogs] }));
  recordAudit({
    action: "Opened Read-Only Trader Shadow Session",
    entity: "trader",
    entityId: traderId,
    summary: `${operatorName} shadowed ${traderName} (mutations blocked). Reason: ${reason}`,
    severity: "info",
  });
}

export function triggerContractReSign(id: string): void {
  updateState((s) => ({
    ...s,
    contractTaxRecords: s.contractTaxRecords.map((r) =>
      r.id === id ? { ...r, reSignRequired: true } : r,
    ),
  }));
  recordAudit({
    action: "Triggered Mandatory Contract Re-Signature",
    entity: "compliance",
    entityId: id,
    summary: "Locked payouts until trader e-signs updated ICA T&C revision.",
    severity: "warning",
  });
}

export function mark1099BatchExported(ids: string[]): void {
  const idSet = new Set(ids);
  updateState((s) => ({
    ...s,
    contractTaxRecords: s.contractTaxRecords.map((r) =>
      idSet.has(r.id) ? { ...r, filed1099Status: "exported" } : r,
    ),
  }));
  recordAudit({
    action: "Exported Annual 1099-NEC Tax Filing Batch",
    entity: "compliance",
    entityId: `1099-BATCH-${ids.length}`,
    summary: `Marked ${ids.length} US W-9 funded trader record(s) as exported for IRS 1099-NEC filing.`,
    severity: "info",
  });
}

export function updateVipTrader(
  id: string,
  patch: Partial<VipTraderProfile>,
): void {
  updateState((s) => ({
    ...s,
    vipTraders: s.vipTraders.map((v) => (v.id === id ? { ...v, ...patch } : v)),
  }));
  recordAudit({
    action: "Updated VIP Trader Override / Retention Plan",
    entity: "crm",
    entityId: id,
    summary: `Applied VIP desk update (${Object.keys(patch).join(", ")}).`,
    severity: "info",
  });
}

export function upsertProgramModel(model: ProgramModelBlueprint): void {
  updateState((s) => {
    const exists = s.programModels.some((m) => m.id === model.id);
    return {
      ...s,
      programModels: exists
        ? s.programModels.map((m) => (m.id === model.id ? model : m))
        : [model, ...s.programModels],
    };
  });
  recordAudit({
    action: "Saved Program Funnel Blueprint",
    entity: "challenge",
    entityId: model.id,
    summary: `${model.name} (${model.modelType}) · Upfront $${model.upfrontFeeUsd} / Deferred $${model.deferredActivationFeeUsd}`,
    severity: "info",
  });
}

export function publishSocialProof(
  id: string,
  channel: "discord" | "ticker" | "review_invite",
): void {
  updateState((s) => ({
    ...s,
    socialProofItems: s.socialProofItems.map((item) => {
      if (item.id !== id) return item;
      if (channel === "discord") return { ...item, discordPublished: true };
      if (channel === "ticker") return { ...item, tickerPublished: true };
      return { ...item, reviewInviteSent: true };
    }),
  }));
  recordAudit({
    action: `Published Verified Payout Proof (${channel})`,
    entity: "marketing",
    entityId: id,
    summary: `Dispatched verified payout social proof to ${channel}.`,
    severity: "info",
  });
}
