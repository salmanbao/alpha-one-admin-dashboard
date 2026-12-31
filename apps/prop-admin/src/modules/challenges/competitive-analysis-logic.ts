/**
 * Competitive Analysis — Pure Domain Logic, Value Scoring & Counter-Offer Simulator
 *
 * SSR-safe, zero React or browser globals, zero `Math.random()`.
 * Compares live marketplace programs against curated named prop-firm peer
 * benchmarks, computes normalized $/10K deltas, Trader Value Scores (0–100),
 * segment win/vulnerability gaps, counter-offer margin simulations, KPIs,
 * form validation, and CSV export rows for `?view=competitive-analysis`.
 */

import {
  computeTierEffectivePrice,
  type DrawdownModel,
  type MarketplaceOffer,
  type MarketplaceProgramType,
} from "@/modules/challenges/challenge-marketplace-logic";

/* ------------------------------------------------------------------ */
/* Types & Seeds                                                       */
/* ------------------------------------------------------------------ */

export interface CompetitorBenchmarkRecord {
  id: string;
  firmName: string;
  programName: string;
  type: MarketplaceProgramType;
  accountSize: number;
  listPriceUsd: number;
  typicalPromoPct: number;
  phase1TargetPct: number | null;
  phase2TargetPct: number | null;
  dailyLossPct: number;
  maxDrawdownPct: number;
  drawdownModel: DrawdownModel;
  minTradingDays: number;
  maxDurationDays: number; // 0 = unlimited
  maxSplitPct: number;
  payoutCadence: string;
  feeRefund: boolean;
  allowWeekend: boolean;
  allowNews: boolean;
  allowEa: boolean;
  platforms: string[];
  trustScore: number; // 1.0 – 5.0
  lastVerified: string; // yyyy-mm-dd
  notes: string;
  source: "seeded" | "custom";
}

export interface CompetitiveAuditItem {
  id: string;
  action: string;
  summary: string;
  actor: string;
  at: string;
  severity: "info" | "warning" | "critical";
}

