/**
 * Pure domain logic for the Prop Firm Admin Closed Positions Desk
 * (`?view=closed-positions` and `?view=closed-position-detail`).
 *
 * Covers:
 * - Deterministic tenant-scoped closed trade ledger generation linked to real
 *   tenant TradingAccounts, plus seamless ingestion of live force-closed
 *   positions from `trading-positions-ops` (`PositionOpsSnapshot.closed`).
 * - Full execution economics: Gross P&L, Commission, Swap, Net P&L,
 *   Payout-Eligible P&L (after audited profit deductions / voids / slippage
 *   credits), realized R-Multiple, slippage (pips & USD), execution latency,
 *   hold duration, and close reason taxonomy.
 * - Institutional prop-firm post-trade compliance signals:
 *   - `tick-scalp` (< 120s hold duration)
 *   - `news-violation` (opened/closed inside +/-5m high-impact CPI/NFP/FOMC window)
 *   - `consistency-breach` (single trading day > 35% of account total net profit)
 *   - `martingale-recovery` (lot size >= 1.8x immediately after prior loss)
 *   - `cross-hedge` (opposing closed pair on same symbol across accounts)
 *   - `weekend-hold` (held across weekend market gap when prohibited)
 *   - `high-slippage` (negative slippage > 1.5 pips or latency > 250ms)
 * - Desk aggregate KPIs (Realized Net P&L, Payout-Eligible P&L, Total Deducted,
 *   Profit Factor, Expectancy, Win Rate, Avg Hold Duration, Avg Slippage,
 *   Violation & Dispute counts).
 * - Symbol Realized Performance & Slippage Matrix (`computeSymbolClosedPerformance`).
 * - Account Payout Readiness & Consistency Audit (`computeAccountPayoutAudits`).
 * - Strict input validators for profit deduction, compliance status updates,
 *   and execution slippage disputes.
 */

import type { Position, TradingAccount } from "@/lib/platform/mock-data";
import {
  priceDecimalsForSymbol,
  type ExecutionBook,
  type PositionOpsSnapshot,
} from "./position-desk-logic";

export type CloseReasonCode =
  | "Take Profit"
  | "Stop Loss"
  | "Manual"
  | "Daily DD Stop-Out"
  | "Margin Stop-Out"
  | "Desk Force-Close"
  | "Weekend Auto-Flatten";

export type ComplianceStatus =
  | "pending"
  | "approved"
  | "deducted"
  | "voided"
  | "under-review";

export type ComplianceSignalCode =
  | "tick-scalp"
  | "news-violation"
  | "consistency-breach"
  | "martingale-recovery"
  | "cross-hedge"
  | "weekend-hold"
  | "high-slippage";

export type ClosedCohortTab =
  | "all"
  | "violations"
  | "tick-scalp"
  | "news"
  | "desk-stopout"
  | "deducted-void"
  | "disputed";

export type ClosedSortKey =
  | "closed-desc"
  | "closed-asc"
  | "pnl-desc"
  | "pnl-asc"
  | "eligible-desc"
  | "duration-asc"
  | "slippage-desc"
  | "violations-desc";

export interface ComplianceSignal {
  code: ComplianceSignalCode;
  label: string;
  severity: "critical" | "warning";
  detail: string;
}

export interface ClosedTradeDeduction {
  amountUsd: number;
  ruleClause: string;
  reason: string;
  actor: string;
  appliedAt: string;
}

export interface ClosedTradeDispute {
  id: string;
  status: "open" | "resolved" | "rejected";
  category: "slippage" | "requote" | "feed-spike" | "stop-out";
  claimedUsd: number;
  creditedUsd: number;
  summary: string;
  resolutionNote?: string;
  openedAt: string;
  resolvedAt?: string;
  actor: string;
}

export interface ClosedTradeAuditEntry {
  id: string;
  tradeId: string;
  action:
    | "deduct"
    | "status"
    | "dispute-open"
    | "dispute-resolve"
    | "bulk-compliance"
    | "tag"
    | "force-close";
  summary: string;
  actor: string;
  at: string;
}

export interface ClosedPositionOpsSnapshot {
  statusOverrides: Record<
    string,
    {
      status: ComplianceStatus;
      reason: string;
      actor: string;
      updatedAt: string;
    }
  >;
  deductions: Record<string, ClosedTradeDeduction>;
  disputes: Record<string, ClosedTradeDispute>;
  tags: Record<string, string[]>;
  auditTrail: Record<string, ClosedTradeAuditEntry[]>;
}

export interface BaseClosedTrade {
  id: string;
  tenantId: string;
  accountId: string;
  login: string;
  traderId: string;
  traderName: string;
  accountPhase: TradingAccount["phase"] | "funded";
  accountSize: number;
  platform: TradingAccount["platform"] | "MT5";
  symbol: string;
  side: "buy" | "sell";
  volume: number;
  entryPrice: number;
  requestedClosePrice: number;
  closePrice: number;
  stopLoss?: number;
  takeProfit?: number;
  openedAt: string;
  closedAt: string;
  holdSeconds: number;
  closeReason: CloseReasonCode;
  grossPnl: number;
  commission: number;
  swap: number;
  executionBook: ExecutionBook;
  latencyMs: number;
  openOrderId: string;
  closeOrderId: string;
  newsEventLabel?: string;
  weekendGapHeld?: boolean;
  source: "historical" | "live-force-close";
  forceCloseNote?: string;
  forceCloseActor?: string;
}

export interface EnrichedClosedPosition extends BaseClosedTrade {
  /** Gross P&L + Commission + Swap (commission & swap are <= 0) */
  netPnl: number;
  /** Applied profit deduction (always >= 0) */
  deductedUsd: number;
  /** Approved slippage credit (always >= 0) */
  slippageCreditUsd: number;
  /** Final payout-eligible P&L: 0 if voided, else netPnl - deductedUsd + slippageCreditUsd */
  eligiblePnl: number;
  /** Slippage in pips (negative = adverse slippage, positive = price improvement) */
  slippagePips: number;
  /** Slippage monetary impact in USD (negative = adverse leakage) */
  slippageUsd: number;
  /** Realized risk-reward R-multiple based on initial stop distance (or fallback risk unit) */
  rMultiple: number | null;
  /** Trading day key (YYYY-MM-DD UTC) used for consistency calculations */
  tradingDay: string;
  /** Compliance status after operator overrides / deductions */
  complianceStatus: ComplianceStatus;
  /** Auto-detected prop-firm compliance signals */
  signals: ComplianceSignal[];
  /** Highest severity among active signals */
  riskTier: "critical" | "elevated" | "clean";
  /** Active deduction record if applied */
  deduction?: ClosedTradeDeduction;
  /** Active or resolved execution dispute if present */
  dispute?: ClosedTradeDispute;
  /** Operator-applied custom tags */
  tags: string[];
  /** Chronological audit trail entries for this trade */
  auditTrail: ClosedTradeAuditEntry[];
}

