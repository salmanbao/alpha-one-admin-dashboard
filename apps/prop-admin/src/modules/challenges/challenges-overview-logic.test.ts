import test from "node:test";
import assert from "node:assert/strict";
import type { Breach, Challenge, KycRecord } from "@/lib/platform/mock-data";
import {
  buildChallengesOverviewCsvRows,
  buildEnrichedChallenges,
  computeChallengeOverviewMetrics,
  computeProgramBreakdown,
  filterAndSortChallenges,
  validateChallengePayoutInput,
  validateExtendChallengeInput,
  validateForceFailInput,
  validateMarkFundedInput,
} from "./challenges-overview-logic";

function makeChallenge(overrides: Partial<Challenge>): Challenge {
  return {
    id: "ch-1",
    tenantId: "tenant-alpha",
    traderId: "tr-1",
    traderName: "Alex Rivera",
    name: "1-Step Evaluation",
    phase: "phase-1",
    accountSize: 100_000,
    profitTarget: 8_000,
    maxDrawdown: 10_000,
    dailyDrawdown: 5_000,
    progressPct: 60,
    daysLeft: 12,
    currentProfit: 4_800,
    status: "in-progress",
    createdAt: "2026-12-01T00:00:00Z",
    ...overrides,
  };
}

test("enriches challenges with funding status, KYC, open breaches, and watchlists", () => {
  const breaches: Breach[] = [
    {
      id: "br-1",
      tenantId: "tenant-alpha",
      traderId: "tr-2",
      traderName: "Bob",
      accountId: "acc-2",
      type: "daily-drawdown",
      rule: "Daily DD exceeded",
      triggeredAt: "2026-12-20T00:00:00Z",
      severity: "critical",
      status: "open",
    },
  ];
  const kycRecords: KycRecord[] = [
    {
      id: "kyc-1",
      tenantId: "tenant-alpha",
      traderId: "tr-3",
      traderName: "Cara",
      documentType: "passport",
      country: "GB",
      submittedAt: "2026-12-01T00:00:00Z",
      status: "approved",
      riskLevel: "low",
    },
  ];

  const enriched = buildEnrichedChallenges({
    challenges: [
      makeChallenge({ id: "c1", traderId: "tr-1", progressPct: 85, daysLeft: 2 }),
      makeChallenge({ id: "c2", traderId: "tr-2", status: "passed", phase: "phase-2", accountSize: 25_000 }),
      makeChallenge({ id: "c3", traderId: "tr-3", status: "passed", phase: "phase-2", accountSize: 50_000 }),
      makeChallenge({ id: "c4", traderId: "tr-4", status: "failed", phase: "failed", accountSize: 10_000 }),
    ],
    fundingMap: {
      c3: { challengeId: "c3", status: "funded", fundedAt: "2026-12-25T00:00:00Z", payoutRef: "FND-99" },
    },
    breaches,
    kycRecords,
  });

  const byId = new Map(enriched.map((c) => [c.id, c]));
  assert.equal(byId.get("c1")!.nearPass, true);
  assert.equal(byId.get("c1")!.expiringSoon, true);
  assert.equal(byId.get("c2")!.awaitingFunding, true);
  assert.equal(byId.get("c2")!.openBreachCount, 1);
  assert.equal(byId.get("c3")!.effectiveStatus, "funded");
  assert.equal(byId.get("c3")!.kycApproved, true);

  const metrics = computeChallengeOverviewMetrics(enriched);
  assert.equal(metrics.activeCount, 1);
  assert.equal(metrics.passedAwaitingFundingCount, 1);
  assert.equal(metrics.fundedCount, 1);
  assert.equal(metrics.failedCount, 1);
  assert.equal(metrics.passRatePct, 67);
  assert.equal(metrics.nearPassCount, 1);
  assert.equal(metrics.expiringSoonCount, 1);
  assert.equal(metrics.openBreachChallengeCount, 1);

  const breakdown = computeProgramBreakdown(enriched);
  assert.equal(breakdown.length, 1);
  assert.equal(breakdown[0].totalCapitalUsd, 185_000);

  assert.deepEqual(
    filterAndSortChallenges(enriched, {
      status: "all",
      phase: "all",
      watchlist: "open_breach",
      query: "",
      sort: "progress_desc",
    }).map((c) => c.id),
    ["c2"],
  );
  assert.equal(buildChallengesOverviewCsvRows(enriched).length, 4);
});

test("validates extend, mark-funded, payout split, and EVL-20 force-fail", () => {
  const [cleanPassed, breachedPassed, active] = buildEnrichedChallenges({
    challenges: [
      makeChallenge({ id: "p1", traderId: "tr-1", status: "passed", phase: "phase-2" }),
      makeChallenge({ id: "p2", traderId: "tr-2", status: "passed", phase: "phase-2" }),
      makeChallenge({ id: "a1", traderId: "tr-3", status: "in-progress" }),
    ],
    fundingMap: {},
    breaches: [
      {
        id: "b1",
        tenantId: "tenant-alpha",
        traderId: "tr-2",
        traderName: "B",
        accountId: "acc",
        type: "max-drawdown",
        rule: "Max DD",
        triggeredAt: "2026-12-20T00:00:00Z",
        severity: "critical",
        status: "open",
      },
    ],
    kycRecords: [
      {
        id: "k1",
        tenantId: "tenant-alpha",
        traderId: "tr-1",
        traderName: "A",
        documentType: "passport",
        country: "US",
        submittedAt: "2026-12-01T00:00:00Z",
        status: "approved",
        riskLevel: "low",
      },
    ],
  });

  assert.equal(validateExtendChallengeInput({ days: 7, reason: "Holiday buffer" }), null);
  assert.notEqual(validateExtendChallengeInput({ days: 10, reason: "Holiday buffer" }), null);

  assert.equal(validateMarkFundedInput({ challenge: cleanPassed, payoutRef: "FND-100", overrideKyc: false }), null);
  assert.notEqual(validateMarkFundedInput({ challenge: breachedPassed, payoutRef: "FND-101", overrideKyc: true }), null);
  assert.notEqual(validateMarkFundedInput({ challenge: active, payoutRef: "FND-102", overrideKyc: true }), null);

  const payoutOk = validateChallengePayoutInput({ challenge: cleanPassed, amountUsd: 1000, profitSplitPct: 80 });
  assert.equal(payoutOk.error, null);
  assert.equal(payoutOk.traderShareUsd, 800);
  assert.equal(payoutOk.firmShareUsd, 200);

  assert.notEqual(validateChallengePayoutInput({ challenge: active, amountUsd: 1000, profitSplitPct: 80 }).error, null);

  assert.notEqual(validateForceFailInput({ reason: "short", mfaCode: "123456" }), null);
  assert.notEqual(validateForceFailInput({ reason: "Confirmed rule breach evidence attached", mfaCode: "12" }), null);
  assert.equal(validateForceFailInput({ reason: "Confirmed rule breach evidence attached", mfaCode: "123456" }), null);
});
