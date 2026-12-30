import test from "node:test";
import assert from "node:assert/strict";
import type { Breach, Challenge } from "@/lib/platform/mock-data";
import {
  buildFailedChallengeRecords,
  buildFailedChallengesCsvRows,
  computeBulkWinBackEligibility,
  computeFailedChallengesMetrics,
  computeFailureCauseBreakdown,
  filterAndSortFailedChallenges,
  generateSingleUseCoupon,
  validateAppealNote,
  validateSuppressionReason,
  validateWinBackOffer,
} from "./failed-challenges-logic";

test("combines failed challenges and breached accounts with root causes and outreach state", () => {
  const challenges: (Challenge & { failReason?: string; failedAt?: string })[] = [
    {
      id: "ch-f1",
      tenantId: "tenant-alpha",
      traderId: "t1",
      traderName: "Alice",
      name: "1-Step Eval",
      phase: "phase-1",
      accountSize: 100_000,
      profitTarget: 8_000,
      maxDrawdown: 10_000,
      dailyDrawdown: 5_000,
      progressPct: 30,
      daysLeft: 0,
      currentProfit: -1_000,
      status: "failed",
      failReason: "EVL-20 manual review breach",
      failedAt: "2026-12-28T00:00:00Z",
      createdAt: "2026-12-01T00:00:00Z",
    },
  ];
  const breaches: Breach[] = [
    {
      id: "br-1",
      tenantId: "tenant-alpha",
      traderId: "t2",
      traderName: "Bob",
      accountId: "ACC-2",
      type: "time-limit",
      rule: "30-day time limit reached",
      triggeredAt: "2026-12-27T00:00:00Z",
      severity: "warning",
      status: "open",
    },
    {
      id: "br-2",
      tenantId: "tenant-alpha",
      traderId: "t3",
      traderName: "Cara",
      accountId: "ACC-3",
      type: "daily-drawdown",
      rule: "Daily loss 5% exceeded",
      triggeredAt: "2026-12-26T00:00:00Z",
      severity: "critical",
      status: "open",
    },
  ];

  const records = buildFailedChallengeRecords({
    challenges,
    breaches,
    accounts: [],
    opsMetaById: {
      "br-2": { outreachStatus: "suppressed", suppressionReason: "Latency arbitrage suspected" },
    },
  });

  assert.equal(records.length, 3);
  const byId = new Map(records.map((r) => [r.id, r]));
  assert.equal(byId.get("ch-f1")!.failureCause, "manual-override");
  assert.equal(byId.get("br-1")!.freeRetryEligible, true);
  assert.equal(byId.get("br-2")!.outreachStatus, "suppressed");

  const metrics = computeFailedChallengesMetrics(records);
  assert.equal(metrics.totalFailed, 3);
  assert.equal(metrics.freeRetryEligibleCount, 1);
  assert.equal(metrics.suppressedCount, 1);
  assert.equal(metrics.uncontactedEligibleCount, 2);

  const breakdown = computeFailureCauseBreakdown(records);
  assert.equal(breakdown.length, 3);

  assert.deepEqual(
    filterAndSortFailedChallenges(records, {
      cause: "all",
      outreach: "free_retry_eligible",
      query: "",
      sort: "newest",
    }).map((r) => r.id),
    ["br-1"],
  );
  assert.equal(buildFailedChallengesCsvRows(records).length, 3);
});

test("validates coupons, bulk eligibility, suppression, and appeals", () => {
  assert.equal(generateSingleUseCoupon(100, "br-1234"), "FREE-RETRY-1234");
  assert.equal(generateSingleUseCoupon(20, "br-abcd"), "RETRY20-ABCD");

  const records = buildFailedChallengeRecords({
    challenges: [],
    breaches: [
      { id: "r1", tenantId: "t", traderId: "t1", traderName: "A", accountId: "A1", type: "daily-drawdown", rule: "DD", triggeredAt: "2026-12-20T00:00:00Z", severity: "critical", status: "open" },
      { id: "r2", tenantId: "t", traderId: "t2", traderName: "B", accountId: "A2", type: "daily-drawdown", rule: "DD", triggeredAt: "2026-12-20T00:00:00Z", severity: "critical", status: "open" },
      { id: "r3", tenantId: "t", traderId: "t3", traderName: "C", accountId: "A3", type: "daily-drawdown", rule: "DD", triggeredAt: "2026-12-20T00:00:00Z", severity: "critical", status: "open" },
    ],
    accounts: [],
    opsMetaById: {
      r2: { outreachStatus: "suppressed", suppressionReason: "Toxic flow" },
      r3: { outreachStatus: "coupon_sent", couponCode: "RETRY20-0003" },
    },
  });

  const bulk = computeBulkWinBackEligibility(records);
  assert.equal(bulk.eligible.length, 1);
  assert.equal(bulk.skippedSuppressed, 1);
  assert.equal(bulk.skippedAlreadyContacted, 1);

  assert.notEqual(
    validateWinBackOffer({ record: records[1], discountPct: 20, campaignName: "Win-back" }),
    null,
  );
  assert.equal(
    validateWinBackOffer({ record: records[0], discountPct: 20, campaignName: "Win-back" }),
    null,
  );
  assert.notEqual(validateSuppressionReason("bad"), null);
  assert.equal(validateSuppressionReason("Confirmed copy-trading cluster violation"), null);
  assert.notEqual(validateAppealNote("no"), null);
  assert.equal(validateAppealNote("Slippage dispute during NFP feed gap"), null);
});