export const SEED_COMPETITOR_BENCHMARKS: CompetitorBenchmarkRecord[] = [
  {
    id: "peer-ftmo-2s",
    firmName: "FTMO",
    programName: "2-Step Standard",
    type: "2-step",
    accountSize: 100000,
    listPriceUsd: 590,
    typicalPromoPct: 0,
    phase1TargetPct: 10,
    phase2TargetPct: 5,
    dailyLossPct: 5,
    maxDrawdownPct: 10,
    drawdownModel: "static",
    minTradingDays: 4,
    maxDurationDays: 0,
    maxSplitPct: 90,
    payoutCadence: "Bi-weekly",
    feeRefund: true,
    allowWeekend: false,
    allowNews: false,
    allowEa: true,
    platforms: ["MT5", "cTrader", "DXTrade"],
    trustScore: 4.8,
    lastVerified: "2026-12-20",
    notes: "Industry anchor for trust and payout reliability; rare promo discounts.",
    source: "seeded",
  },
  {
    id: "peer-fn-2s",
    firmName: "FundedNext",
    programName: "Stellar 2-Step",
    type: "2-step",
    accountSize: 100000,
    listPriceUsd: 549,
    typicalPromoPct: 10,
    phase1TargetPct: 8,
    phase2TargetPct: 5,
    dailyLossPct: 5,
    maxDrawdownPct: 10,
    drawdownModel: "static",
    minTradingDays: 5,
    maxDurationDays: 0,
    maxSplitPct: 90,
    payoutCadence: "Bi-weekly",
    feeRefund: true,
    allowWeekend: true,
    allowNews: true,
    allowEa: true,
    platforms: ["MT5", "cTrader"],
    trustScore: 4.6,
    lastVerified: "2026-12-22",
    notes: "Offers 15% challenge-phase profit share bonus; aggressive seasonal coupons.",
    source: "seeded",
  },
  {
    id: "peer-fp-2s",
    firmName: "Funding Pips",
    programName: "2-Step Pro",
    type: "2-step",
    accountSize: 100000,
    listPriceUsd: 499,
    typicalPromoPct: 5,
    phase1TargetPct: 8,
    phase2TargetPct: 5,
    dailyLossPct: 5,
    maxDrawdownPct: 10,
    drawdownModel: "static",
    minTradingDays: 3,
    maxDurationDays: 0,
    maxSplitPct: 90,
    payoutCadence: "Weekly",
    feeRefund: true,
    allowWeekend: true,
    allowNews: true,
    allowEa: false,
    platforms: ["MT5", "TradeLocker"],
    trustScore: 4.5,
    lastVerified: "2026-12-18",
    notes: "Aggressive retail pricing leader with weekly payout positioning.",
    source: "seeded",
  },
  {
    id: "peer-the5ers-2s",
    firmName: "The5ers",
    programName: "High Stakes 2-Step",
    type: "2-step",
    accountSize: 25000,
    listPriceUsd: 165,
    typicalPromoPct: 5,
    phase1TargetPct: 8,
    phase2TargetPct: 5,
    dailyLossPct: 5,
    maxDrawdownPct: 10,
    drawdownModel: "static",
    minTradingDays: 3,
    maxDurationDays: 0,
    maxSplitPct: 100,
    payoutCadence: "Bi-weekly",
    feeRefund: true,
    allowWeekend: true,
    allowNews: false,
    allowEa: true,
    platforms: ["MT5"],
    trustScore: 4.8,
    lastVerified: "2026-12-19",
    notes: "Strong scaling ladder up to 100% split for consistent traders.",
    source: "seeded",
  },
  {
    id: "peer-bright-2s",
    firmName: "BrightFunded",
    programName: "2-Step Evaluation",
    type: "2-step",
    accountSize: 100000,
    listPriceUsd: 495,
    typicalPromoPct: 15,
    phase1TargetPct: 8,
    phase2TargetPct: 5,
    dailyLossPct: 5,
    maxDrawdownPct: 10,
    drawdownModel: "static",
    minTradingDays: 5,
    maxDurationDays: 0,
    maxSplitPct: 90,
    payoutCadence: "Weekly",
    feeRefund: true,
    allowWeekend: true,
    allowNews: true,
    allowEa: true,
    platforms: ["cTrader", "DXTrade"],
    trustScore: 4.4,
    lastVerified: "2026-12-15",
    notes: "Crypto-friendly loyalty token rewards drive repeat purchases.",
    source: "seeded",
  },
  {
    id: "peer-fn-1s",
    firmName: "FundedNext",
    programName: "Stellar 1-Step",
    type: "1-step",
    accountSize: 50000,
    listPriceUsd: 329,
    typicalPromoPct: 10,
    phase1TargetPct: 10,
    phase2TargetPct: null,
    dailyLossPct: 3,
    maxDrawdownPct: 6,
    drawdownModel: "static",
    minTradingDays: 2,
    maxDurationDays: 0,
    maxSplitPct: 90,
    payoutCadence: "Weekly",
    feeRefund: true,
    allowWeekend: true,
    allowNews: true,
    allowEa: true,
    platforms: ["MT5", "cTrader"],
    trustScore: 4.6,
    lastVerified: "2026-12-21",
    notes: "Low 2-day minimum and static 6% DD makes this a tough 1-step benchmark.",
    source: "seeded",
  },
  {
    id: "peer-e8-1s",
    firmName: "E8 Markets",
    programName: "E8 One 1-Step",
    type: "1-step",
    accountSize: 50000,
    listPriceUsd: 358,
    typicalPromoPct: 10,
    phase1TargetPct: 9,
    phase2TargetPct: null,
    dailyLossPct: 4,
    maxDrawdownPct: 6,
    drawdownModel: "eod_trailing",
    minTradingDays: 1,
    maxDurationDays: 0,
    maxSplitPct: 80,
    payoutCadence: "Weekly",
    feeRefund: false,
    allowWeekend: true,
    allowNews: true,
    allowEa: true,
    platforms: ["MT5", "TradeLocker"],
    trustScore: 4.5,
    lastVerified: "2026-12-17",
    notes: "Customizable DD/split sliders create strong conversion on UX.",
    source: "seeded",
  },
  {
    id: "peer-fxify-inst",
    firmName: "FXIFY",
    programName: "Instant Funded",
    type: "instant",
    accountSize: 100000,
    listPriceUsd: 3999,
    typicalPromoPct: 15,
    phase1TargetPct: null,
    phase2TargetPct: null,
    dailyLossPct: 4,
    maxDrawdownPct: 8,
    drawdownModel: "eod_trailing",
    minTradingDays: 0,
    maxDurationDays: 0,
    maxSplitPct: 90,
    payoutCadence: "Weekly",
    feeRefund: false,
    allowWeekend: true,
    allowNews: true,
    allowEa: true,
    platforms: ["MT5", "DXTrade"],
    trustScore: 4.4,
    lastVerified: "2026-12-16",
    notes: "Direct funding with aggressive 15% recurring promo campaigns.",
    source: "seeded",
  },
  {
    id: "peer-the5ers-inst",
    firmName: "The5ers",
    programName: "Hyper Growth Instant",
    type: "instant",
    accountSize: 50000,
    listPriceUsd: 2150,
    typicalPromoPct: 0,
    phase1TargetPct: null,
    phase2TargetPct: null,
    dailyLossPct: 3,
    maxDrawdownPct: 6,
    drawdownModel: "static",
    minTradingDays: 0,
    maxDurationDays: 0,
    maxSplitPct: 100,
    payoutCadence: "Bi-weekly",
    feeRefund: false,
    allowWeekend: true,
    allowNews: true,
    allowEa: true,
    platforms: ["MT5"],
    trustScore: 4.8,
    lastVerified: "2026-12-19",
    notes: "Static drawdown on instant funding commands premium pricing.",
    source: "seeded",
  },
  {
    id: "peer-e8-3s",
    firmName: "E8 Markets",
    programName: "E8 Track 3-Step",
    type: "3-step",
    accountSize: 200000,
    listPriceUsd: 788,
    typicalPromoPct: 10,
    phase1TargetPct: 6,
    phase2TargetPct: 6,
    dailyLossPct: 4,
    maxDrawdownPct: 8,
    drawdownModel: "static",
    minTradingDays: 3,
    maxDurationDays: 0,
    maxSplitPct: 80,
    payoutCadence: "Bi-weekly",
    feeRefund: true,
    allowWeekend: true,
    allowNews: true,
    allowEa: true,
    platforms: ["MT5", "TradeLocker"],
    trustScore: 4.5,
    lastVerified: "2026-12-14",
    notes: "Low upfront ticket for $200K notional capital attracts high volume.",
    source: "seeded",
  },
];