export interface ClosedDeskMetrics {
  totalClosed: number;
  winCount: number;
  lossCount: number;
  winRatePct: number;
  grossProfit: number;
  grossLoss: number;
  realizedNetPnl: number;
  eligibleNetPnl: number;
  totalDeductedUsd: number;
  totalSlippageCreditUsd: number;
  totalFeesUsd: number;
  profitFactor: number | null;
  expectancyUsd: number;
  avgHoldSeconds: number;
  avgSlippagePips: number;
  avgLatencyMs: number;
  violationCount: number;
  criticalViolationCount: number;
  tickScalpCount: number;
  newsViolationCount: number;
  deskOrStopOutCount: number;
  deductedOrVoidCount: number;
  openDisputeCount: number;
  disputedCount: number;
  approvedCount: number;
  liveForceClosedCount: number;
}

export interface SymbolClosedPerformanceRow {
  symbol: string;
  trades: number;
  wins: number;
  winRatePct: number;
  totalLots: number;
  grossPnl: number;
  netPnl: number;
  eligiblePnl: number;
  avgSlippagePips: number;
  avgLatencyMs: number;
  violationCount: number;
}

export type PayoutReadinessStatus = "Ready" | "Deduction Needed" | "Hold / Review";

export interface AccountPayoutAuditRow {
  accountId: string;
  login: string;
  traderId: string;
  traderName: string;
  phase: string;
  accountSize: number;
  closedCount: number;
  winRatePct: number;
  realizedNetPnl: number;
  deductedUsd: number;
  eligibleNetPnl: number;
  bestDayPnl: number;
  bestDaySharePct: number;
  consistencyBreached: boolean;
  violationCount: number;
  unresolvedViolationCount: number;
  openDisputes: number;
  readiness: PayoutReadinessStatus;
}

export const COMPLIANCE_RULE_CLAUSES = [
  "Section 4.2 — Tick-Scalping / Minimum Hold Time (< 120s)",
  "Section 4.5 — High-Impact Macro News Window (±5 min)",
  "Section 5.1 — Consistency Rule / Best-Day Profit Cap (35%)",
  "Section 4.8 — Cross-Account Opposite Hedging / Copy Ring",
  "Section 4.6 — Prohibited Martingale / Grid Lot Escalation",
  "Section 4.9 — Prohibited Weekend Market Hold",
  "Section 6.1 — Execution / Feed Arbitrage Soft-Breach Adjustment",
] as const;

export const EMPTY_CLOSED_OPS: ClosedPositionOpsSnapshot = {
  statusOverrides: {},
  deductions: {},
  disputes: {},
  tags: {},
  auditTrail: {},
};

const PIP_SIZE_BY_SYMBOL: Record<string, number> = {
  EURUSD: 0.0001,
  GBPUSD: 0.0001,
  AUDUSD: 0.0001,
  USDCAD: 0.0001,
  USDJPY: 0.01,
  GBPJPY: 0.01,
  XAUUSD: 0.1,
  NAS100: 1.0,
  US30: 1.0,
  SPX500: 0.5,
  BTCUSD: 10.0,
};

const PIP_VALUE_PER_LOT: Record<string, number> = {
  EURUSD: 10,
  GBPUSD: 10,
  AUDUSD: 10,
  USDCAD: 7.4,
  USDJPY: 6.5,
  GBPJPY: 6.5,
  XAUUSD: 10,
  NAS100: 10,
  US30: 5,
  SPX500: 5,
  BTCUSD: 10,
};

export function pipSizeForSymbol(symbol: string): number {
  return PIP_SIZE_BY_SYMBOL[symbol.toUpperCase()] ?? 0.0001;
}

