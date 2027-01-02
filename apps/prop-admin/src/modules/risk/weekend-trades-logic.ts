/**
 * Pure SSR-safe domain logic for the Weekend Trades surveillance desk
 * (`?view=weekend-trades`).
 *
 * Separates closed-market FX/metals/indices risk from 24/7 crypto activity,
 * distinguishes Friday-close rollover holds (Sunday gap slippage risk) from
 * anomalous Saturday/Sunday closed-session fills, honors live Weekend Trading
 * Pass add-on entitlements, and computes policy-aware KPIs, filters, sorts,
 * validations, and CSV export rows.
 */

import type { Position, TradingAccount } from "@/lib/platform/mock-data";

export type WeekendAssetClass = "fx" | "metals" | "indices" | "crypto";

export type WeekendViolationType =
  | "friday_rollover_hold"
  | "closed_session_fill"
  | "crypto_24x7_exempt";

export type WeekendTradeStatus =
  | "pending"
  | "exempt_pass"
  | "waived"
  | "profit_deducted"
  | "hard_breach";

export type WeekendCloseReason = "TP" | "SL" | "Manual" | "System";

export type WeekendTradeState = "OPEN" | "CLOSED";

export type WeekendDateRange = "all" | "7d" | "30d" | "90d" | "1y";

export type WeekendSortKey = "gap_risk" | "profit" | "recent" | "hold_time";

export interface WeekendPolicyConfig {
  fridayCutoffUtcHour: number;
  sundayReopenUtcHour: number;
  exemptCrypto24x7: boolean;
  exemptWeekendAddonHolders: boolean;
  exemptEvaluationPhases: boolean;
}

export const DEFAULT_WEEKEND_POLICY: WeekendPolicyConfig = {
  fridayCutoffUtcHour: 21,
  sundayReopenUtcHour: 22,
  exemptCrypto24x7: true,
  exemptWeekendAddonHolders: true,
  exemptEvaluationPhases: false,
};

export interface WeekendTradeOverride {
  status?: WeekendTradeStatus;
  closeReason?: WeekendCloseReason;
  note?: string;
  actor?: string;
  atIso?: string;
  escalatedCaseId?: string;
  deleted?: boolean;
  forceFlattened?: boolean;
}

export interface WeekendTradeRecord {
  id: string;
  tenantId: string;
  traderId: string;
  traderName: string;
  traderEmail: string;
  accountId: string;
  accountNumber: string;
  accountPhase: "phase-1" | "phase-2" | "funded" | string;
  programName: string;
  symbol: string;
  assetClass: WeekendAssetClass;
  direction: "BUY" | "SELL";
  state: WeekendTradeState;
  violationType: WeekendViolationType;
  volume: number;
  openTime: string;
  openPrice: number;
  closeTime: string | null;
  closePrice: number | null;
  openOrderId: string;
  closeOrderId: string | null;
  commission: number;
  swap: number;
  sl: number;
  tp: number;
  rrRatio: number;
  holdMs: number;
  profit: number;
  closeReason: WeekendCloseReason;
  estimatedGapSlippageUsd: number;
  hasWeekendAddon: boolean;
  isExemptByPolicy: boolean;
  exemptionReason: string | null;
  status: WeekendTradeStatus;
  dispositionNote: string | null;
  dispositionActor: string | null;
  dispositionAt: string | null;
  escalatedCaseId: string | null;
  forceFlattened: boolean;
}

export interface WeekendTradesReport {
  trades: WeekendTradeRecord[];
  totalTrades: number;
  actionableViolationsCount: number;
  openRolloverCount: number;
  exemptCount: number;
  profitAtRiskUsd: number;
  totalGapExposureUsd: number;
  deductedProfitUsd: number;
  hardBreachCount: number;
  netWeekendPnlUsd: number;
  byViolationType: Record<WeekendViolationType, number>;
}

export interface BuildWeekendTradesInput {
  tenantId: string;
  positions: Position[];
  accounts: TradingAccount[];
  traderEmailsById?: Map<string, string>;
  entitledAccountIds: Set<string>;
  overridesByTradeId: Record<string, WeekendTradeOverride>;
  policy: WeekendPolicyConfig;
  referenceNowMs?: number;
}

