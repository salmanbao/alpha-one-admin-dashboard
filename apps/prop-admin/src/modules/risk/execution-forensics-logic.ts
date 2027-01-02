/**
 * Pure SSR-safe domain logic for the Tick-Level Execution & Slippage Forensics
 * console (`?view=execution-forensics`).
 *
 * Zero React imports, zero DOM access, and zero `Math.random()` so every
 * calculation is deterministic and unit-testable under `node:test`.
 */

import type {
  ExecutionForensicCase,
  NewsEmbargoEvent,
} from "@/lib/platform/trader-desk-store";

export interface ForensicPolicyConfig {
  maxFairLpDeviationPips: number;
  spreadSpikeMultiplier: number;
  latencyArbMarkoutPips: number;
  minRefundExcessPips: number;
  autoRefundCapUsd: number;
  newsWindowMinutes: number;
}

export const DEFAULT_FORENSIC_POLICY: ForensicPolicyConfig = {
  maxFairLpDeviationPips: 1.5,
  spreadSpikeMultiplier: 2.5,
  latencyArbMarkoutPips: 1.2,
  minRefundExcessPips: 0.5,
  autoRefundCapUsd: 2500,
  newsWindowMinutes: 2,
};

export interface TickForensicRow {
  offsetMs: number;
  bid: number;
  ask: number;
  brokerMid: number;
  lpMid: number;
  spreadPips: number;
  lpBasisPips: number;
  isExecutionTick: boolean;
  isSpreadSpike: boolean;
}

export interface HoldTimeBucket {
  label: string;
  pct: number;
  trades: number;
  toxic: boolean;
}

export interface MatchedNewsWindow {
  eventId: string;
  title: string;
  currency: string;
  impact: "high" | "medium";
  deltaSeconds: number;
}

export type ForensicClassification =
  | "off_market_spike"
  | "fair_market_fill"
  | "news_volatility"
  | "toxic_latency_arb";

export interface ExecutionForensicAnalysis {
  slippagePips: number;
  lpDeviationPips: number;
  adverseUsd: number;
  lpVerifiedFair: boolean;
  recommendedRefundUsd: number;
  requiresSupervisorApproval: boolean;
  baselineSpreadPips: number;
  executionSpreadPips: number;
  spreadExpansionRatio: number;
  spreadSpikeDetected: boolean;
  maxLpBasisPips: number;
  postFillMarkoutPips: number;
  postFillMarkoutUsd: number;
  latencyArbSuspected: boolean;
  classification: ForensicClassification;
  classificationLabel: string;
  classificationSummary: string;
  tickRows: TickForensicRow[];
  holdTimeBuckets: HoldTimeBucket[];
  lt30sRatioPct: number;
  lt30sFillCount: number;
  matchedNews: MatchedNewsWindow | null;
}

function stableHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function symbolMatchesCurrency(symbol: string, currency: string): boolean {
  const sym = symbol.toUpperCase();
  const ccy = currency.toUpperCase();
  if (sym.includes(ccy)) return true;
  if (ccy === "USD" && (sym.includes("XAU") || sym.includes("XAG") || sym.includes("US30") || sym.includes("NAS100") || sym.includes("SPX"))) {
    return true;
  }
  return false;
}

function deriveHoldTimeBuckets(
  forensicCase: ExecutionForensicCase,
  latencyArbSuspected: boolean,
): { buckets: HoldTimeBucket[]; lt30sRatioPct: number; lt30sFillCount: number } {
  const seed = stableHash(`${forensicCase.id}:${forensicCase.accountId}`);
  const totalFills = 40 + (seed % 48); // 40..87 fills

  let pctLt15 = latencyArbSuspected ? 22 + (seed % 14) : 4 + (seed % 12);
  let pct15to30 = latencyArbSuspected ? 18 + ((seed >> 3) % 12) : 8 + ((seed >> 3) % 14);
  let pct30to5m = 26 + ((seed >> 6) % 18);
  let pctGt5m = 100 - pctLt15 - pct15to30 - pct30to5m;

  if (pctGt5m < 8) {
    const deficit = 8 - pctGt5m;
    pct30to5m = Math.max(10, pct30to5m - deficit);
    pctGt5m = 100 - pctLt15 - pct15to30 - pct30to5m;
  }

  const tradesLt15 = Math.round((totalFills * pctLt15) / 100);
  const trades15to30 = Math.round((totalFills * pct15to30) / 100);
  const trades30to5m = Math.round((totalFills * pct30to5m) / 100);
  const tradesGt5m = Math.max(0, totalFills - tradesLt15 - trades15to30 - trades30to5m);

  const buckets: HoldTimeBucket[] = [
    { label: "< 15s (Latency Arb Flag)", pct: pctLt15, trades: tradesLt15, toxic: true },
    { label: "15s - 30s (Ultra-Scalp)", pct: pct15to30, trades: trades15to30, toxic: true },
    { label: "30s - 5m (Intraday)", pct: pct30to5m, trades: trades30to5m, toxic: false },
    { label: "> 5m (Structured Hold)", pct: pctGt5m, trades: tradesGt5m, toxic: false },
  ];

  return {
    buckets,
    lt30sRatioPct: pctLt15 + pct15to30,
    lt30sFillCount: tradesLt15 + trades15to30,
  };
}

