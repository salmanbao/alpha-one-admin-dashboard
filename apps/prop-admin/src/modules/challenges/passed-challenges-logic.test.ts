import test from "node:test";
import assert from "node:assert/strict";
import type { Breach, Challenge, KycRecord } from "@/lib/platform/mock-data";
import {
  buildPassedCertificateJson,
  buildPassedChallengeRecords,
  buildPassedChallengesCsvRows,
  computePassedChallengesMetrics,
  filterAndSortPassedChallenges,
  validateBulkPayoutBatch,
  validatePromoteToFunded,
} from "./passed-challenges-logic";

function makeChallenge(overrides: Partial<Challenge>): Challenge {
  return {
    id: "p1",
    tenantId: "tenant-alpha",
    traderId: "t1",
    traderName: "Trader One",
    name: "Verification Phase",
    phase: "phase-2",
    accountSize: 100_000,
    profitTarget: 5_000,
    maxDrawdown: 10_000,
    dailyDrawdown: 5_000,
    progressPct: 100,
    daysLeft: 10,
    currentProfit: 6_000,
    status: "passed",
    createdAt: "2026-12-01T00:00:00Z",
    ...overrides,
  };
}

test("enriches passed challenges with compliance gates and funding stages", () => {
  const kyc: KycRecord[] = [
    { id: "k1", tenantId: "tenant-alpha", traderId: "t1", traderName: "T1", status: "approved", documentType: "passport", country: "GB", submittedAt: "2026-12-01T00:00:00Z", riskLevel: "low" },
    { id: "k2", tenantId: "tenant-alpha", traderId: "t2", traderName: "T2", status: "pending", documentType: "passport", country: "US", submittedAt: "2026-12-01T00:00:00Z", riskLevel: "low" },
    { id: "k3", tenantId: "tenant-alpha", traderId: "t3", traderName: "T3", status: "approved", documentType: "passport", country: "DE", submittedAt: "2026-12-01T00:00:00Z", riskLevel: "low" },
  ];
  const breaches: Breach[] = [
    { id: "b1", tenantId: "tenant-alpha", traderId: "t2", traderName: "T2", accountId: "a2", type: "max-drawdown", rule: "Max DD", triggeredAt: "2026-12-20T00:00:00Z", severity: "critical", status: "open" },
  ];

  const records = buildPassedChallengeRecords({
    challenges: [
      makeChallenge({ id: "c1", traderId: "t1" }),
      makeChallenge({ id: "c2", traderId: "t2" }),
      makeChallenge({ id: "c3", traderId: "t3" }),
      makeChallenge({ id: "c4", traderId: "t4", status: "in-progress" }),
    ],
    fundingMap: {
      c3: { challengeId: "c3", status: "funded", payoutRef: "FND-99" },
    },
    kycRecords: kyc,
    breaches,
    contractRecords: [],
  });

  assert.equal(records.length, 3);
  const byId = new Map(records.map((r) => [r.id, r]));
  assert.equal(byId.get("c1")!.fundingStage, "ready_to_fund");
  assert.equal(byId.get("c1")!.payoutEligible, true);
  assert.equal(byId.get("c2")!.fundingStage, "blocked");
  assert.equal(byId.get("c2")!.payoutEligible, false);
  assert.equal(byId.get("c3")!.fundingStage, "funded");

  const metrics = computePassedChallengesMetrics(records);
  assert.equal(metrics.readyToFundCount, 1);
  assert.equal(metrics.blockedCount, 1);
  assert.equal(metrics.fundedCount, 1);
  assert.equal(metrics.payoutEligibleCount, 2);

  assert.deepEqual(
    filterAndSortPassedChallenges(records, { stage: "ready_to_fund", query: "", sort: "stage_priority" }).map((r) => r.id),
    ["c1"],
  );
  assert.equal(buildPassedChallengesCsvRows(records).length, 3);
  assert.equal(buildPassedCertificateJson(byId.get("c1")!, "Alpha").certificateType, "EVALUATION_PASSED");
});

test("validates promote-to-funded and bulk payout batches", () => {
  const [ready, blocked] = buildPassedChallengeRecords({
    challenges: [
      makeChallenge({ id: "c1", traderId: "t1", currentProfit: 5000 }),
      makeChallenge({ id: "c2", traderId: "t2", currentProfit: 5000 }),
    ],
    fundingMap: {},
    kycRecords: [
      { id: "k1", tenantId: "tenant-alpha", traderId: "t1", traderName: "T1", status: "approved", documentType: "passport", country: "GB", submittedAt: "2026-12-01T00:00:00Z", riskLevel: "low" },
    ],
    breaches: [
      { id: "b1", tenantId: "tenant-alpha", traderId: "t2", traderName: "T2", accountId: "a2", type: "daily-drawdown", rule: "Daily DD", triggeredAt: "2026-12-20T00:00:00Z", severity: "critical", status: "open" },
    ],
    contractRecords: [],
  });

  assert.equal(validatePromoteToFunded({ record: ready, payoutRef: "FND-10", bridgeId: "srv-1", bridgeStatus: "online", complianceOverrideKyc: false }), null);
  assert.notEqual(validatePromoteToFunded({ record: ready, payoutRef: "FND-10", bridgeId: "srv-1", bridgeStatus: "offline", complianceOverrideKyc: false }), null);
  assert.notEqual(validatePromoteToFunded({ record: blocked, payoutRef: "FND-11", bridgeId: "srv-1", bridgeStatus: "online", complianceOverrideKyc: true }), null);

  assert.equal(validateBulkPayoutBatch({ targets: [ready], splitPct: 80, typedPhrase: "payout 1" }).valid, true);
  assert.equal(validateBulkPayoutBatch({ targets: [ready], splitPct: 80, typedPhrase: "WRONG" }).valid, false);
  assert.equal(validateBulkPayoutBatch({ targets: [blocked], splitPct: 80, typedPhrase: "PAYOUT 1" }).valid, false);
});