export interface WeekendTradesFilterInput {
  search: string;
  symbol: string;
  direction: "all" | "BUY" | "SELL";
  state: "all" | WeekendTradeState;
  violationType: "all" | WeekendViolationType;
  status: "all" | WeekendTradeStatus;
  dateRange: WeekendDateRange;
  sortKey: WeekendSortKey;
  referenceNowMs?: number;
}

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const WEEK_MS = 7 * DAY_MS;

const DATE_RANGE_MS: Record<Exclude<WeekendDateRange, "all">, number> = {
  "7d": 7 * DAY_MS,
  "30d": 30 * DAY_MS,
  "90d": 90 * DAY_MS,
  "1y": 365 * DAY_MS,
};

const CLOSE_REASONS: WeekendCloseReason[] = ["TP", "SL", "Manual", "System"];

const CRYPTO_PREFIXES = ["BTC", "ETH", "SOL", "XRP", "LTC", "DOGE", "ADA"];
const METALS_PREFIXES = ["XAU", "XAG", "XPT", "XPD"];
const INDEX_SYMBOLS = [
  "SP500",
  "NAS100",
  "US30",
  "US500",
  "US100",
  "GER40",
  "DAX",
  "NDX",
  "UK100",
  "JP225",
];

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function roundTo(value: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}

function pricePrecision(symbol: string): number {
  const upper = symbol.toUpperCase();
  if (upper.includes("JPY") || upper.includes("XAU") || upper.includes("XAG")) {
    return 2;
  }
  if (
    CRYPTO_PREFIXES.some((p) => upper.startsWith(p)) ||
    INDEX_SYMBOLS.some((s) => upper.includes(s))
  ) {
    return 2;
  }
  return 5;
}

function phaseLabel(account?: TradingAccount): string {
  if (!account) return "Challenge";
  if (account.type === "funded" || account.phase === "funded") return "Funded";
  if (account.phase === "phase-2") return "Phase 2";
  if (account.phase === "phase-1") return "Phase 1";
  return "Challenge";
}

function programNameForAccount(account?: TradingAccount): string {
  if (!account) return "Standard Program";
  const prefix = account.type === "funded" ? "Funded" : "Challenge";
  return `${prefix} · ${phaseLabel(account)} (${account.platform})`;
}

/**
 * Classifies a trading symbol into its prop-firm market-hours asset class.
 */
export function classifyAssetClass(symbol: string): WeekendAssetClass {
  const upper = symbol.trim().toUpperCase();
  if (CRYPTO_PREFIXES.some((p) => upper.startsWith(p))) return "crypto";
  if (METALS_PREFIXES.some((p) => upper.startsWith(p))) return "metals";
  if (INDEX_SYMBOLS.some((idx) => upper.includes(idx))) return "indices";
  return "fx";
}

/**
 * Estimates potential Sunday-open un-stopped gap slippage exposure in USD
 * based on asset class volatility and lot volume. 24/7 crypto has minimal
 * session-gap risk compared to closed metals, indices, and FX pairs.
 */
export function estimateGapSlippageUsd(
  symbol: string,
  assetClass: WeekendAssetClass,
  volume: number,
): number {
  const safeVol = Math.max(0.01, Math.abs(volume));
  const upper = symbol.toUpperCase();
  let perLotUsd = 420; // FX baseline
  if (assetClass === "crypto") {
    perLotUsd = 0; // 24/7 continuous trading — no closed-market weekend gap
  } else if (assetClass === "metals") {
    perLotUsd = upper.startsWith("XAU") ? 1450 : 980;
  } else if (assetClass === "indices") {
    perLotUsd = upper.includes("NAS") || upper.includes("NDX") || upper.includes("US100")
      ? 1120
      : 860;
  } else if (upper.includes("GBP") || upper.includes("JPY")) {
    perLotUsd = 540;
  }
  return roundTo(safeVol * perLotUsd, 2);
}