/* ------------------------------------------------------------------ */
/* Pricing Helpers                                                     */
/* ------------------------------------------------------------------ */

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function roundTo(v: number, decimals: number): number {
  const f = Math.pow(10, decimals);
  return Math.round(v * f) / f;
}

export function computeEffectiveFee(
  listPriceUsd: number,
  typicalPromoPct: number,
): number {
  const pct = clamp(typicalPromoPct, 0, 80);
  return Math.max(0, Math.round(listPriceUsd * (1 - pct / 100)));
}

export function computeFeePer10k(feeUsd: number, accountSize: number): number {
  return roundTo((feeUsd / Math.max(accountSize, 1)) * 10000, 2);
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? roundTo((sorted[mid - 1] + sorted[mid]) / 2, 2)
    : sorted[mid];
}

/* ------------------------------------------------------------------ */
/* Live Catalog Matching                                               */
/* ------------------------------------------------------------------ */

export interface OurProgramMatch {
  offer: MarketplaceOffer;
  tierSize: number;
  tierPrice: number;
  effectiveFeeUsd: number;
  feePer10k: number;
  maxSplitPct: number;
  priceDeltaUsd: number; // ours - peer (negative = cheaper!)
  priceDeltaPct: number; // (ourPer10k - peerPer10k) / peerPer10k * 100
}

