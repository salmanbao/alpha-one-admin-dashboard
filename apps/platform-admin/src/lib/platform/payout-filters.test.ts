import test from "node:test";
import assert from "node:assert/strict";
import {
  payoutAgeDays,
  payoutAgeBucket,
  matchesComplianceFilter,
  filterPayoutOperations,
  togglePayoutMethod,
} from "./payout-filters";
import type { PlatformPayout } from "./payout-store";

const NOW = Date.UTC(2026, 11, 15, 12, 0, 0);

function makePayout(overrides: Partial<PlatformPayout>): PlatformPayout {
  return {
    id: "po-1",
    reference: "PAY-1001",
    tenantId: "t-alpha",
    tenantName: "Alpha Capital",
    traderId: "tr-1",
    traderName: "Alex Mercer",
    amount: 1200,
    profitSplit: 80,
    currency: "USD",
    method: "bank-transfer",
    status: "pending",
    createdAt: new Date(NOW - 36 * 3_600_000).toISOString(),
    ...overrides,
  };
}

test("payoutAgeDays & payoutAgeBucket classify ages accurately", () => {
  const recent = new Date(NOW - 6 * 3_600_000).toISOString();
  const mid = new Date(NOW - 48 * 3_600_000).toISOString();
  const weekOld = new Date(NOW - 10 * 86_400_000).toISOString();

  assert.equal(payoutAgeDays(recent, NOW), 0);
  assert.equal(payoutAgeDays(mid, NOW), 2);
  assert.equal(payoutAgeDays(weekOld, NOW), 10);

  assert.equal(payoutAgeBucket(recent, NOW), "0-24h");
  assert.equal(payoutAgeBucket(mid, NOW), "24-72h");
  assert.equal(payoutAgeBucket(new Date(NOW - 4 * 86_400_000).toISOString(), NOW), "72h-7d");
  assert.equal(payoutAgeBucket(weekOld, NOW), "7d+");
});

test("matchesComplianceFilter identifies holds, KYC/AML reasons, and 7d+ in-flight review items", () => {
  const amlHold = makePayout({ status: "on-hold", holdReason: "AML KYC verification pending" });
  const staleInFlight = makePayout({
    id: "po-2",
    status: "processing",
    createdAt: new Date(NOW - 8 * 86_400_000).toISOString(),
  });
  const paidOld = makePayout({
    id: "po-3",
    status: "paid",
    createdAt: new Date(NOW - 12 * 86_400_000).toISOString(),
  });

  assert.equal(matchesComplianceFilter(amlHold, "on-hold", NOW), true);
  assert.equal(matchesComplianceFilter(amlHold, "compliance-hold", NOW), true);
  assert.equal(matchesComplianceFilter(staleInFlight, "review-needed", NOW), true);
  assert.equal(matchesComplianceFilter(paidOld, "review-needed", NOW), false);
});

test("filterPayoutOperations combines tenant, status, method, age, compliance, and search filters", () => {
  const sample: PlatformPayout[] = [
    makePayout({ id: "po-1", reference: "PAY-1001", tenantId: "t-alpha", method: "bank-transfer", status: "pending" }),
    makePayout({ id: "po-2", reference: "PAY-2002", tenantId: "t-beta", method: "crypto", status: "on-hold", holdReason: "Compliance review", createdAt: new Date(NOW - 9 * 86_400_000).toISOString() }),
    makePayout({ id: "po-3", reference: "PAY-3003", tenantId: "t-alpha", method: "crypto", status: "paid", createdAt: new Date(NOW - 9 * 86_400_000).toISOString() }),
  ];

  const onlyCrypto = filterPayoutOperations(
    sample,
    { tenantFilter: "all", statusFilter: "all", methodFilter: "crypto", ageFilter: "all", complianceFilter: "all", search: "" },
    NOW,
  );
  assert.deepEqual(onlyCrypto.map((p) => p.id), ["po-2", "po-3"]);

  const age7Plus = filterPayoutOperations(
    sample,
    { tenantFilter: "all", statusFilter: "all", methodFilter: "all", ageFilter: "7d+", complianceFilter: "all", search: "" },
    NOW,
  );
  assert.deepEqual(age7Plus.map((p) => p.id), ["po-2"]);

  const searchBeta = filterPayoutOperations(
    sample,
    { tenantFilter: "all", statusFilter: "all", methodFilter: "all", ageFilter: "all", complianceFilter: "compliance-hold", search: "pay-2002" },
    NOW,
  );
  assert.deepEqual(searchBeta.map((p) => p.id), ["po-2"]);
});

test("togglePayoutMethod toggles methods cleanly without duplicates", () => {
  const added = togglePayoutMethod(["bank-transfer"], "crypto", true);
  assert.deepEqual(added, ["bank-transfer", "crypto"]);
  assert.deepEqual(togglePayoutMethod(added, "crypto", true), ["bank-transfer", "crypto"]);
  assert.deepEqual(togglePayoutMethod(added, "bank-transfer", false), ["crypto"]);
});