/**
 * Finds the most recent Friday at `fridayCutoffUtcHour`:00 UTC on or before
 * `referenceNowMs` (falling back a week if `referenceNowMs` is earlier).
 */
function recentFridayCutoffMs(
  referenceNowMs: number,
  fridayCutoffUtcHour: number,
): number {
  const d = new Date(referenceNowMs);
  const utcDay = d.getUTCDay(); // 0=Sun..6=Sat
  const daysSinceFriday = (utcDay - 5 + 7) % 7;
  const friday = new Date(
    Date.UTC(
      d.getUTCFullYear(),
      d.getUTCMonth(),
      d.getUTCDate() - daysSinceFriday,
      fridayCutoffUtcHour,
      0,
      0,
      0,
    ),
  );
  if (friday.getTime() > referenceNowMs) {
    friday.setUTCDate(friday.getUTCDate() - 7);
  }
  return friday.getTime();
}

function buildViolationLabel(v: WeekendViolationType): string {
  switch (v) {
    case "friday_rollover_hold":
      return "Friday Rollover Hold";
    case "closed_session_fill":
      return "Closed-Session Fill";
    case "crypto_24x7_exempt":
    default:
      return "24/7 Crypto Session";
  }
}

export function violationTypeLabel(v: WeekendViolationType): string {
  return buildViolationLabel(v);
}

export function statusLabel(s: WeekendTradeStatus): string {
  switch (s) {
    case "exempt_pass":
      return "Exempt (Policy / Pass)";
    case "waived":
      return "Waived";
    case "profit_deducted":
      return "Profit Deducted";
    case "hard_breach":
      return "Hard Breach";
    case "pending":
    default:
      return "Pending Review";
  }
}