export function matchOurProgramForBenchmark(
  benchmark: CompetitorBenchmarkRecord,
  ourCatalog: MarketplaceOffer[],
): OurProgramMatch | null {
  const sameType = ourCatalog.filter((o) => o.type === benchmark.type);
  if (sameType.length === 0) return null;

  const offer =
    sameType.find((o) => o.visibility === "live") ?? sameType[0];
  if (offer.sizes.length === 0) return null;

  let bestTier = offer.sizes[0];
  let bestDiff = Math.abs(bestTier.size - benchmark.accountSize);
  for (const s of offer.sizes) {
    const diff = Math.abs(s.size - benchmark.accountSize);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestTier = s;
    }
  }

  const effectiveFeeUsd = computeTierEffectivePrice(
    bestTier.price,
    offer.promoDiscountPct,
  );
  const ourPer10k = computeFeePer10k(effectiveFeeUsd, bestTier.size);
  const peerEff = computeEffectiveFee(
    benchmark.listPriceUsd,
    benchmark.typicalPromoPct,
  );
  const peerPer10k = computeFeePer10k(peerEff, benchmark.accountSize);

  const normalizedOurForBenchmarkSize = roundTo(
    (ourPer10k * benchmark.accountSize) / 10000,
    2,
  );
  const priceDeltaUsd = roundTo(normalizedOurForBenchmarkSize - peerEff, 2);
  const priceDeltaPct =
    peerPer10k > 0
      ? roundTo(((ourPer10k - peerPer10k) / peerPer10k) * 100, 1)
      : 0;

  return {
    offer,
    tierSize: bestTier.size,
    tierPrice: bestTier.price,
    effectiveFeeUsd,
    feePer10k: ourPer10k,
    maxSplitPct: Math.max(...offer.sizes.map((s) => s.splitPct)),
    priceDeltaUsd,
    priceDeltaPct,
  };
}

/* ------------------------------------------------------------------ */
/* Trader Value Score (0–100)                                          */
/* ------------------------------------------------------------------ */

export function computeTraderValueScore(params: {
  feePer10k: number;
  peerMedianFeePer10k: number;
  phase1TargetPct: number | null;
  maxDrawdownPct: number;
  drawdownModel: DrawdownModel;
  minTradingDays: number;
  maxSplitPct: number;
  feeRefund: boolean;
  allowWeekend: boolean;
  allowNews: boolean;
  allowEa: boolean;
}): number {
  // 1. Pricing competitiveness (0..40 pts, centered at 24 pts at median)
  const ratio =
    params.peerMedianFeePer10k > 0
      ? params.feePer10k / params.peerMedianFeePer10k
      : 1;
  const pricePts = clamp(24 + (1 - ratio) * 45, 4, 40);

  // 2. Rules & DD fairness (0..35 pts)
  let rulePts = 0;
  rulePts +=
    params.drawdownModel === "static"
      ? 10
      : params.drawdownModel === "eod_trailing"
        ? 6
        : 2;
  rulePts += clamp(params.maxDrawdownPct * 0.9, 2, 10);
  if (params.phase1TargetPct === null) {
    rulePts += 6; // Instant funding skips evaluation
  } else {
    rulePts += clamp(8 - (params.phase1TargetPct - 6) * 0.9, 1, 8);
  }
  rulePts += clamp(3 - params.minTradingDays * 0.4, 0, 3);
  if (params.allowWeekend) rulePts += 1.5;
  if (params.allowNews) rulePts += 1.5;
  if (params.allowEa) rulePts += 1;
  rulePts = clamp(rulePts, 0, 35);

  // 3. Payout terms (0..25 pts)
  const splitPts = clamp(((params.maxSplitPct - 60) / 40) * 18, 0, 18);
  const refundPts = params.feeRefund ? 7 : 0;
  const payoutPts = clamp(splitPts + refundPts, 0, 25);

  return Math.round(clamp(pricePts + rulePts + payoutPts, 0, 100));
}

/* ------------------------------------------------------------------ */
/* Segment Comparison & Win / Vulnerability Radar                      */
/* ------------------------------------------------------------------ */

export interface SegmentGapItem {
  id: string;
  status: "win" | "parity" | "vulnerability";
  dimension: string;
  summary: string;
}

