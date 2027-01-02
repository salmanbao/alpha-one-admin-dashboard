import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_SCORING_MODEL,
  buildTraderRiskCsvRows,
  computeFleetBandDistribution,
  scoreTraderWithContext,
  validateOverrideRationale,
  validateScoringModelConfig,
} from "./trader-risk-scoring-logic";
import type { Trader } from "@/lib/platform/mock-data";

const HEALTHY_FUNDED: Trader = {
  id: "tr-clean",
  tenantId: "t1",
  name: "Clean Trader",
  email: "clean@example.com",
  country: "UK",
  status: "active",
  joinedAt: "2026-09-01T00:00:00Z",
  challengePhase: "funded",
  accountBalance: 200_000,
  equity: 212_000,
  totalPnl: 12_000,
  winRate: 58,
  trades: 64,
};

const RISKY_TRADER: Trader = {
  id: "tr-risk",
  tenantId: "t1",
  name: "Risky Trader",
  email: "risky@example.com",
  country: "DE",
  status: "breached",
  joinedAt: "2026-10-01T00:00:00Z",
  challengePhase: "funded",
  accountBalance: 100_000,
  equity: 82_000,
  totalPnl: -18_000,
  winRate: 15,
  trades: 240,
};

describe("trader-risk-scoring-logic", () => {
  it("recommends A-Book STP for a healthy profitable funded trader with clear signals", () => {
    const scored = scoreTraderWithContext(
      HEALTHY_FUNDED,
      {
        openBreachCount: 0,
        openCriticalBreachCount: 0,
        totalBreachCount: 0,
        amlHoldActive: false,
        activeRiskCaseCount: 0,
        clusterHitCount: 0,
        pendingPayoutUsd: 3200,
      },
      DEFAULT_SCORING_MODEL,
    );

    assert.equal(scored.adherence, 100);
    assert.equal(scored.drawdown, 100);
    assert.equal(scored.consistency, 100);
    assert.equal(scored.band, "healthy");
    assert.equal(scored.routingRecommendation, "a_book_stp");
    assert.equal(scored.pendingPayoutUsd, 3200);
  });

  it("penalizes adherence and patterns for breaches, AML hold, risk cases, churn, and clusters", () => {
    const scored = scoreTraderWithContext(
      RISKY_TRADER,
      {
        openBreachCount: 3,
        openCriticalBreachCount: 2,
        totalBreachCount: 4,
        amlHoldActive: true,
        activeRiskCaseCount: 2,
        clusterHitCount: 2,
        pendingPayoutUsd: 5000,
      },
      DEFAULT_SCORING_MODEL,
    );

    assert.equal(scored.band, "critical");
    assert.equal(scored.routingRecommendation, "restrict_review");
    assert.ok(scored.drivers.some((d) => d.includes("AML")));
    assert.ok(scored.drivers.some((d) => d.includes("collusion cluster")));
    assert.ok(scored.drivers.some((d) => d.includes("open critical breach")));
    assert.ok(scored.drivers.some((d) => d.includes("High churn")));
  });

  it("honors manual routing overrides and normalized custom weights", () => {
    const forced = scoreTraderWithContext(
      HEALTHY_FUNDED,
      {
        openBreachCount: 0,
        openCriticalBreachCount: 0,
        totalBreachCount: 0,
        amlHoldActive: false,
        activeRiskCaseCount: 0,
        clusterHitCount: 0,
        pendingPayoutUsd: 0,
        override: {
          kind: "risk_cap_1pct",
          reason: "Temporary cap pending consistency review.",
          actor: "CRO",
          atIso: "2026-12-20T10:00:00Z",
        },
      },
      {
        ...DEFAULT_SCORING_MODEL,
        weightAdherence: 50,
        weightDrawdown: 50,
        weightConsistency: 0,
        weightPatterns: 0,
      },
    );

    assert.equal(forced.routingRecommendation, "watch_cap_1pct");
    assert.equal(forced.composite, 100);
  });

  it("computes fleet band distribution and funded capital rollups", () => {
    const a = scoreTraderWithContext(
      HEALTHY_FUNDED,
      {
        openBreachCount: 0,
        openCriticalBreachCount: 0,
        totalBreachCount: 0,
        amlHoldActive: false,
        activeRiskCaseCount: 0,
        clusterHitCount: 0,
        pendingPayoutUsd: 0,
      },
      DEFAULT_SCORING_MODEL,
    );
    const b = scoreTraderWithContext(
      RISKY_TRADER,
      {
        openBreachCount: 3,
        openCriticalBreachCount: 2,
        totalBreachCount: 4,
        amlHoldActive: true,
        activeRiskCaseCount: 2,
        clusterHitCount: 2,
        pendingPayoutUsd: 0,
      },
      DEFAULT_SCORING_MODEL,
    );
    const dist = computeFleetBandDistribution([a, b]);
    const pctSum = dist.reduce((s, r) => s + r.sharePct, 0);
    assert.equal(pctSum, 100);
    assert.equal(dist.find((r) => r.band === "healthy")?.fundedCapitalUsd, 200_000);
    assert.equal(dist.find((r) => r.band === "critical")?.fundedCapitalUsd, 100_000);

    const rows = buildTraderRiskCsvRows([a, b], DEFAULT_SCORING_MODEL);
    assert.equal(rows.length, 2);
    assert.equal(rows[0].routingRecommendation, "A-Book STP");
  });

  it("validates scoring model config and override rationale", () => {
    assert.ok(
      validateScoringModelConfig({
        ...DEFAULT_SCORING_MODEL,
        reviewThreshold: 38,
        suspendThreshold: 35,
      }),
    );
    assert.ok(
      validateScoringModelConfig({
        ...DEFAULT_SCORING_MODEL,
        weightAdherence: 0,
        weightDrawdown: 0,
        weightConsistency: 0,
        weightPatterns: 0,
      }),
    );
    assert.equal(validateScoringModelConfig(DEFAULT_SCORING_MODEL), null);
    assert.ok(validateOverrideRationale("short"));
    assert.equal(validateOverrideRationale("Approved after risk committee review"), null);
  });
});
