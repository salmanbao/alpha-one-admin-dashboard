import type { CohortEconomicsRow } from "../../lib/economics-store";
import type { Position } from "../../lib/platform/mock-data";

export interface ScenarioProjection {
  baselineRevenue: number;
  baselinePayoutOutflow: number;
  baselineMargin: number;
  baselinePayoutRatioPct: number;
  projectedPassRatePct: number;
  projectedPassedCount: number;
  projectedPayoutOutflow: number;
  projectedMargin: number;
  projectedPayoutRatioPct: number;
  marginDelta: number;
}

const DEFAULT_FEE_PER_EVAL = 395;
const DEFAULT_PAYOUT_PER_FUNDED = 240;

/**
 * Pure cohort scenario simulator (pass rate delta in pp + payout split delta in pp).
 * Computes revenue, payout outflow, contribution margin, and payout ratio delta
 * across one or more cohorts cleanly without mutating source rows.
 */
export function simulateCohortScenario(
  cohorts: readonly CohortEconomicsRow[],
  passRateDeltaPp: number,
  payoutSplitDeltaPp: number,
): ScenarioProjection {
  if (cohorts.length === 0) {
    return {
      baselineRevenue: 0,
      baselinePayoutOutflow: 0,
      baselineMargin: 0,
      baselinePayoutRatioPct: 0,
      projectedPassRatePct: 0,
      projectedPassedCount: 0,
      projectedPayoutOutflow: 0,
      projectedMargin: 0,
      projectedPayoutRatioPct: 0,
      marginDelta: 0,
    };
  }

  let totalSold = 0;
  let totalPassed = 0;
  let baselineRevenue = 0;
  let baselinePayoutOutflow = 0;

  for (const row of cohorts) {
    totalSold += row.sold;
    totalPassed += row.passed;
    const rev = row.feeRevenue > 0 ? row.feeRevenue : row.sold * DEFAULT_FEE_PER_EVAL;
    const estimatedOutflow = Math.round(rev * (Math.min(98, Math.max(10, row.payoutRatio)) / 100) * 0.62);
    baselineRevenue += rev;
    baselinePayoutOutflow += estimatedOutflow;
  }

  const baselinePassRatePct = (totalPassed / Math.max(1, totalSold)) * 100;
  const projectedPassRatePct = Math.min(95, Math.max(1, baselinePassRatePct + passRateDeltaPp));
  const projectedPassedCount = Math.round((projectedPassRatePct / 100) * totalSold);

  const passMultiplier = projectedPassRatePct / Math.max(0.1, baselinePassRatePct);
  const baseSplit = 80;
  const splitMultiplier = Math.max(0.4, (baseSplit + payoutSplitDeltaPp) / baseSplit);

  const projectedPayoutOutflow = Math.round(
    (baselinePayoutOutflow > 0 ? baselinePayoutOutflow : totalPassed * DEFAULT_PAYOUT_PER_FUNDED) *
      passMultiplier *
      splitMultiplier,
  );

  const baselineMargin = baselineRevenue - baselinePayoutOutflow;
  const projectedMargin = baselineRevenue - projectedPayoutOutflow;
  const baselinePayoutRatioPct = (baselinePayoutOutflow / Math.max(1, baselineRevenue)) * 100;
  const projectedPayoutRatioPct = (projectedPayoutOutflow / Math.max(1, baselineRevenue)) * 100;

  return {
    baselineRevenue,
    baselinePayoutOutflow,
    baselineMargin,
    baselinePayoutRatioPct,
    projectedPassRatePct: Math.round(projectedPassRatePct * 10) / 10,
    projectedPassedCount,
    projectedPayoutOutflow,
    projectedMargin,
    projectedPayoutRatioPct: Math.round(projectedPayoutRatioPct * 10) / 10,
    marginDelta: projectedMargin - baselineMargin,
  };
}

export type BookRoutingMode = "b-book" | "partial-hedge" | "a-book";

export interface SymbolBookRouting {
  mode: BookRoutingMode;
  hedgePct: number;
  capUsd: number;
}

export type BookRoutingMap = Record<string, SymbolBookRouting>;

export interface SymbolExposureSummary {
  symbol: string;
  grossNotional: number;
  longNotional: number;
  shortNotional: number;
  netNotional: number;
  absNetNotional: number;
  positionCount: number;
  direction: "bullish" | "bearish" | "neutral";
  routing: SymbolBookRouting;
  retainedBBookNet: number;
  offloadedABookNet: number;
  utilizationPct: number;
}

export interface HedgedPairSummary {
  symbol: string;
  longCount: number;
  shortCount: number;
  longLots: number;
  shortLots: number;
  offsetNotional: number;
}