export interface SegmentComparisonResult {
  segmentType: MarketplaceProgramType;
  peers: CompetitorBenchmarkRecord[];
  peerMedianPer10k: number;
  cheapestPeer: CompetitorBenchmarkRecord | null;
  ourMatch: OurProgramMatch | null;
  ourPriceRank: number | null;
  ourPriceDeltaPct: number | null;
  ourScore: number | null;
  peerAvgScore: number;
  gaps: SegmentGapItem[];
}

export function computeSegmentComparison(
  benchmarks: CompetitorBenchmarkRecord[],
  ourCatalog: MarketplaceOffer[],
  segmentType: MarketplaceProgramType,
): SegmentComparisonResult {
  const peers = benchmarks.filter((b) => b.type === segmentType);
  const peerFeesPer10k = peers.map((p) =>
    computeFeePer10k(
      computeEffectiveFee(p.listPriceUsd, p.typicalPromoPct),
      p.accountSize,
    ),
  );
  const peerMedianPer10k = median(peerFeesPer10k);

  let cheapestPeer: CompetitorBenchmarkRecord | null = null;
  let minFee10k = Infinity;
  peers.forEach((p, idx) => {
    if (peerFeesPer10k[idx] < minFee10k) {
      minFee10k = peerFeesPer10k[idx];
      cheapestPeer = p;
    }
  });

  const peerScores = peers.map((p, idx) =>
    computeTraderValueScore({
      feePer10k: peerFeesPer10k[idx],
      peerMedianFeePer10k: peerMedianPer10k,
      phase1TargetPct: p.phase1TargetPct,
      maxDrawdownPct: p.maxDrawdownPct,
      drawdownModel: p.drawdownModel,
      minTradingDays: p.minTradingDays,
      maxSplitPct: p.maxSplitPct,
      feeRefund: p.feeRefund,
      allowWeekend: p.allowWeekend,
      allowNews: p.allowNews,
      allowEa: p.allowEa,
    }),
  );
  const peerAvgScore =
    peerScores.length > 0
      ? Math.round(peerScores.reduce((a, b) => a + b, 0) / peerScores.length)
      : 0;

  if (peers.length === 0) {
    return {
      segmentType,
      peers: [],
      peerMedianPer10k: 0,
      cheapestPeer: null,
      ourMatch: null,
      ourPriceRank: null,
      ourPriceDeltaPct: null,
      ourScore: null,
      peerAvgScore: 0,
      gaps: [],
    };
  }

  const ourMatch = matchOurProgramForBenchmark(peers[0], ourCatalog);
  if (!ourMatch) {
    return {
      segmentType,
      peers,
      peerMedianPer10k,
      cheapestPeer,
      ourMatch: null,
      ourPriceRank: null,
      ourPriceDeltaPct: null,
      ourScore: null,
      peerAvgScore,
      gaps: [
        {
          id: "missing-offer",
          status: "vulnerability",
          dimension: "Catalog Coverage",
          summary: `We have no active ${segmentType} program live to compete with ${peers.length} peer offers.`,
        },
      ],
    };
  }

  const cheaperPeersCount = peerFeesPer10k.filter(
    (f) => f < ourMatch.feePer10k,
  ).length;
  const ourPriceRank = cheaperPeersCount + 1;
  const ourPriceDeltaPct =
    peerMedianPer10k > 0
      ? roundTo(((ourMatch.feePer10k - peerMedianPer10k) / peerMedianPer10k) * 100, 1)
      : 0;

  const o = ourMatch.offer;
  const ourScore = computeTraderValueScore({
    feePer10k: ourMatch.feePer10k,
    peerMedianFeePer10k: peerMedianPer10k,
    phase1TargetPct: o.phase1TargetPct,
    maxDrawdownPct: o.maxDrawdownPct,
    drawdownModel: o.drawdownModel,
    minTradingDays: o.minTradingDays,
    maxSplitPct: ourMatch.maxSplitPct,
    feeRefund: o.feeRefundOnFirstPayout,
    allowWeekend: o.allowWeekendHolding,
    allowNews: o.allowNewsTrading,
    allowEa: o.allowEaCopy,
  });

  const avgMaxDd = roundTo(
    peers.reduce((s, p) => s + p.maxDrawdownPct, 0) / peers.length,
    1,
  );
  const avgMinDays = roundTo(
    peers.reduce((s, p) => s + p.minTradingDays, 0) / peers.length,
    1,
  );
  const avgSplit = roundTo(
    peers.reduce((s, p) => s + p.maxSplitPct, 0) / peers.length,
    1,
  );
  const staticCount = peers.filter((p) => p.drawdownModel === "static").length;
  const refundCount = peers.filter((p) => p.feeRefund).length;

  const gaps: SegmentGapItem[] = [
    {
      id: "pricing",
      status:
        ourPriceDeltaPct <= -5
          ? "win"
          : ourPriceDeltaPct >= 5
            ? "vulnerability"
            : "parity",
      dimension: "Pricing ($/10K)",
      summary: `Ours $${ourMatch.feePer10k}/10K vs peer median $${peerMedianPer10k}/10K (${ourPriceDeltaPct > 0 ? "+" : ""}${ourPriceDeltaPct}% · Rank #${ourPriceRank}/${peers.length + 1}).`,
    },
    {
      id: "drawdown",
      status:
        o.maxDrawdownPct > avgMaxDd ||
        (o.drawdownModel === "static" && staticCount < peers.length)
          ? "win"
          : o.maxDrawdownPct < avgMaxDd ||
              (o.drawdownModel !== "static" && staticCount >= peers.length / 2)
            ? "vulnerability"
            : "parity",
      dimension: "Drawdown & Model",
      summary: `Ours ${o.maxDrawdownPct}% (${o.drawdownModel.replace("_", " ")}) vs peer avg ${avgMaxDd}% (${staticCount}/${peers.length} static).`,
    },
    {
      id: "min-days",
      status:
        o.minTradingDays < avgMinDays
          ? "win"
          : o.minTradingDays > avgMinDays + 1
            ? "vulnerability"
            : "parity",
      dimension: "Min Trading Days",
      summary: `Ours ${o.minTradingDays}d vs peer average ${avgMinDays}d.`,
    },
    {
      id: "split",
      status:
        ourMatch.maxSplitPct > avgSplit
          ? "win"
          : ourMatch.maxSplitPct < avgSplit - 2
            ? "vulnerability"
            : "parity",
      dimension: "Max Profit Split",
      summary: `Ours up to ${ourMatch.maxSplitPct}% vs peer average ${avgSplit}%.`,
    },
    {
      id: "refund",
      status:
        o.feeRefundOnFirstPayout && refundCount < peers.length
          ? "win"
          : !o.feeRefundOnFirstPayout && refundCount > peers.length / 2
            ? "vulnerability"
            : "parity",
      dimension: "Fee Refund on Payout",
      summary: `${o.feeRefundOnFirstPayout ? "Refundable" : "Non-refundable"} vs ${refundCount}/${peers.length} peers offering refund.`,
    },
    {
      id: "permissions",
      status:
        o.allowWeekendHolding && o.allowNewsTrading && o.allowEaCopy
          ? "win"
          : !o.allowWeekendHolding && !o.allowNewsTrading
            ? "vulnerability"
            : "parity",
      dimension: "Trading Permissions",
      summary: `Weekend: ${o.allowWeekendHolding ? "Yes" : "No"} · News: ${o.allowNewsTrading ? "Yes" : "No"} · EA: ${o.allowEaCopy ? "Yes" : "No"}.`,
    },
  ];

  return {
    segmentType,
    peers,
    peerMedianPer10k,
    cheapestPeer,
    ourMatch,
    ourPriceRank,
    ourPriceDeltaPct,
    ourScore,
    peerAvgScore,
    gaps,
  };
}