export function analyzeExecutionForensics(
  forensicCase: ExecutionForensicCase,
  policy: ForensicPolicyConfig,
  newsEmbargoes: NewsEmbargoEvent[],
): ExecutionForensicAnalysis {
  const dir = forensicCase.side === "BUY" ? 1 : -1;
  const pipSize = forensicCase.pipSize > 0 ? forensicCase.pipSize : 0.0001;

  // Directional slippage (positive = worse fill for trader)
  const rawSlip = (forensicCase.executedPrice - forensicCase.requestedPrice) * dir;
  const rawLpDev = (forensicCase.executedPrice - forensicCase.lpReferencePrice) * dir;
  const slippagePips = Number((rawSlip / pipSize).toFixed(1));
  const lpDeviationPips = Number((rawLpDev / pipSize).toFixed(1));
  const adverseUsd = Number(
    Math.max(0, slippagePips * forensicCase.pipValuePerLotUsd * forensicCase.lots).toFixed(2),
  );

  const lpVerifiedFair = lpDeviationPips <= policy.maxFairLpDeviationPips;
  const excessPips = Math.max(0, lpDeviationPips - policy.minRefundExcessPips);
  const recommendedRefundUsd = lpVerifiedFair
    ? 0
    : Number((excessPips * forensicCase.pipValuePerLotUsd * forensicCase.lots).toFixed(2));
  const requiresSupervisorApproval = recommendedRefundUsd >= policy.autoRefundCapUsd;

  // Baseline spread from pre-fill ticks (offsetMs < 0)
  const preFillTicks = forensicCase.ticks.filter((t) => t.offsetMs < 0);
  const spreadSource = preFillTicks.length > 0 ? preFillTicks : forensicCase.ticks;
  const avgPreSpread =
    spreadSource.length > 0
      ? spreadSource.reduce((sum, t) => sum + (t.ask - t.bid) / pipSize, 0) /
        spreadSource.length
      : 0;
  const baselineSpreadPips = Number(Math.max(0, avgPreSpread).toFixed(1));

  const execTick =
    forensicCase.ticks.find((t) => t.offsetMs === 0) ?? forensicCase.ticks[0] ?? null;
  const executionSpreadPips = execTick
    ? Number(((execTick.ask - execTick.bid) / pipSize).toFixed(1))
    : baselineSpreadPips;

  const spreadExpansionRatio =
    baselineSpreadPips > 0
      ? Number((executionSpreadPips / baselineSpreadPips).toFixed(2))
      : 1;
  const spreadSpikeDetected =
    spreadExpansionRatio >= policy.spreadSpikeMultiplier;

  // Per-tick rows
  const tickRows: TickForensicRow[] = forensicCase.ticks.map((t) => {
    const brokerMid = (t.bid + t.ask) / 2;
    const spreadPips = Number(((t.ask - t.bid) / pipSize).toFixed(1));
    const lpBasisPips = Number(((brokerMid - t.lpMid) / pipSize).toFixed(2));
    const isSpreadSpike =
      baselineSpreadPips > 0 &&
      spreadPips / baselineSpreadPips >= policy.spreadSpikeMultiplier;
    return {
      offsetMs: t.offsetMs,
      bid: t.bid,
      ask: t.ask,
      brokerMid: Number(brokerMid.toFixed(5)),
      lpMid: t.lpMid,
      spreadPips,
      lpBasisPips,
      isExecutionTick: t.offsetMs === 0,
      isSpreadSpike,
    };
  });

  const maxLpBasisPips =
    tickRows.length > 0
      ? Number(
          Math.max(...tickRows.map((r) => Math.abs(r.lpBasisPips))).toFixed(2),
        )
      : 0;

  // Post-fill markout (positive = LP moved in trader's favor after fill)
  const postTicks = forensicCase.ticks
    .filter((t) => t.offsetMs > 0)
    .sort((a, b) => a.offsetMs - b.offsetMs);
  const lastPostTick = postTicks[postTicks.length - 1] ?? null;
  const postFillMarkoutPips = lastPostTick
    ? Number((((lastPostTick.lpMid - forensicCase.executedPrice) * dir) / pipSize).toFixed(1))
    : 0;
  const postFillMarkoutUsd = Number(
    (postFillMarkoutPips * forensicCase.pipValuePerLotUsd * forensicCase.lots).toFixed(2),
  );
  const latencyArbSuspected =
    postFillMarkoutPips >= policy.latencyArbMarkoutPips && lpVerifiedFair;

  // Match against active red-folder / medium news embargo calendar
  const fillMs = Date.parse(forensicCase.timestampMsUtc);
  let matchedNews: MatchedNewsWindow | null = null;
  if (Number.isFinite(fillMs)) {
    const windowSec = policy.newsWindowMinutes * 60;
    let bestDelta = Number.POSITIVE_INFINITY;
    for (const ev of newsEmbargoes) {
      if (!ev.active) continue;
      if (!symbolMatchesCurrency(forensicCase.symbol, ev.currency)) continue;
      const evMs = Date.parse(ev.scheduledUtc);
      if (!Number.isFinite(evMs)) continue;
      const deltaSeconds = Math.round(Math.abs(fillMs - evMs) / 1000);
      if (deltaSeconds <= windowSec && deltaSeconds < bestDelta) {
        bestDelta = deltaSeconds;
        matchedNews = {
          eventId: ev.id,
          title: ev.title,
          currency: ev.currency,
          impact: ev.impact,
          deltaSeconds,
        };
      }
    }
  }

  // Classify root cause
  let classification: ForensicClassification;
  let classificationLabel: string;
  let classificationSummary: string;

  if (!lpVerifiedFair || spreadSpikeDetected) {
    classification = "off_market_spike";
    classificationLabel = "Off-Market Spike";
    classificationSummary = !lpVerifiedFair
      ? `Fill deviated ${lpDeviationPips.toFixed(1)}p worse than LP reference (cap ${policy.maxFairLpDeviationPips}p) with ${spreadExpansionRatio.toFixed(2)}x spread expansion.`
      : `Broker spread expanded ${spreadExpansionRatio.toFixed(2)}x over pre-fill baseline (>= ${policy.spreadSpikeMultiplier}x spike rule).`;
  } else if (latencyArbSuspected) {
    classification = "toxic_latency_arb";
    classificationLabel = "Toxic Latency Arb";
    classificationSummary = `Post-fill LP markout moved +${postFillMarkoutPips.toFixed(1)}p in trader favor within ${lastPostTick?.offsetMs ?? 0}ms — inspect for latency arbitrage.`;
  } else if (matchedNews) {
    classification = "news_volatility";
    classificationLabel = "News Volatility";
    classificationSummary = `Fill occurred ${matchedNews.deltaSeconds}s from ${matchedNews.title} (${matchedNews.currency}) and aligned with LP reference.`;
  } else {
    classification = "fair_market_fill";
    classificationLabel = "Fair Market Fill";
    classificationSummary = `Execution aligned within ${lpDeviationPips.toFixed(1)}p of LP reference with normal ${spreadExpansionRatio.toFixed(2)}x spread ratio.`;
  }

  const { buckets, lt30sRatioPct, lt30sFillCount } = deriveHoldTimeBuckets(
    forensicCase,
    latencyArbSuspected,
  );

  return {
    slippagePips,
    lpDeviationPips,
    adverseUsd,
    lpVerifiedFair,
    recommendedRefundUsd,
    requiresSupervisorApproval,
    baselineSpreadPips,
    executionSpreadPips,
    spreadExpansionRatio,
    spreadSpikeDetected,
    maxLpBasisPips,
    postFillMarkoutPips,
    postFillMarkoutUsd,
    latencyArbSuspected,
    classification,
    classificationLabel,
    classificationSummary,
    tickRows,
    holdTimeBuckets: buckets,
    lt30sRatioPct,
    lt30sFillCount,
    matchedNews,
  };
}