export function buildWeekendTradesReport(
  input: BuildWeekendTradesInput,
): WeekendTradesReport {
  const {
    tenantId,
    positions,
    accounts,
    traderEmailsById,
    entitledAccountIds,
    overridesByTradeId,
    policy,
    referenceNowMs = Date.now(),
  } = input;

  const accountById = new Map(accounts.map((a) => [a.id, a]));
  const maxRows = Math.min(positions.length, 48);
  const baseFridayMs = recentFridayCutoffMs(
    referenceNowMs,
    policy.fridayCutoffUtcHour,
  );

  // Target indices for active OPEN Friday-close rollover holds (4 rows when available).
  const openCandidateIndices = new Set<number>();
  for (let i = 0; i < maxRows && openCandidateIndices.size < 4; i += 1) {
    const ac = classifyAssetClass(positions[i].symbol);
    if (ac !== "crypto") {
      openCandidateIndices.add(i);
    }
  }
  // Ensure at least 1 closed-session non-crypto anomaly and a mix of crypto rows exist
  // cleanly from the deterministic source positions.
  const trades: WeekendTradeRecord[] = [];
  const byViolationType: Record<WeekendViolationType, number> = {
    friday_rollover_hold: 0,
    closed_session_fill: 0,
    crypto_24x7_exempt: 0,
  };

  for (let i = 0; i < maxRows; i += 1) {
    const pos = positions[i];
    const tradeId = `wt-${pos.id}`;
    const override = overridesByTradeId[tradeId];

    // Respect persisted soft-deletions completely (fixes stale totalTrades bug).
    if (override?.deleted) {
      continue;
    }

    const account = accountById.get(pos.accountId);
    const seed = hashString(`${tenantId}:${pos.id}:${i}`);
    const assetClass = classifyAssetClass(pos.symbol);
    const accountPhase = account?.phase ?? "phase-1";
    const precision = pricePrecision(pos.symbol);

    // Determine violation classification.
    let violationType: WeekendViolationType;
    const isInitialOpen = openCandidateIndices.has(i);
    if (assetClass === "crypto") {
      violationType = "crypto_24x7_exempt";
    } else if (isInitialOpen || seed % 3 !== 0) {
      violationType = "friday_rollover_hold";
    } else {
      violationType = "closed_session_fill";
    }

    const forceFlattened = override?.forceFlattened === true;
    const state: WeekendTradeState =
      isInitialOpen && !forceFlattened ? "OPEN" : "CLOSED";

    // Deterministic weekend timestamps anchored to Friday UTC cutoff.
    const weeksBack = isInitialOpen ? 0 : seed % 6; // 0..5 weeks ago
    const fridayCutoffMs = baseFridayMs - weeksBack * WEEK_MS;
    const openMs =
      violationType === "friday_rollover_hold"
        ? fridayCutoffMs - ((1 + (seed % 6)) * HOUR_MS + (seed % 45) * 60_000)
        : fridayCutoffMs + ((6 + (seed % 34)) * HOUR_MS + (seed % 50) * 60_000);

    let closeTime: string | null = null;
    let closePrice: number | null = null;
    let closeOrderId: string | null = null;
    let holdMs: number;

    if (state === "OPEN") {
      // Actively held past Friday cutoff — cap elapsed hold cleanly against referenceNowMs.
      holdMs = Math.max(HOUR_MS, Math.min(referenceNowMs - openMs, 42 * HOUR_MS));
    } else if (forceFlattened) {
      const flatMs = Math.max(openMs + 30 * 60_000, referenceNowMs);
      closeTime = new Date(flatMs).toISOString();
      closePrice = roundTo(pos.currentPrice, precision);
      closeOrderId = `ORD-FLAT-${(seed % 90000) + 10000}`;
      holdMs = Math.max(30 * 60_000, flatMs - openMs);
    } else {
      // Closed across Sunday reopen or during closed weekend session.
      const reopenMs =
        fridayCutoffMs +
        (48 + Math.max(0, policy.sundayReopenUtcHour - policy.fridayCutoffUtcHour)) *
          HOUR_MS;
      const closeMs =
        violationType === "friday_rollover_hold"
          ? reopenMs + ((seed % 10) * HOUR_MS + (seed % 40) * 60_000)
          : openMs + ((1 + (seed % 12)) * HOUR_MS + (seed % 55) * 60_000);
      closeTime = new Date(closeMs).toISOString();
      closePrice = roundTo(pos.currentPrice, precision);
      closeOrderId = `ORD-C-${(seed % 90000) + 10000}`;
      holdMs = Math.max(15 * 60_000, closeMs - openMs);
    }

    const openPrice = roundTo(pos.entryPrice, precision);
    const direction: "BUY" | "SELL" = pos.side === "buy" ? "BUY" : "SELL";
    const priceDelta = Math.max(
      openPrice * 0.0025,
      Math.abs((closePrice ?? openPrice * 1.003) - openPrice),
    );
    const sl = roundTo(
      direction === "BUY" ? openPrice - priceDelta : openPrice + priceDelta,
      precision,
    );
    const tp = roundTo(
      direction === "BUY"
        ? openPrice + priceDelta * (1.4 + ((seed % 16) / 10))
        : openPrice - priceDelta * (1.4 + ((seed % 16) / 10)),
      precision,
    );
    const rrRatio = roundTo(
      Math.abs(tp - openPrice) / Math.max(1e-6, Math.abs(openPrice - sl)),
      2,
    );
    const commission = roundTo(pos.volume * (assetClass === "crypto" ? 12 : 7), 2);
    const swap = roundTo(pos.swap, 2);
    const defaultCloseReason: WeekendCloseReason = forceFlattened
      ? "System"
      : CLOSE_REASONS[seed % CLOSE_REASONS.length];
    const closeReason: WeekendCloseReason =
      override?.closeReason ?? defaultCloseReason;

    // Live Weekend Trading Pass add-on entitlement check.
    const hasWeekendAddon = entitledAccountIds.has(pos.accountId);

    // Policy exemption evaluation in strict prop-firm precedence order.
    let isExemptByPolicy = false;
    let exemptionReason: string | null = null;
    if (policy.exemptWeekendAddonHolders && hasWeekendAddon) {
      isExemptByPolicy = true;
      exemptionReason = "Weekend Trading Pass add-on active";
    } else if (policy.exemptCrypto24x7 && assetClass === "crypto") {
      isExemptByPolicy = true;
      exemptionReason = "24/7 crypto session exempt by policy";
    } else if (
      policy.exemptEvaluationPhases &&
      (accountPhase === "phase-1" || accountPhase === "phase-2")
    ) {
      isExemptByPolicy = true;
      exemptionReason = "Evaluation phase weekend hold allowed";
    }

    const status: WeekendTradeStatus = override?.status
      ? override.status
      : isExemptByPolicy
        ? "exempt_pass"
        : "pending";

    const estimatedGapSlippageUsd = estimateGapSlippageUsd(
      pos.symbol,
      assetClass,
      pos.volume,
    );

    const traderId = account?.traderId ?? pos.traderId;
    const traderName = account?.traderName ?? `Trader ${traderId}`;
    const traderEmail =
      traderEmailsById?.get(traderId) ??
      `${traderId.toLowerCase().replace(/[^a-z0-9]/g, ".")}@demo.local`;

    byViolationType[violationType] += 1;

    trades.push({
      id: tradeId,
      tenantId,
      traderId,
      traderName,
      traderEmail,
      accountId: pos.accountId,
      accountNumber: account?.login ?? pos.accountId,
      accountPhase,
      programName: programNameForAccount(account),
      symbol: pos.symbol,
      assetClass,
      direction,
      state,
      violationType,
      volume: pos.volume,
      openTime: new Date(openMs).toISOString(),
      openPrice,
      closeTime,
      closePrice,
      openOrderId: `ORD-O-${(seed % 90000) + 10000}`,
      closeOrderId,
      commission,
      swap,
      sl,
      tp,
      rrRatio,
      holdMs,
      profit: roundTo(pos.pnl, 2),
      closeReason,
      estimatedGapSlippageUsd,
      hasWeekendAddon,
      isExemptByPolicy,
      exemptionReason,
      status,
      dispositionNote: override?.note ?? null,
      dispositionActor: override?.actor ?? null,
      dispositionAt: override?.atIso ?? null,
      escalatedCaseId: override?.escalatedCaseId ?? null,
      forceFlattened,
    });
  }

  let actionableViolationsCount = 0;
  let openRolloverCount = 0;
  let exemptCount = 0;
  let profitAtRiskUsd = 0;
  let totalGapExposureUsd = 0;
  let deductedProfitUsd = 0;
  let hardBreachCount = 0;
  let netWeekendPnlUsd = 0;

  for (const t of trades) {
    netWeekendPnlUsd += t.profit;
    if (t.status === "pending") {
      actionableViolationsCount += 1;
      profitAtRiskUsd += Math.max(0, t.profit);
      if (t.state === "OPEN" && !t.isExemptByPolicy) {
        openRolloverCount += 1;
      }
    }
    if (t.status === "exempt_pass" || t.status === "waived") {
      exemptCount += 1;
    }
    if (t.status === "profit_deducted") {
      deductedProfitUsd += Math.max(0, t.profit);
    }
    if (t.status === "hard_breach") {
      hardBreachCount += 1;
    }
    if (!t.isExemptByPolicy && (t.status === "pending" || t.state === "OPEN")) {
      totalGapExposureUsd += t.estimatedGapSlippageUsd;
    }
  }

  return {
    trades,
    totalTrades: trades.length,
    actionableViolationsCount,
    openRolloverCount,
    exemptCount,
    profitAtRiskUsd: roundTo(profitAtRiskUsd, 2),
    totalGapExposureUsd: roundTo(totalGapExposureUsd, 2),
    deductedProfitUsd: roundTo(deductedProfitUsd, 2),
    hardBreachCount,
    netWeekendPnlUsd: roundTo(netWeekendPnlUsd, 2),
    byViolationType,
  };
}