/* ------------------------------------------------------------------ */
/* Counter-Offer & Margin Simulator                                    */
/* ------------------------------------------------------------------ */

export interface CounterOfferSimulationResult {
  proposedPer10k: number;
  peerMedianPer10k: number;
  newMarketRank: number;
  totalInSegment: number;
  deltaVsMedianPct: number;
  estimatedConversionLiftPct: number;
  estimatedPassRatePct: number;
  marginIndexDeltaPct: number;
  recommendation: "accretive" | "neutral" | "margin-dilutive";
}

export function simulateCounterOffer(params: {
  peersInSegment: CompetitorBenchmarkRecord[];
  accountSize: number;
  baseOurFee: number;
  proposedFee: number;
  baseTargetPct: number;
  proposedTargetPct: number;
  baseMaxDdPct: number;
  proposedMaxDdPct: number;
  proposedSplitPct: number;
}): CounterOfferSimulationResult {
  const peerFees10k = params.peersInSegment.map((p) =>
    computeFeePer10k(
      computeEffectiveFee(p.listPriceUsd, p.typicalPromoPct),
      p.accountSize,
    ),
  );
  const peerMedianPer10k = median(peerFees10k);
  const proposedPer10k = computeFeePer10k(
    params.proposedFee,
    params.accountSize,
  );
  const cheaperPeers = peerFees10k.filter((f) => f < proposedPer10k).length;
  const newMarketRank = cheaperPeers + 1;
  const deltaVsMedianPct =
    peerMedianPer10k > 0
      ? roundTo(((proposedPer10k - peerMedianPer10k) / peerMedianPer10k) * 100, 1)
      : 0;

  // Deterministic elasticity model
  const feeChangePct =
    params.baseOurFee > 0
      ? (params.proposedFee - params.baseOurFee) / params.baseOurFee
      : 0;
  const targetDiff = params.baseTargetPct - params.proposedTargetPct; // positive = easier
  const ddDiff = params.proposedMaxDdPct - params.baseMaxDdPct; // positive = looser

  const estimatedConversionLiftPct = roundTo(
    clamp(-feeChangePct * 120 + targetDiff * 3.5 + ddDiff * 2.5, -45, 75),
    1,
  );

  // Calibrated pass rate baseline ~10% for standard target/DD ratio
  const targetSafe = Math.max(1, params.proposedTargetPct);
  const ddSafe = Math.max(1, params.proposedMaxDdPct);
  const estimatedPassRatePct = roundTo(
    clamp(10 * (ddSafe / targetSafe) * 0.85, 3, 35),
    1,
  );

  const basePassRate = clamp(
    10 * (Math.max(1, params.baseMaxDdPct) / Math.max(1, params.baseTargetPct)) * 0.85,
    3,
    35,
  );
  // Simplified expected net margin per 100 visitors proxy
  const baseUnitRev = params.baseOurFee * (1 - basePassRate * 0.01 * 0.55);
  const nextUnitRev =
    params.proposedFee *
    (1 - (estimatedPassRatePct * 0.01 * (params.proposedSplitPct / 80)) * 0.55);
  const baseExpected = Math.max(1, baseUnitRev * 100);
  const nextExpected = nextUnitRev * (100 + estimatedConversionLiftPct);
  const marginIndexDeltaPct = roundTo(
    ((nextExpected - baseExpected) / baseExpected) * 100,
    1,
  );

  const recommendation: "accretive" | "neutral" | "margin-dilutive" =
    marginIndexDeltaPct >= 3
      ? "accretive"
      : marginIndexDeltaPct <= -5
        ? "margin-dilutive"
        : "neutral";

  return {
    proposedPer10k,
    peerMedianPer10k,
    newMarketRank,
    totalInSegment: params.peersInSegment.length + 1,
    deltaVsMedianPct,
    estimatedConversionLiftPct,
    estimatedPassRatePct,
    marginIndexDeltaPct,
    recommendation,
  };
}