export function validateForensicAction(input: {
  action: "refund_approved" | "position_restored" | "rejected_fair_fill" | "toxic_deduction";
  rationale: string;
  amountUsd?: number;
}): string | null {
  const trimmed = input.rationale.trim();
  if (trimmed.length < 8) {
    return "An audit rationale of at least 8 characters is required.";
  }
  if (input.action === "refund_approved" || input.action === "toxic_deduction") {
    if (
      input.amountUsd === undefined ||
      !Number.isFinite(input.amountUsd) ||
      input.amountUsd <= 0
    ) {
      return "Adjustment amount must be a positive USD figure.";
    }
  }
  return null;
}

export function buildForensicEvidencePacketText(
  forensicCase: ExecutionForensicCase,
  analysis: ExecutionForensicAnalysis,
  canonicalSymbol: string,
  currency = "USD",
): string {
  const lines: string[] = [
    `=== EXECUTION FORENSIC EVIDENCE PACKET ===`,
    `Dispute Ref: ${forensicCase.disputeRef} (${forensicCase.id})`,
    `Trader: ${forensicCase.traderName} (${forensicCase.traderId})`,
    `Account: ${forensicCase.accountId} | Cluster: ${forensicCase.serverCluster}`,
    `Instrument: ${canonicalSymbol} (Raw: ${forensicCase.symbol}) | ${forensicCase.side} ${forensicCase.lots}L (${forensicCase.orderType})`,
    `Fill Time (UTC): ${forensicCase.timestampMsUtc}`,
    ``,
    `--- Pricing & LP Verification ---`,
    `Requested Price:   ${forensicCase.requestedPrice}`,
    `Executed Price:    ${forensicCase.executedPrice}`,
    `LP Reference:      ${forensicCase.lpReferencePrice}`,
    `Observed Slippage: ${analysis.slippagePips.toFixed(1)} pips (Adverse: ${currency} ${analysis.adverseUsd.toFixed(2)})`,
    `LP Deviation:      ${analysis.lpDeviationPips.toFixed(1)} pips (${analysis.lpVerifiedFair ? "FAIR" : "ANOMALY"})`,
    `Spread Expansion:  ${analysis.baselineSpreadPips.toFixed(1)}p -> ${analysis.executionSpreadPips.toFixed(1)}p (${analysis.spreadExpansionRatio.toFixed(2)}x)`,
    `Max LP Basis:      ${analysis.maxLpBasisPips.toFixed(2)} pips`,
    `Post-Fill Markout: ${analysis.postFillMarkoutPips >= 0 ? "+" : ""}${analysis.postFillMarkoutPips.toFixed(1)} pips (${currency} ${analysis.postFillMarkoutUsd.toFixed(2)})`,
    `Classification:    ${analysis.classificationLabel.toUpperCase()}`,
    `Summary:           ${analysis.classificationSummary}`,
    `Rec. Refund:       ${currency} ${analysis.recommendedRefundUsd.toFixed(2)}`,
    ``,
    `--- Millisecond Tick Snapshot ---`,
  ];

  for (const row of analysis.tickRows) {
    const tag = row.isExecutionTick
      ? "EXEC "
      : row.isSpreadSpike
        ? "SPIKE"
        : "TICK ";
    lines.push(
      `[${tag}] ${row.offsetMs >= 0 ? "+" : ""}${row.offsetMs}ms | Bid ${row.bid} | Ask ${row.ask} | Spr ${row.spreadPips.toFixed(1)}p | Mid ${row.brokerMid} | LP ${row.lpMid} | Basis ${row.lpBasisPips.toFixed(2)}p`,
    );
  }

  if (analysis.matchedNews) {
    lines.push(
      ``,
      `Matched News Event: ${analysis.matchedNews.title} (${analysis.matchedNews.currency}, ${analysis.matchedNews.impact}) Δ=${analysis.matchedNews.deltaSeconds}s`,
    );
  }

  if (forensicCase.resolutionNote) {
    lines.push(``, `Resolution Note: ${forensicCase.resolutionNote}`);
  }

  return lines.join("\n");
}

