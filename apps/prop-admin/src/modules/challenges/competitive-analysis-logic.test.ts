import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { SEED_MARKETPLACE_OFFERS } from "@/modules/challenges/challenge-marketplace-logic";
import {
  SEED_COMPETITOR_BENCHMARKS,
  buildCompetitiveCsvRows,
  computeCompetitiveKpis,
  computeEffectiveFee,
  computeFeePer10k,
  computeSegmentComparison,
  computeTraderValueScore,
  matchOurProgramForBenchmark,
  simulateCounterOffer,
  validateCompetitorForm,
} from "@/modules/challenges/competitive-analysis-logic";

describe("competitive-analysis-logic", () => {
  it("matches live marketplace offers and computes $/10K fee deltas accurately", () => {
    assert.equal(computeEffectiveFee(549, 10), 494);
    assert.equal(computeFeePer10k(500, 100000), 50);

    const ftmo = SEED_COMPETITOR_BENCHMARKS.find((b) => b.id === "peer-ftmo-2s")!;
    const match = matchOurProgramForBenchmark(ftmo, SEED_MARKETPLACE_OFFERS);
    assert.ok(match);
    assert.equal(match.offer.name, "2-Step Standard");
    assert.equal(match.tierSize, 100000);
    assert.equal(match.effectiveFeeUsd, 549);
    assert.ok(match.priceDeltaPct < 0); // $549 < $590

    const track3s = SEED_COMPETITOR_BENCHMARKS.find((b) => b.id === "peer-e8-3s")!;
    assert.equal(matchOurProgramForBenchmark(track3s, SEED_MARKETPLACE_OFFERS), null);
  });

  it("rewards cheaper pricing, static drawdown, higher splits, and refundable fees in Trader Value Score", () => {
    const strong = computeTraderValueScore({
      feePer10k: 42,
      peerMedianFeePer10k: 55,
      phase1TargetPct: 6,
      maxDrawdownPct: 10,
      drawdownModel: "static",
      minTradingDays: 2,
      maxSplitPct: 95,
      feeRefund: true,
      allowWeekend: true,
      allowNews: true,
      allowEa: true,
    });
    const weak = computeTraderValueScore({
      feePer10k: 75,
      peerMedianFeePer10k: 55,
      phase1TargetPct: 12,
      maxDrawdownPct: 5,
      drawdownModel: "intraday_trailing",
      minTradingDays: 10,
      maxSplitPct: 70,
      feeRefund: false,
      allowWeekend: false,
      allowNews: false,
      allowEa: false,
    });
    assert.ok(strong > weak);
    assert.ok(strong <= 100 && weak >= 0);
  });

  it("computes segment comparison median, rank, and Win/Vulnerability gaps", () => {
    const twoStep = computeSegmentComparison(
      SEED_COMPETITOR_BENCHMARKS,
      SEED_MARKETPLACE_OFFERS,
      "2-step",
    );
    assert.ok(twoStep.peers.length >= 4);
    assert.ok(twoStep.ourMatch);
    assert.ok(twoStep.ourPriceRank !== null);
    assert.ok(twoStep.ourScore !== null);
    assert.ok(twoStep.gaps.length === 6);

    const threeStep = computeSegmentComparison(
      SEED_COMPETITOR_BENCHMARKS,
      SEED_MARKETPLACE_OFFERS,
      "3-step",
    );
    assert.equal(threeStep.ourMatch, null);
    assert.equal(threeStep.gaps[0].status, "vulnerability");
  });

  it("simulates counter-offer conversion lift and flags extreme margin dilution", () => {
    const peers = SEED_COMPETITOR_BENCHMARKS.filter((b) => b.type === "2-step");
    const cut = simulateCounterOffer({
      peersInSegment: peers,
      accountSize: 100000,
      baseOurFee: 549,
      proposedFee: 399,
      baseTargetPct: 8,
      proposedTargetPct: 8,
      baseMaxDdPct: 10,
      proposedMaxDdPct: 10,
      proposedSplitPct: 85,
    });
    const extreme = simulateCounterOffer({
      peersInSegment: peers,
      accountSize: 100000,
      baseOurFee: 549,
      proposedFee: 150,
      baseTargetPct: 8,
      proposedTargetPct: 4,
      baseMaxDdPct: 10,
      proposedMaxDdPct: 15,
      proposedSplitPct: 95,
    });
    assert.equal(cut.newMarketRank, 1);
    assert.ok(cut.estimatedConversionLiftPct > 0);
    assert.equal(extreme.recommendation, "margin-dilutive");
  });

  it("computes portfolio KPIs, validates peer forms, and builds CSV rows", () => {
    const kpis = computeCompetitiveKpis(
      SEED_COMPETITOR_BENCHMARKS,
      SEED_MARKETPLACE_OFFERS,
    );
    assert.equal(kpis.trackedPeersCount, SEED_COMPETITOR_BENCHMARKS.length);
    assert.ok(kpis.uniqueFirmsCount >= 5);
    assert.ok(kpis.competitivenessIndex > 0);

    assert.equal(validateCompetitorForm(SEED_COMPETITOR_BENCHMARKS[0]).length, 0);
    const bad = validateCompetitorForm({
      firmName: "",
      programName: "",
      accountSize: 500,
      listPriceUsd: 0,
      dailyLossPct: 10,
      maxDrawdownPct: 5,
      maxSplitPct: 40,
      trustScore: 6,
    });
    assert.ok(bad.length >= 6);

    const csv = buildCompetitiveCsvRows(
      SEED_COMPETITOR_BENCHMARKS,
      SEED_MARKETPLACE_OFFERS,
    );
    assert.equal(csv.length, SEED_COMPETITOR_BENCHMARKS.length);
    assert.equal(csv[0].Firm, "FTMO");
  });
});