const SYMBOL_DEFAULT_CAP: Record<string, number> = {
  EURUSD: 1_500_000,
  GBPUSD: 1_200_000,
  USDJPY: 1_000_000,
  XAUUSD: 900_000,
  BTCUSD: 750_000,
  ETHUSD: 500_000,
  SP500: 1_250_000,
  NAS100: 1_250_000,
};

const CONTRACT_SIZE: Record<string, number> = {
  EURUSD: 100_000,
  GBPUSD: 100_000,
  USDJPY: 100_000,
  XAUUSD: 100,
  BTCUSD: 1,
  ETHUSD: 1,
  SP500: 1,
  NAS100: 1,
};

export function positionNotionalUsd(p: Pick<Position, "symbol" | "volume" | "currentPrice">): number {
  const contract = CONTRACT_SIZE[p.symbol] ?? 1;
  if (p.symbol.endsWith("JPY")) {
    return Math.round(p.volume * contract);
  }
  return Math.round(p.volume * contract * p.currentPrice);
}

export function defaultRoutingForSymbol(symbol: string): SymbolBookRouting {
  return {
    mode: "b-book",
    hedgePct: 0,
    capUsd: SYMBOL_DEFAULT_CAP[symbol] ?? 1_000_000,
  };
}

export function computeBookResidual(
  absNetNotional: number,
  routing: SymbolBookRouting,
): { retainedBBookNet: number; offloadedABookNet: number } {
  const pct =
    routing.mode === "a-book"
      ? 100
      : routing.mode === "b-book"
        ? 0
        : Math.min(99, Math.max(1, routing.hedgePct));
  const offloadedABookNet = Math.round(absNetNotional * (pct / 100));
  const retainedBBookNet = Math.max(0, absNetNotional - offloadedABookNet);
  return { retainedBBookNet, offloadedABookNet };
}

export function aggregateTenantExposure(
  positions: readonly Position[],
  routingMap: BookRoutingMap,
): { rows: SymbolExposureSummary[]; hedgedPairs: HedgedPairSummary[] } {
  const grouped = new Map<
    string,
    {
      longNotional: number;
      shortNotional: number;
      longCount: number;
      shortCount: number;
      longLots: number;
      shortLots: number;
      positionCount: number;
    }
  >();

  for (const p of positions) {
    const notional = positionNotionalUsd(p);
    const entry = grouped.get(p.symbol) ?? {
      longNotional: 0,
      shortNotional: 0,
      longCount: 0,
      shortCount: 0,
      longLots: 0,
      shortLots: 0,
      positionCount: 0,
    };
    if (p.side === "buy") {
      entry.longNotional += notional;
      entry.longCount += 1;
      entry.longLots += p.volume;
    } else {
      entry.shortNotional += notional;
      entry.shortCount += 1;
      entry.shortLots += p.volume;
    }
    entry.positionCount += 1;
    grouped.set(p.symbol, entry);
  }

  const rows: SymbolExposureSummary[] = [];
  const hedgedPairs: HedgedPairSummary[] = [];

  for (const [symbol, g] of grouped.entries()) {
    const grossNotional = g.longNotional + g.shortNotional;
    const netNotional = g.longNotional - g.shortNotional;
    const absNetNotional = Math.abs(netNotional);
    const direction: SymbolExposureSummary["direction"] =
      absNetNotional < grossNotional * 0.12
        ? "neutral"
        : netNotional >= 0
          ? "bullish"
          : "bearish";

    const routing = routingMap[symbol] ?? defaultRoutingForSymbol(symbol);
    const { retainedBBookNet, offloadedABookNet } = computeBookResidual(absNetNotional, routing);
    const utilizationPct = Math.round((retainedBBookNet / Math.max(1, routing.capUsd)) * 1000) / 10;

    rows.push({
      symbol,
      grossNotional,
      longNotional: g.longNotional,
      shortNotional: g.shortNotional,
      netNotional,
      absNetNotional,
      positionCount: g.positionCount,
      direction,
      routing,
      retainedBBookNet,
      offloadedABookNet,
      utilizationPct,
    });

    if (g.longCount > 0 && g.shortCount > 0) {
      hedgedPairs.push({
        symbol,
        longCount: g.longCount,
        shortCount: g.shortCount,
        longLots: Math.round(g.longLots * 100) / 100,
        shortLots: Math.round(g.shortLots * 100) / 100,
        offsetNotional: Math.min(g.longNotional, g.shortNotional),
      });
    }
  }

  rows.sort((a, b) => b.grossNotional - a.grossNotional);
  hedgedPairs.sort((a, b) => b.offsetNotional - a.offsetNotional);

  return { rows, hedgedPairs };
}