export function buildForensicProofCsvRows(
  forensicCase: ExecutionForensicCase,
  analysis: ExecutionForensicAnalysis,
  canonicalSymbol: string,
): Record<string, string | number>[] {
  return analysis.tickRows.map((row) => ({
    disputeRef: forensicCase.disputeRef,
    accountId: forensicCase.accountId,
    trader: forensicCase.traderName,
    rawSymbol: forensicCase.symbol,
    canonicalSymbol,
    side: forensicCase.side,
    lots: forensicCase.lots,
    serverCluster: forensicCase.serverCluster,
    fillTimestampMsUtc: forensicCase.timestampMsUtc,
    offsetMs: row.offsetMs,
    brokerBid: row.bid,
    brokerAsk: row.ask,
    brokerMid: row.brokerMid,
    spreadPips: row.spreadPips,
    lpReferenceMid: row.lpMid,
    lpBasisPips: row.lpBasisPips,
    isSpreadSpike: row.isSpreadSpike ? "YES" : "NO",
    requestedPrice: forensicCase.requestedPrice,
    executedPrice: forensicCase.executedPrice,
    lpDeviationPips: analysis.lpDeviationPips,
    spreadExpansionRatio: analysis.spreadExpansionRatio,
    postFillMarkoutPips: analysis.postFillMarkoutPips,
    classification: analysis.classification,
    lpVerifiedFair: analysis.lpVerifiedFair ? "YES" : "NO",
    recommendedRefundUsd: analysis.recommendedRefundUsd,
    matchedNews: analysis.matchedNews?.title ?? "",
  }));
}