export function pipValuePerLotForSymbol(symbol: string): number {
  return PIP_VALUE_PER_LOT[symbol.toUpperCase()] ?? 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function roundBySymbol(value: number, symbol: string): number {
  const decimals = priceDecimalsForSymbol(symbol);
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

interface HistoricalTradeTemplate {
  symbol: string;
  side: "buy" | "sell";
  volume: number;
  entryPrice: number;
  movePips: number; // signed in direction of trade (>0 = profit)
  slippagePips: number; // negative = adverse slippage
  slPips: number;
  tpPips: number;
  holdSeconds: number;
  daysAgo: number;
  hourUtc: number;
  closeReason: CloseReasonCode;
  book: ExecutionBook;
  latencyMs: number;
  newsEventLabel?: string;
  weekendGapHeld?: boolean;
  accountIdx: number;
}

const HISTORICAL_TEMPLATES: readonly HistoricalTradeTemplate[] = [
  // 0: Clean profitable XAUUSD swing trade (TP hit)
  { symbol: "XAUUSD", side: "buy", volume: 2.0, entryPrice: 2318.4, movePips: 195, slippagePips: -0.4, slPips: 75, tpPips: 195, holdSeconds: 14820, daysAgo: 0, hourUtc: 14, closeReason: "Take Profit", book: "A-Book", latencyMs: 42, accountIdx: 0 },
  // 1: Tick-scalp violation (38s hold, +$1,420) on NAS100
  { symbol: "NAS100", side: "buy", volume: 3.0, entryPrice: 18422.0, movePips: 48, slippagePips: -0.6, slPips: 35, tpPips: 60, holdSeconds: 38, daysAgo: 0, hourUtc: 13, closeReason: "Manual", book: "B-Book", latencyMs: 310, accountIdx: 1 },
  // 2: High-impact CPI News window violation + high slippage on EURUSD
  { symbol: "EURUSD", side: "sell", volume: 5.0, entryPrice: 1.0874, movePips: 46, slippagePips: -2.4, slPips: 20, tpPips: 50, holdSeconds: 295, daysAgo: 0, hourUtc: 12, closeReason: "Take Profit", book: "Hybrid", latencyMs: 285, newsEventLabel: "US CPI Core YoY (+1m 42s)", accountIdx: 2 },
  // 3: Cross-account hedge pair A (Account 3 buys GBPUSD right when Account 4 sells GBPUSD)
  { symbol: "GBPUSD", side: "buy", volume: 4.0, entryPrice: 1.2692, movePips: 34, slippagePips: -0.5, slPips: 25, tpPips: 40, holdSeconds: 1860, daysAgo: 1, hourUtc: 15, closeReason: "Manual", book: "B-Book", latencyMs: 68, accountIdx: 3 },
  // 4: Cross-account hedge pair B (Account 4 sells GBPUSD in overlapping window)
  { symbol: "GBPUSD", side: "sell", volume: 4.0, entryPrice: 1.2694, movePips: -32, slippagePips: -0.4, slPips: 32, tpPips: 35, holdSeconds: 1845, daysAgo: 1, hourUtc: 15, closeReason: "Stop Loss", book: "B-Book", latencyMs: 74, accountIdx: 4 },
  // 5: Daily DD Stop-Out on US30
  { symbol: "US30", side: "buy", volume: 2.5, entryPrice: 39480.0, movePips: -145, slippagePips: -2.2, slPips: 110, tpPips: 220, holdSeconds: 5400, daysAgo: 1, hourUtc: 16, closeReason: "Daily DD Stop-Out", book: "Hybrid", latencyMs: 192, accountIdx: 5 },
  // 6: Martingale sequence trade 1 (loss at 1.0 lot on USDJPY, Account 1)
  { symbol: "USDJPY", side: "sell", volume: 1.0, entryPrice: 156.42, movePips: -42, slippagePips: -0.3, slPips: 42, tpPips: 84, holdSeconds: 3120, daysAgo: 2, hourUtc: 9, closeReason: "Stop Loss", book: "B-Book", latencyMs: 55, accountIdx: 1 },
  // 7: Martingale sequence trade 2 (doubled 2.5 lots right after loss on USDJPY, Account 1)
  { symbol: "USDJPY", side: "sell", volume: 2.5, entryPrice: 156.86, movePips: 58, slippagePips: -0.5, slPips: 35, tpPips: 60, holdSeconds: 2640, daysAgo: 2, hourUtc: 10, closeReason: "Take Profit", book: "B-Book", latencyMs: 61, accountIdx: 1 },
  // 8: Consistency-breaching outsized single-day win on XAUUSD (Account 2)
  { symbol: "XAUUSD", side: "buy", volume: 3.5, entryPrice: 2302.1, movePips: 215, slippagePips: 0.3, slPips: 80, tpPips: 215, holdSeconds: 21400, daysAgo: 2, hourUtc: 17, closeReason: "Take Profit", book: "A-Book", latencyMs: 39, accountIdx: 2 },
  // 9: Weekend hold violation (Account 0 held BTCUSD/XAUUSD over Friday close)
  { symbol: "XAUUSD", side: "sell", volume: 1.5, entryPrice: 2344.8, movePips: 84, slippagePips: -1.8, slPips: 60, tpPips: 120, holdSeconds: 187200, daysAgo: 3, hourUtc: 22, closeReason: "Weekend Auto-Flatten", book: "Hybrid", latencyMs: 148, weekendGapHeld: true, accountIdx: 0 },
  // 10: Clean losing SL trade on EURUSD (Account 0)
  { symbol: "EURUSD", side: "buy", volume: 2.0, entryPrice: 1.0845, movePips: -22, slippagePips: -0.2, slPips: 22, tpPips: 66, holdSeconds: 7600, daysAgo: 3, hourUtc: 11, closeReason: "Stop Loss", book: "A-Book", latencyMs: 38, accountIdx: 0 },
  // 11: Clean profitable trade on GBPJPY (Account 6)
  { symbol: "GBPJPY", side: "sell", volume: 2.0, entryPrice: 196.75, movePips: 96, slippagePips: 0.2, slPips: 48, tpPips: 96, holdSeconds: 12400, daysAgo: 3, hourUtc: 14, closeReason: "Take Profit", book: "A-Book", latencyMs: 44, accountIdx: 6 },
  // 12: Tick-scalp #2 (74s hold on XAUUSD, Account 6)
  { symbol: "XAUUSD", side: "buy", volume: 2.5, entryPrice: 2329.5, movePips: 42, slippagePips: -0.9, slPips: 30, tpPips: 50, holdSeconds: 74, daysAgo: 4, hourUtc: 13, closeReason: "Manual", book: "B-Book", latencyMs: 265, accountIdx: 6 },
  // 13: NFP News window violation on NAS100 (Account 3)
  { symbol: "NAS100", side: "sell", volume: 2.0, entryPrice: 18510.0, movePips: 64, slippagePips: -3.1, slPips: 40, tpPips: 70, holdSeconds: 410, daysAgo: 4, hourUtc: 13, closeReason: "Take Profit", book: "Hybrid", latencyMs: 340, newsEventLabel: "US Non-Farm Payrolls (-0m 55s)", accountIdx: 3 },
  // 14: Margin Stop-Out on BTCUSD (Account 7)
  { symbol: "BTCUSD", side: "buy", volume: 1.5, entryPrice: 67840.0, movePips: -148, slippagePips: -2.6, slPips: 120, tpPips: 250, holdSeconds: 9800, daysAgo: 4, hourUtc: 20, closeReason: "Margin Stop-Out", book: "B-Book", latencyMs: 218, accountIdx: 7 },
  // 15: Clean swing winner on EURUSD (Account 4)
  { symbol: "EURUSD", side: "buy", volume: 3.0, entryPrice: 1.0812, movePips: 41, slippagePips: 0.1, slPips: 20, tpPips: 41, holdSeconds: 16200, daysAgo: 5, hourUtc: 15, closeReason: "Take Profit", book: "A-Book", latencyMs: 36, accountIdx: 4 },
  // 16: Clean manual exit on AUDUSD (Account 5)
  { symbol: "AUDUSD", side: "sell", volume: 3.0, entryPrice: 0.6648, movePips: 28, slippagePips: -0.2, slPips: 25, tpPips: 45, holdSeconds: 11200, daysAgo: 5, hourUtc: 8, closeReason: "Manual", book: "A-Book", latencyMs: 49, accountIdx: 5 },
  // 17: Desk Force-Close historical record on US30 (Account 7)
  { symbol: "US30", side: "sell", volume: 2.0, entryPrice: 39220.0, movePips: -65, slippagePips: -1.1, slPips: 90, tpPips: 180, holdSeconds: 4320, daysAgo: 6, hourUtc: 19, closeReason: "Desk Force-Close", book: "Hybrid", latencyMs: 115, forceCloseNote: "Pre-FOMC risk desk exposure cap", accountIdx: 7 } as HistoricalTradeTemplate & { forceCloseNote?: string },
  // 18: Clean winner on SPX500 (Account 0)
  { symbol: "SPX500", side: "buy", volume: 4.0, entryPrice: 5288.5, movePips: 48, slippagePips: 0.2, slPips: 24, tpPips: 48, holdSeconds: 18900, daysAgo: 6, hourUtc: 18, closeReason: "Take Profit", book: "A-Book", latencyMs: 41, accountIdx: 0 },
  // 19: Clean small win on EURUSD (Account 2, adds baseline days for consistency ratio)
  { symbol: "EURUSD", side: "buy", volume: 1.5, entryPrice: 1.0830, movePips: 24, slippagePips: 0.0, slPips: 18, tpPips: 36, holdSeconds: 9400, daysAgo: 7, hourUtc: 10, closeReason: "Manual", book: "A-Book", latencyMs: 45, accountIdx: 2 },
];

/**
 * Deterministically builds tenant-scoped historical closed trades linked to
 * actual tenant TradingAccounts, plus converts any live force-closed open
 * positions from `PositionOpsSnapshot.closed` into live closed trade records.
 */
export function buildBaseClosedTrades(
  tenantId: string,
  accounts: readonly TradingAccount[],
  openPositions: readonly Position[],
  openOps?: PositionOpsSnapshot,
  referenceNowIso = "2026-05-22T16:30:00.000Z",
): BaseClosedTrade[] {
  const refMs = Date.parse(referenceNowIso);
  const effectiveAccounts: TradingAccount[] =
    accounts.length > 0
      ? [...accounts]
      : [
          {
            id: `${tenantId}-acc-fallback`,
            tenantId,
            traderId: `${tenantId}-tr-fallback`,
            traderName: "Elena Althaus",
            login: "MT5-882049",
            platform: "MT5",
            phase: "funded",
            status: "active",
            accountSize: 100000,
            balance: 104200,
            equity: 104200,
            dailyDrawdownPct: 1.2,
            maxDrawdownPct: 2.8,
            profitTargetPct: 0,
            createdAt: "2026-03-01T00:00:00.000Z",
            challengeName: "100K Pro Funded",
            profitSplitPct: 80,
          } as TradingAccount,
        ];

  const seedOffset = hashSeed(tenantId) % 7;
  const historical: BaseClosedTrade[] = HISTORICAL_TEMPLATES.map((tpl, idx) => {
    const acct = effectiveAccounts[(tpl.accountIdx + seedOffset) % effectiveAccounts.length];
    const pipSize = pipSizeForSymbol(tpl.symbol);
    const pipVal = pipValuePerLotForSymbol(tpl.symbol);
    const sign = tpl.side === "buy" ? 1 : -1;

    const requestedClosePrice = roundBySymbol(
      tpl.entryPrice + sign * tpl.movePips * pipSize,
      tpl.symbol,
    );
    // Negative slippage shifts close price against the trade direction
    const closePrice = roundBySymbol(
      requestedClosePrice + sign * tpl.slippagePips * pipSize,
      tpl.symbol,
    );
    const stopLoss = roundBySymbol(tpl.entryPrice - sign * tpl.slPips * pipSize, tpl.symbol);
    const takeProfit = roundBySymbol(tpl.entryPrice + sign * tpl.tpPips * pipSize, tpl.symbol);

    const netMovePips = tpl.movePips + tpl.slippagePips;
    const grossPnl = round2(netMovePips * pipVal * tpl.volume);
    const commission = round2(-Math.max(3.5, tpl.volume * 7.0));
    const nights = Math.floor(tpl.holdSeconds / 86400);
    const swap = nights > 0 ? round2(-nights * tpl.volume * 4.2) : 0;

    const closedMs =
      refMs -
      tpl.daysAgo * 86400_000 -
      ((23 - tpl.hourUtc) * 3600_000 + idx * 180_000);
    const openedMs = closedMs - tpl.holdSeconds * 1000;

    const orderSeed = 88400000 + hashSeed(`${tenantId}-${idx}`) % 90000;

    return {
      id: `cls-${tenantId.slice(0, 4)}-${9100 + idx}`,
      tenantId,
      accountId: acct.id,
      login: acct.login,
      traderId: acct.traderId,
      traderName: acct.traderName,
      accountPhase: acct.phase,
      accountSize:
        (acct as { accountSize?: number }).accountSize ??
        (acct.balance > 0 ? acct.balance : 100000),
      platform: acct.platform,
      symbol: tpl.symbol,
      side: tpl.side,
      volume: tpl.volume,
      entryPrice: tpl.entryPrice,
      requestedClosePrice,
      closePrice,
      stopLoss,
      takeProfit,
      openedAt: new Date(openedMs).toISOString(),
      closedAt: new Date(closedMs).toISOString(),
      holdSeconds: tpl.holdSeconds,
      closeReason: tpl.closeReason,
      grossPnl,
      commission,
      swap,
      executionBook: tpl.book,
      latencyMs: tpl.latencyMs,
      openOrderId: `#${orderSeed}`,
      closeOrderId: `#${orderSeed + 412}`,
      newsEventLabel: tpl.newsEventLabel,
      weekendGapHeld: tpl.weekendGapHeld,
      source: "historical",
      forceCloseNote:
        tpl.closeReason === "Desk Force-Close"
          ? "Pre-FOMC desk risk exposure cap"
          : undefined,
      forceCloseActor:
        tpl.closeReason === "Desk Force-Close" ? "Risk Desk" : undefined,
    };
  });

  // Ingest live force-closed positions from `?view=trading-positions`
  const liveClosed: BaseClosedTrade[] = [];
  if (openOps?.closed) {
    const accountById = new Map(effectiveAccounts.map((a) => [a.id, a]));
    for (const pos of openPositions) {
      const closedRecord = openOps.closed[pos.id];
      if (!closedRecord) continue;
      const acct = accountById.get(pos.accountId);
      const partialClosed = openOps.partialClosedLots?.[pos.id] ?? 0;
      const effectiveVolume = Math.max(
        0.01,
        round2(pos.volume - Math.min(pos.volume - 0.01, partialClosed)),
      );
      const openedMs = Date.parse(pos.openedAt) || refMs - 7200_000;
      const closedMs = Date.parse(closedRecord.closedAt) || refMs;
      const holdSeconds = Math.max(15, Math.round((closedMs - openedMs) / 1000));
      const scale = pos.volume > 0 ? effectiveVolume / pos.volume : 1;
      const grossPnl = round2(pos.pnl * scale);
      const commission = round2(-Math.max(3.5, effectiveVolume * 7.0));
      const swap = holdSeconds > 86400 ? round2(-effectiveVolume * 4.5) : 0;
      const bookOverride = openOps.bookOverrides?.[pos.id];
      const bracket = openOps.brackets?.[pos.id];
      const slNum = bracket?.sl ? Number(bracket.sl) : pos.stopLoss;
      const tpNum = bracket?.tp ? Number(bracket.tp) : pos.takeProfit;

      liveClosed.push({
        id: `cls-live-${pos.id}`,
        tenantId: pos.tenantId,
        accountId: pos.accountId,
        login: acct?.login ?? pos.accountId,
        traderId: acct?.traderId ?? pos.traderId ?? pos.accountId,
        traderName: pos.traderName,
        accountPhase: acct?.phase ?? "funded",
        accountSize:
          (acct as { accountSize?: number } | undefined)?.accountSize ??
          (acct && acct.balance > 0 ? acct.balance : 100000),
        platform: acct?.platform ?? "MT5",
        symbol: pos.symbol,
        side: pos.side,
        volume: effectiveVolume,
        entryPrice: pos.openPrice,
        requestedClosePrice: closedRecord.closePrice,
        closePrice: closedRecord.closePrice,
        stopLoss: Number.isFinite(slNum) ? slNum : undefined,
        takeProfit: Number.isFinite(tpNum) ? tpNum : undefined,
        openedAt: pos.openedAt,
        closedAt: closedRecord.closedAt,
        holdSeconds,
        closeReason: "Desk Force-Close",
        grossPnl,
        commission,
        swap,
        executionBook: bookOverride ?? "Hybrid",
        latencyMs: 64,
        openOrderId: `#${pos.id.replace(/[^0-9]/g, "").slice(-6) || "990101"}`,
        closeOrderId: `#FC-${pos.id.slice(-4).toUpperCase()}`,
        source: "live-force-close",
        forceCloseNote: closedRecord.reason,
        forceCloseActor: closedRecord.actor,
      });
    }
  }

  return [...liveClosed, ...historical];
}

/**
 * Computes full post-trade enrichment: net/eligible P&L, slippage, R-multiple,
 * cross-trade & per-account compliance signals (tick-scalp, news window,
 * consistency best-day cap, martingale lot doubling, cross-account hedging,
 * weekend hold, high negative slippage), and overlays persisted admin actions.
 */
export function buildEnrichedClosedPositions(
  baseTrades: readonly BaseClosedTrade[],
  ops: ClosedPositionOpsSnapshot = EMPTY_CLOSED_OPS,
): EnrichedClosedPosition[] {
  // Pass 1: compute baseline netPnl and tradingDay for cross-trade detectors
  const prelim = baseTrades.map((t) => {
    const netPnl = round2(t.grossPnl + t.commission + t.swap);
    const tradingDay = t.closedAt.slice(0, 10);
    return { t, netPnl, tradingDay };
  });

  // Detector A: Cross-account opposite hedging (same symbol, opposite sides,
  // different accounts, close times within 15 minutes)
  const crossHedgeCounterparty = new Map<string, string>();
  for (let i = 0; i < prelim.length; i += 1) {
    for (let j = i + 1; j < prelim.length; j += 1) {
      const a = prelim[i].t;
      const b = prelim[j].t;
      if (
        a.symbol === b.symbol &&
        a.side !== b.side &&
        a.accountId !== b.accountId
      ) {
        const dt = Math.abs(Date.parse(a.closedAt) - Date.parse(b.closedAt));
        if (dt <= 15 * 60_000) {
          crossHedgeCounterparty.set(a.id, b.login);
          crossHedgeCounterparty.set(b.id, a.login);
        }
      }
    }
  }

  // Detector B: Martingale / progressive lot escalation (>= 1.8x volume within
  // 4 hours after a losing trade on the same account & symbol)
  const martingaleDetail = new Map<string, string>();
  const byAccount = new Map<string, typeof prelim>();
  for (const item of prelim) {
    const list = byAccount.get(item.t.accountId) ?? [];
    list.push(item);
    byAccount.set(item.t.accountId, list);
  }
  for (const list of byAccount.values()) {
    const sorted = [...list].sort(
      (a, b) => Date.parse(a.t.openedAt) - Date.parse(b.t.openedAt),
    );
    for (let i = 1; i < sorted.length; i += 1) {
      const prev = sorted[i - 1];
      const curr = sorted[i];
      const gapMs = Date.parse(curr.t.openedAt) - Date.parse(prev.t.closedAt);
      if (
        prev.netPnl < 0 &&
        curr.t.symbol === prev.t.symbol &&
        gapMs >= -60_000 &&
        gapMs <= 4 * 3600_000 &&
        curr.t.volume >= prev.t.volume * 1.8
      ) {
        const ratio = round2(curr.t.volume / Math.max(0.01, prev.t.volume));
        martingaleDetail.set(
          curr.t.id,
          `${ratio}× lot jump (${prev.t.volume}L → ${curr.t.volume}L) after loss on ${curr.t.symbol}`,
        );
      }
    }
  }

  // Detector C: Consistency Rule / Best-Day Cap (> 35% of account total positive
  // net profit concentrated in a single day when account has >= 2 closed trades)
  const consistencyBreachDetail = new Map<string, string>();
  for (const list of byAccount.values()) {
    if (list.length < 2) continue;
    const totalNet = list.reduce((s, item) => s + item.netPnl, 0);
    if (totalNet <= 500) continue;
    const dayTotals = new Map<string, number>();
    for (const item of list) {
      dayTotals.set(
        item.tradingDay,
        (dayTotals.get(item.tradingDay) ?? 0) + item.netPnl,
      );
    }
    for (const item of list) {
      if (item.netPnl <= 0) continue;
      const dayTotal = dayTotals.get(item.tradingDay) ?? 0;
      const sharePct = (dayTotal / totalNet) * 100;
      if (sharePct > 35 && item.netPnl >= dayTotal * 0.6) {
        consistencyBreachDetail.set(
          item.t.id,
          `Day ${item.tradingDay} accounts for ${Math.round(sharePct)}% of total net profit (cap 35%)`,
        );
      }
    }
  }

  // Pass 2: finalize enriched records with signals & operator overlays
  return prelim.map(({ t, netPnl, tradingDay }) => {
    const pipSize = pipSizeForSymbol(t.symbol);
    const pipVal = pipValuePerLotForSymbol(t.symbol);
    const sign = t.side === "buy" ? 1 : -1;
    const slippagePips = round2(
      ((t.closePrice - t.requestedClosePrice) * sign) / pipSize,
    );
    const slippageUsd = round2(slippagePips * pipVal * t.volume);

    // Realized R-multiple
    let rMultiple: number | null = null;
    if (t.stopLoss !== undefined && t.stopLoss !== t.entryPrice) {
      const riskDistance = Math.abs(t.entryPrice - t.stopLoss);
      if (riskDistance > 0) {
        const realizedDistance = (t.closePrice - t.entryPrice) * sign;
        rMultiple = round2(realizedDistance / riskDistance);
      }
    }

    const signals: ComplianceSignal[] = [];

    if (t.holdSeconds < 120) {
      signals.push({
        code: "tick-scalp",
        label: "Tick Scalp",
        severity: "critical",
        detail: `Held ${t.holdSeconds}s (below 120s minimum hold policy)`,
      });
    }
    if (t.newsEventLabel) {
      signals.push({
        code: "news-violation",
        label: "News Window",
        severity: "critical",
        detail: `Executed inside restricted macro window: ${t.newsEventLabel}`,
      });
    }
    const hedgePeer = crossHedgeCounterparty.get(t.id);
    if (hedgePeer) {
      signals.push({
        code: "cross-hedge",
        label: "Cross Hedge",
        severity: "critical",
        detail: `Opposing ${t.symbol} close paired with account ${hedgePeer} within 15m`,
      });
    }
    const marti = martingaleDetail.get(t.id);
    if (marti) {
      signals.push({
        code: "martingale-recovery",
        label: "Martingale",
        severity: "warning",
        detail: marti,
      });
    }
    const consistency = consistencyBreachDetail.get(t.id);
    if (consistency) {
      signals.push({
        code: "consistency-breach",
        label: "Best-Day Cap",
        severity: "warning",
        detail: consistency,
      });
    }
    if (t.weekendGapHeld) {
      signals.push({
        code: "weekend-hold",
        label: "Weekend Hold",
        severity: "warning",
        detail: "Position carried across Friday close / weekend gap window",
      });
    }
    if (slippagePips <= -1.5 || t.latencyMs > 250) {
      signals.push({
        code: "high-slippage",
        label: "Slippage / Latency",
        severity: "warning",
        detail: `Fill ${slippagePips.toFixed(1)} pips (${t.latencyMs}ms execution latency)`,
      });
    }

    const deduction = ops.deductions[t.id];
    const dispute = ops.disputes[t.id];
    const statusOverride = ops.statusOverrides[t.id];
    const tags = ops.tags[t.id] ?? [];

    let complianceStatus: ComplianceStatus;
    if (statusOverride) {
      complianceStatus = statusOverride.status;
    } else if (deduction && deduction.amountUsd > 0) {
      complianceStatus = "deducted";
    } else if (signals.some((s) => s.severity === "critical")) {
      complianceStatus = "under-review";
    } else if (signals.length > 0) {
      complianceStatus = "pending";
    } else {
      complianceStatus = "approved";
    }

    const deductedUsd =
      complianceStatus === "voided"
        ? Math.max(0, netPnl)
        : round2(deduction?.amountUsd ?? 0);
    const slippageCreditUsd =
      dispute?.status === "resolved" ? round2(dispute.creditedUsd) : 0;

    const eligiblePnl =
      complianceStatus === "voided"
        ? 0
        : round2(netPnl - deductedUsd + slippageCreditUsd);

    const hasCritical = signals.some((s) => s.severity === "critical");
    const riskTier: EnrichedClosedPosition["riskTier"] =
      complianceStatus === "approved"
        ? "clean"
        : hasCritical
          ? "critical"
          : signals.length > 0
            ? "elevated"
            : "clean";

    const baseAudit: ClosedTradeAuditEntry[] = [];
    if (t.source === "live-force-close" && t.forceCloseNote) {
      baseAudit.push({
        id: `${t.id}-seed-fc`,
        tradeId: t.id,
        action: "force-close",
        summary: `Force-closed from Live Positions desk — ${t.forceCloseNote}`,
        actor: t.forceCloseActor ?? "Risk Desk",
        at: t.closedAt,
      });
    }
    const auditTrail = [...(ops.auditTrail[t.id] ?? []), ...baseAudit];

    return {
      ...t,
      netPnl,
      deductedUsd,
      slippageCreditUsd,
      eligiblePnl,
      slippagePips,
      slippageUsd,
      rMultiple,
      tradingDay,
      complianceStatus,
      signals,
      riskTier,
      deduction,
      dispute,
      tags,
      auditTrail,
    };
  });
}

export function computeClosedDeskMetrics(
  rows: readonly EnrichedClosedPosition[],
): ClosedDeskMetrics {
  const totalClosed = rows.length;
  let winCount = 0;
  let lossCount = 0;
  let grossProfit = 0;
  let grossLoss = 0;
  let realizedNetPnl = 0;
  let eligibleNetPnl = 0;
  let totalDeductedUsd = 0;
  let totalSlippageCreditUsd = 0;
  let totalFeesUsd = 0;
  let totalHoldSeconds = 0;
  let totalSlippagePips = 0;
  let totalLatencyMs = 0;
  let violationCount = 0;
  let criticalViolationCount = 0;
  let tickScalpCount = 0;
  let newsViolationCount = 0;
  let deskOrStopOutCount = 0;
  let deductedOrVoidCount = 0;
  let openDisputeCount = 0;
  let disputedCount = 0;
  let approvedCount = 0;
  let liveForceClosedCount = 0;

  for (const r of rows) {
    if (r.netPnl > 0) {
      winCount += 1;
      grossProfit += r.netPnl;
    } else if (r.netPnl < 0) {
      lossCount += 1;
      grossLoss += r.netPnl;
    }
    realizedNetPnl += r.netPnl;
    eligibleNetPnl += r.eligiblePnl;
    totalDeductedUsd += r.deductedUsd;
    totalSlippageCreditUsd += r.slippageCreditUsd;
    totalFeesUsd += Math.abs(r.commission) + Math.abs(r.swap);
    totalHoldSeconds += r.holdSeconds;
    totalSlippagePips += r.slippagePips;
    totalLatencyMs += r.latencyMs;

    if (r.signals.length > 0) violationCount += 1;
    if (r.signals.some((s) => s.severity === "critical")) criticalViolationCount += 1;
    if (r.signals.some((s) => s.code === "tick-scalp")) tickScalpCount += 1;
    if (r.signals.some((s) => s.code === "news-violation")) newsViolationCount += 1;
    if (
      r.closeReason === "Desk Force-Close" ||
      r.closeReason === "Daily DD Stop-Out" ||
      r.closeReason === "Margin Stop-Out" ||
      r.closeReason === "Weekend Auto-Flatten"
    ) {
      deskOrStopOutCount += 1;
    }
    if (r.complianceStatus === "deducted" || r.complianceStatus === "voided" || r.deductedUsd > 0) {
      deductedOrVoidCount += 1;
    }
    if (r.dispute) {
      disputedCount += 1;
      if (r.dispute.status === "open") openDisputeCount += 1;
    }
    if (r.complianceStatus === "approved") approvedCount += 1;
    if (r.source === "live-force-close") liveForceClosedCount += 1;
  }

  const winRatePct = totalClosed > 0 ? round2((winCount / totalClosed) * 100) : 0;
  const absLoss = Math.abs(grossLoss);
  const profitFactor =
    absLoss > 0 ? round2(grossProfit / absLoss) : grossProfit > 0 ? 99.9 : null;
  const expectancyUsd = totalClosed > 0 ? round2(realizedNetPnl / totalClosed) : 0;

  return {
    totalClosed,
    winCount,
    lossCount,
    winRatePct,
    grossProfit: round2(grossProfit),
    grossLoss: round2(grossLoss),
    realizedNetPnl: round2(realizedNetPnl),
    eligibleNetPnl: round2(eligibleNetPnl),
    totalDeductedUsd: round2(totalDeductedUsd),
    totalSlippageCreditUsd: round2(totalSlippageCreditUsd),
    totalFeesUsd: round2(totalFeesUsd),
    profitFactor,
    expectancyUsd,
    avgHoldSeconds: totalClosed > 0 ? Math.round(totalHoldSeconds / totalClosed) : 0,
    avgSlippagePips: totalClosed > 0 ? round2(totalSlippagePips / totalClosed) : 0,
    avgLatencyMs: totalClosed > 0 ? Math.round(totalLatencyMs / totalClosed) : 0,
    violationCount,
    criticalViolationCount,
    tickScalpCount,
    newsViolationCount,
    deskOrStopOutCount,
    deductedOrVoidCount,
    openDisputeCount,
    disputedCount,
    approvedCount,
    liveForceClosedCount,
  };
}

export function computeSymbolClosedPerformance(
  rows: readonly EnrichedClosedPosition[],
): SymbolClosedPerformanceRow[] {
  const map = new Map<
    string,
    {
      trades: number;
      wins: number;
      totalLots: number;
      grossPnl: number;
      netPnl: number;
      eligiblePnl: number;
      slippageSum: number;
      latencySum: number;
      violationCount: number;
    }
  >();

  for (const r of rows) {
    const cur = map.get(r.symbol) ?? {
      trades: 0,
      wins: 0,
      totalLots: 0,
      grossPnl: 0,
      netPnl: 0,
      eligiblePnl: 0,
      slippageSum: 0,
      latencySum: 0,
      violationCount: 0,
    };
    cur.trades += 1;
    if (r.netPnl > 0) cur.wins += 1;
    cur.totalLots += r.volume;
    cur.grossPnl += r.grossPnl;
    cur.netPnl += r.netPnl;
    cur.eligiblePnl += r.eligiblePnl;
    cur.slippageSum += r.slippagePips;
    cur.latencySum += r.latencyMs;
    if (r.signals.length > 0) cur.violationCount += 1;
    map.set(r.symbol, cur);
  }

  return Array.from(map.entries())
    .map(([symbol, c]) => ({
      symbol,
      trades: c.trades,
      wins: c.wins,
      winRatePct: c.trades > 0 ? Math.round((c.wins / c.trades) * 100) : 0,
      totalLots: round2(c.totalLots),
      grossPnl: round2(c.grossPnl),
      netPnl: round2(c.netPnl),
      eligiblePnl: round2(c.eligiblePnl),
      avgSlippagePips: c.trades > 0 ? round2(c.slippageSum / c.trades) : 0,
      avgLatencyMs: c.trades > 0 ? Math.round(c.latencySum / c.trades) : 0,
      violationCount: c.violationCount,
    }))
    .sort((a, b) => Math.abs(b.netPnl) - Math.abs(a.netPnl));
}

export function computeAccountPayoutAudits(
  rows: readonly EnrichedClosedPosition[],
): AccountPayoutAuditRow[] {
  const byAcct = new Map<string, EnrichedClosedPosition[]>();
  for (const r of rows) {
    const list = byAcct.get(r.accountId) ?? [];
    list.push(r);
    byAcct.set(r.accountId, list);
  }

  return Array.from(byAcct.values())
    .map((list) => {
      const first = list[0];
      const closedCount = list.length;
      const wins = list.filter((r) => r.netPnl > 0).length;
      const realizedNetPnl = round2(list.reduce((s, r) => s + r.netPnl, 0));
      const deductedUsd = round2(list.reduce((s, r) => s + r.deductedUsd, 0));
      const eligibleNetPnl = round2(list.reduce((s, r) => s + r.eligiblePnl, 0));

      const dayPnl = new Map<string, number>();
      for (const r of list) {
        dayPnl.set(r.tradingDay, (dayPnl.get(r.tradingDay) ?? 0) + r.eligiblePnl);
      }
      let bestDayPnl = 0;
      for (const val of dayPnl.values()) {
        if (val > bestDayPnl) bestDayPnl = val;
      }
      bestDayPnl = round2(bestDayPnl);
      const bestDaySharePct =
        eligibleNetPnl > 0
          ? Math.min(100, Math.round((bestDayPnl / eligibleNetPnl) * 100))
          : 0;
      const consistencyBreached = closedCount >= 2 && eligibleNetPnl > 500 && bestDaySharePct > 35;

      const violationCount = list.filter((r) => r.signals.length > 0).length;
      const unresolvedViolationCount = list.filter(
        (r) =>
          r.signals.length > 0 &&
          r.complianceStatus !== "approved" &&
          r.complianceStatus !== "deducted" &&
          r.complianceStatus !== "voided",
      ).length;
      const openDisputes = list.filter((r) => r.dispute?.status === "open").length;

      let readiness: PayoutReadinessStatus = "Ready";
      if (
        openDisputes > 0 ||
        list.some(
          (r) =>
            r.complianceStatus === "under-review" ||
            (r.signals.some((s) => s.severity === "critical") &&
              r.complianceStatus === "pending"),
        )
      ) {
        readiness = "Hold / Review";
      } else if (unresolvedViolationCount > 0 || consistencyBreached) {
        readiness = "Deduction Needed";
      }

      return {
        accountId: first.accountId,
        login: first.login,
        traderId: first.traderId,
        traderName: first.traderName,
        phase: first.accountPhase,
        accountSize: first.accountSize,
        closedCount,
        winRatePct: closedCount > 0 ? Math.round((wins / closedCount) * 100) : 0,
        realizedNetPnl,
        deductedUsd,
        eligibleNetPnl,
        bestDayPnl,
        bestDaySharePct,
        consistencyBreached,
        violationCount,
        unresolvedViolationCount,
        openDisputes,
        readiness,
      };
    })
    .sort((a, b) => {
      const rank = (s: PayoutReadinessStatus) =>
        s === "Hold / Review" ? 0 : s === "Deduction Needed" ? 1 : 2;
      if (rank(a.readiness) !== rank(b.readiness)) {
        return rank(a.readiness) - rank(b.readiness);
      }
      return b.eligibleNetPnl - a.eligibleNetPnl;
    });
}

export interface ClosedFilterCriteria {
  cohortTab: ClosedCohortTab;
  query: string;
  symbol: string;
  side: string;
  closeReason: string;
  complianceStatus: string;
  book: string;
  isolatedAccountIds: string[] | null;
  sortBy: ClosedSortKey;
}

export function filterAndSortClosedPositions(
  rows: readonly EnrichedClosedPosition[],
  criteria: ClosedFilterCriteria,
): EnrichedClosedPosition[] {
  const q = criteria.query.trim().toLowerCase();

  const filtered = rows.filter((r) => {
    if (
      criteria.isolatedAccountIds &&
      criteria.isolatedAccountIds.length > 0 &&
      !criteria.isolatedAccountIds.includes(r.accountId)
    ) {
      return false;
    }

    switch (criteria.cohortTab) {
      case "violations":
        if (r.signals.length === 0) return false;
        break;
      case "tick-scalp":
        if (!r.signals.some((s) => s.code === "tick-scalp")) return false;
        break;
      case "news":
        if (!r.signals.some((s) => s.code === "news-violation")) return false;
        break;
      case "desk-stopout":
        if (
          r.closeReason !== "Desk Force-Close" &&
          r.closeReason !== "Daily DD Stop-Out" &&
          r.closeReason !== "Margin Stop-Out" &&
          r.closeReason !== "Weekend Auto-Flatten"
        ) {
          return false;
        }
        break;
      case "deducted-void":
        if (
          r.complianceStatus !== "deducted" &&
          r.complianceStatus !== "voided" &&
          r.deductedUsd <= 0
        ) {
          return false;
        }
        break;
      case "disputed":
        if (!r.dispute) return false;
        break;
      case "all":
      default:
        break;
    }

    if (criteria.symbol !== "all" && r.symbol !== criteria.symbol) return false;
    if (criteria.side !== "all" && r.side !== criteria.side) return false;
    if (criteria.closeReason !== "all" && r.closeReason !== criteria.closeReason) {
      return false;
    }
    if (
      criteria.complianceStatus !== "all" &&
      r.complianceStatus !== criteria.complianceStatus
    ) {
      return false;
    }
    if (criteria.book !== "all" && r.executionBook !== criteria.book) return false;

    if (q) {
      const hay =
        `${r.id} ${r.login} ${r.traderName} ${r.symbol} ${r.closeReason} ${r.openOrderId} ${r.closeOrderId} ${r.tags.join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }

    return true;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    switch (criteria.sortBy) {
      case "closed-asc":
        return Date.parse(a.closedAt) - Date.parse(b.closedAt);
      case "pnl-desc":
        return b.netPnl - a.netPnl;
      case "pnl-asc":
        return a.netPnl - b.netPnl;
      case "eligible-desc":
        return b.eligiblePnl - a.eligiblePnl;
      case "duration-asc":
        return a.holdSeconds - b.holdSeconds;
      case "slippage-desc":
        return a.slippagePips - b.slippagePips; // most adverse (negative) first
      case "violations-desc":
        if (b.signals.length !== a.signals.length) {
          return b.signals.length - a.signals.length;
        }
        return Date.parse(b.closedAt) - Date.parse(a.closedAt);
      case "closed-desc":
      default:
        return Date.parse(b.closedAt) - Date.parse(a.closedAt);
    }
  });

  return sorted;
}

export function formatHoldDurationPrecise(seconds: number): string {
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))}s`;
  if (seconds < 3600) {
    const m = Math.floor(seconds / 60);
    const s = Math.round(seconds % 60);
    return s > 0 ? `${m}m ${s}s` : `${m}m`;
  }
  if (seconds < 86400) {
    const h = Math.floor(seconds / 3600);
    const m = Math.round((seconds % 3600) / 60);
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  const d = Math.floor(seconds / 86400);
  const h = Math.round((seconds % 86400) / 3600);
  return h > 0 ? `${d}d ${h}h` : `${d}d`;
}

export function validateProfitDeductionInput(input: {
  amountStr: string;
  maxDeductible: number;
  ruleClause: string;
  reason: string;
}): { ok: true; amountUsd: number } | { ok: false; error: string } {
  const amount = Number(input.amountStr);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: "Enter a positive deduction amount in USD." };
  }
  if (input.maxDeductible <= 0) {
    return {
      ok: false,
      error: "Only profitable closed trades can receive a profit deduction.",
    };
  }
  if (amount > input.maxDeductible + 0.01) {
    return {
      ok: false,
      error: `Deduction cannot exceed the trade's realized net profit ($${input.maxDeductible.toFixed(2)}).`,
    };
  }
  if (!input.ruleClause.trim()) {
    return { ok: false, error: "Select the governing prop-firm rule clause." };
  }
  if (input.reason.trim().length < 5) {
    return {
      ok: false,
      error: "Provide an audit rationale of at least 5 characters.",
    };
  }
  return { ok: true, amountUsd: round2(amount) };
}

export function validateComplianceAuditReason(
  reason: string,
): { ok: true; reason: string } | { ok: false; error: string } {
  const clean = reason.trim();
  if (clean.length < 5) {
    return {
      ok: false,
      error: "Provide an audit rationale of at least 5 characters.",
    };
  }
  return { ok: true, reason: clean };
}

export function validateExecutionDisputeInput(input: {
  claimedStr: string;
  summary: string;
  creditStr?: string;
}): { ok: true; claimedUsd: number; creditedUsd: number } | { ok: false; error: string } {
  const claimed = Number(input.claimedStr);
  if (!Number.isFinite(claimed) || claimed <= 0) {
    return { ok: false, error: "Enter a positive claimed slippage/dispute amount." };
  }
  const credit = input.creditStr !== undefined && input.creditStr !== "" ? Number(input.creditStr) : 0;
  if (!Number.isFinite(credit) || credit < 0) {
    return { ok: false, error: "Credit adjustment must be 0 or greater." };
  }
  if (credit > claimed + 0.01) {
    return { ok: false, error: "Credit adjustment cannot exceed the claimed dispute amount." };
  }
  if (input.summary.trim().length < 5) {
    return {
      ok: false,
      error: "Provide execution evidence or dispute notes (at least 5 characters).",
    };
  }
  return { ok: true, claimedUsd: round2(claimed), creditedUsd: round2(credit) };
}