/* ------------------------------------------------------------------ */
/* KPIs, Validation & CSV                                              */
/* ------------------------------------------------------------------ */

export interface CompetitiveKpis {
  trackedPeersCount: number;
  uniqueFirmsCount: number;
  avgPriceAdvantagePct: number;
  competitivenessIndex: number;
  vulnerabilitiesCount: number;
  winsCount: number;
}

export function computeCompetitiveKpis(
  benchmarks: CompetitorBenchmarkRecord[],
  ourCatalog: MarketplaceOffer[],
): CompetitiveKpis {
  const uniqueFirms = new Set(benchmarks.map((b) => b.firmName.toLowerCase()));
  const deltas: number[] = [];
  for (const b of benchmarks) {
    const m = matchOurProgramForBenchmark(b, ourCatalog);
    if (m) deltas.push(m.priceDeltaPct);
  }
  const avgPriceAdvantagePct =
    deltas.length > 0
      ? roundTo(deltas.reduce((a, b) => a + b, 0) / deltas.length, 1)
      : 0;

  const segments: MarketplaceProgramType[] = ["2-step", "1-step", "3-step", "instant"];
  let scoreSum = 0;
  let scoreCount = 0;
  let vulnerabilitiesCount = 0;
  let winsCount = 0;

  for (const seg of segments) {
    const cmp = computeSegmentComparison(benchmarks, ourCatalog, seg);
    if (cmp.ourScore !== null) {
      scoreSum += cmp.ourScore;
      scoreCount += 1;
    }
    vulnerabilitiesCount += cmp.gaps.filter((g) => g.status === "vulnerability").length;
    winsCount += cmp.gaps.filter((g) => g.status === "win").length;
  }

  return {
    trackedPeersCount: benchmarks.length,
    uniqueFirmsCount: uniqueFirms.size,
    avgPriceAdvantagePct,
    competitivenessIndex: scoreCount > 0 ? Math.round(scoreSum / scoreCount) : 0,
    vulnerabilitiesCount,
    winsCount,
  };
}