export function filterAndSortWeekendTrades(
  trades: WeekendTradeRecord[],
  filters: WeekendTradesFilterInput,
): WeekendTradeRecord[] {
  const {
    search,
    symbol,
    direction,
    state,
    violationType,
    status,
    dateRange,
    sortKey,
    referenceNowMs = Date.now(),
  } = filters;

  const q = search.trim().toLowerCase();
  const cutoffMs =
    dateRange === "all" ? null : referenceNowMs - DATE_RANGE_MS[dateRange];

  const filtered = trades.filter((t) => {
    if (symbol !== "all" && t.symbol !== symbol) return false;
    if (direction !== "all" && t.direction !== direction) return false;
    if (state !== "all" && t.state !== state) return false;
    if (violationType !== "all" && t.violationType !== violationType) {
      return false;
    }
    if (status !== "all" && t.status !== status) return false;
    if (cutoffMs !== null) {
      const openMs = new Date(t.openTime).getTime();
      if (openMs < cutoffMs) return false;
    }
    if (q) {
      const hay = [
        t.id,
        t.traderName,
        t.traderId,
        t.traderEmail,
        t.accountNumber,
        t.accountId,
        t.symbol,
        t.openOrderId,
        t.closeOrderId ?? "",
        t.programName,
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    switch (sortKey) {
      case "gap_risk":
        if (b.estimatedGapSlippageUsd !== a.estimatedGapSlippageUsd) {
          return b.estimatedGapSlippageUsd - a.estimatedGapSlippageUsd;
        }
        return b.profit - a.profit;
      case "profit":
        return b.profit - a.profit;
      case "hold_time":
        return b.holdMs - a.holdMs;
      case "recent":
      default:
        return new Date(b.openTime).getTime() - new Date(a.openTime).getTime();
    }
  });
  return sorted;
}

export function validateWeekendDispositionReason(reason: string): string | null {
  const trimmed = reason.trim();
  if (trimmed.length < 8) {
    return "Please provide an audit rationale of at least 8 characters.";
  }
  return null;
}

export function validateWeekendPolicy(
  policy: WeekendPolicyConfig,
): string | null {
  if (
    !Number.isInteger(policy.fridayCutoffUtcHour) ||
    policy.fridayCutoffUtcHour < 12 ||
    policy.fridayCutoffUtcHour > 23
  ) {
    return "Friday cutoff UTC hour must be an integer between 12 and 23.";
  }
  if (
    !Number.isInteger(policy.sundayReopenUtcHour) ||
    policy.sundayReopenUtcHour < 18 ||
    policy.sundayReopenUtcHour > 23
  ) {
    return "Sunday reopen UTC hour must be an integer between 18 and 23.";
  }
  return null;
}

export function buildWeekendTradesCsvRows(
  trades: WeekendTradeRecord[],
): Record<string, string | number>[] {
  return trades.map((t) => ({
    ID: t.id,
    Trader: t.traderName,
    TraderID: t.traderId,
    Account: t.accountNumber,
    Phase: t.accountPhase,
    Program: t.programName,
    Symbol: t.symbol,
    AssetClass: t.assetClass,
    Direction: t.direction,
    State: t.state,
    ViolationType: t.violationType,
    Status: t.status,
    ExemptByPolicy: t.isExemptByPolicy ? "YES" : "NO",
    WeekendPassAddon: t.hasWeekendAddon ? "YES" : "NO",
    ExemptionReason: t.exemptionReason ?? "",
    Volume: t.volume,
    OpenTime: t.openTime,
    OpenPrice: t.openPrice,
    CloseTime: t.closeTime ?? "",
    ClosePrice: t.closePrice ?? "",
    CloseReason: t.closeReason,
    ProfitUSD: t.profit,
    EstGapSlippageUSD: t.estimatedGapSlippageUsd,
    CommissionUSD: t.commission,
    SwapUSD: t.swap,
    StopLoss: t.sl,
    TakeProfit: t.tp,
    RRRatio: t.rrRatio,
    HoldHours: roundTo(t.holdMs / HOUR_MS, 2),
    OpenOrderID: t.openOrderId,
    CloseOrderID: t.closeOrderId ?? "",
    EscalatedCaseID: t.escalatedCaseId ?? "",
    DispositionNote: t.dispositionNote ?? "",
    DispositionActor: t.dispositionActor ?? "",
  }));
}