export function validateCompetitorForm(
  draft: Partial<CompetitorBenchmarkRecord>,
): string[] {
  const errors: string[] = [];
  if (!draft.firmName?.trim()) errors.push("Firm name is required.");
  if (!draft.programName?.trim()) errors.push("Program name is required.");
  if (!draft.accountSize || draft.accountSize < 1000) {
    errors.push("Account size must be at least $1,000.");
  }
  if (!draft.listPriceUsd || draft.listPriceUsd <= 0) {
    errors.push("List price must be greater than $0.");
  }
  if (
    draft.typicalPromoPct != null &&
    (draft.typicalPromoPct < 0 || draft.typicalPromoPct > 80)
  ) {
    errors.push("Typical promo % must be between 0 and 80.");
  }
  if (!draft.dailyLossPct || draft.dailyLossPct <= 0) {
    errors.push("Daily loss % must be greater than 0.");
  }
  if (
    draft.maxDrawdownPct == null ||
    draft.dailyLossPct == null ||
    draft.maxDrawdownPct < draft.dailyLossPct
  ) {
    errors.push("Max drawdown % must be >= daily loss %.");
  }
  if (
    draft.maxSplitPct == null ||
    draft.maxSplitPct < 50 ||
    draft.maxSplitPct > 100
  ) {
    errors.push("Max profit split % must be between 50 and 100.");
  }
  if (
    draft.trustScore == null ||
    draft.trustScore < 1 ||
    draft.trustScore > 5
  ) {
    errors.push("Trust score must be between 1.0 and 5.0.");
  }
  return errors;
}

export function buildCompetitiveCsvRows(
  benchmarks: CompetitorBenchmarkRecord[],
  ourCatalog: MarketplaceOffer[],
): Record<string, string | number>[] {
  return benchmarks.map((b) => {
    const peerEff = computeEffectiveFee(b.listPriceUsd, b.typicalPromoPct);
    const peerPer10k = computeFeePer10k(peerEff, b.accountSize);
    const match = matchOurProgramForBenchmark(b, ourCatalog);
    return {
      Firm: b.firmName,
      Program: b.programName,
      Type: b.type,
      "Account Size ($)": b.accountSize,
      "Peer List ($)": b.listPriceUsd,
      "Peer Promo (%)": b.typicalPromoPct,
      "Peer Effective ($)": peerEff,
      "Peer $/10K": peerPer10k,
      "Our Program": match ? match.offer.name : "No live match",
      "Our $/10K": match ? match.feePer10k : "—",
      "Price Delta (%)": match ? match.priceDeltaPct : "—",
      "Daily DD (%)": b.dailyLossPct,
      "Max DD (%)": b.maxDrawdownPct,
      "DD Model": b.drawdownModel,
      "Max Split (%)": b.maxSplitPct,
      "Trust Score": b.trustScore,
      "Last Verified": b.lastVerified,
    };
  });
}
