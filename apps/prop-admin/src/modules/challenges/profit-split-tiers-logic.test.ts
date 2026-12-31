import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Breach, KycRecord } from "@/lib/platform/mock-data";
import type { ProfitSplitTier, TraderTierProgress } from "@/lib/profit-split-tiers-store";
import {
  auditTierPolicy,
  buildHoldRegisterCsvRows,
  computePayoutEconomicsSimulation,
  enrichTierAccounts,
  filterTierAccounts,
  validateReleaseJustification,
  validateTierForm,
} from "./profit-split-tiers-logic";

const TIERS: ProfitSplitTier[] = [
  {
    id: "t1",
    name: "Beginner",
    description: "Base tier",
    minProfitPct: 0,
    traderSplitPct: 80,
    firstPayoutHold: { minTradingDays: 14, minProfitPct: 5, minProfitableCycles: 1, requireZeroBreaches: true },
    benefits: { expressPayout: false, weekendPass: false, prioritySupport: false, customLeverage: false, dedicatedAccountManager: false },
    order: 1,
  },
  {
    id: "t2",
    name: "Pro",
    description: "Pro tier",
    minProfitPct: 10,
    traderSplitPct: 90,
    firstPayoutHold: { minTradingDays: 7, minProfitPct: 3, minProfitableCycles: 1, requireZeroBreaches: true },
    benefits: { expressPayout: true, weekendPass: true, prioritySupport: true, customLeverage: false, dedicatedAccountManager: false },
    order: 2,
  },
];

const PROGRESS: TraderTierProgress[] = [
  {
    accountId: "ACC-1",
    traderId: "TR-1",
    traderName: "Alice",
    currentTierId: "t1",
    currentTierOrder: 1,
    cumulativeProfitPct: 2,
    profitableCycles: 1,
    tradingDays: 20, // > 14 -> daysRemaining MUST be clamped to 0, NOT -6!
    totalBreaches: 0,
    firstPayoutHold: {
      isOnHold: true,
      requirementsMet: false,
      conditions: { minTradingDays: 14, minProfitPct: 5, minProfitableCycles: 1, requireZeroBreaches: true },
      progress: { tradingDays: 20, profitPct: 2, profitableCycles: 1, breaches: 0 },
    },
    tierHistory: [],
  },
  {
    accountId: "ACC-2",
    traderId: "TR-2",
    traderName: "Bob",
    currentTierId: "t2",
    currentTierOrder: 2,
    cumulativeProfitPct: 12,
    profitableCycles: 2,
    tradingDays: 18,
    totalBreaches: 0,
    firstPayoutHold: {
      isOnHold: true,
      requirementsMet: true,
      conditions: { minTradingDays: 7, minProfitPct: 3, minProfitableCycles: 1, requireZeroBreaches: true },
      progress: { tradingDays: 18, profitPct: 12, profitableCycles: 2, breaches: 0 },
    },
    tierHistory: [],
  },
  {
    accountId: "ACC-3",
    traderId: "TR-3",
    traderName: "Cara",
    currentTierId: "t2",
    currentTierOrder: 2,
    cumulativeProfitPct: 15,
    profitableCycles: 3,
    tradingDays: 30,
    totalBreaches: 0,
    firstPayoutHold: {
      isOnHold: false,
      requirementsMet: true,
      conditions: { minTradingDays: 7, minProfitPct: 3, minProfitableCycles: 1, requireZeroBreaches: true },
      progress: { tradingDays: 30, profitPct: 15, profitableCycles: 3, breaches: 0 },
    },
    tierHistory: [],
  },
];

const KYC: KycRecord[] = [
  { id: "k1", tenantId: "t", traderId: "TR-1", traderName: "Alice", status: "approved", documentType: "passport", country: "US", submittedAt: "2026-12-01T00:00:00Z", riskLevel: "low" },
];
const BREACHES: Breach[] = [];

describe("profit-split-tiers-logic", () => {
  it("clamps daysRemaining to 0 (no negative days) and classifies hold buckets", () => {
    const rows = enrichTierAccounts({ progressRows: PROGRESS, tiers: TIERS, kycRecords: KYC, breaches: BREACHES });
    const a1 = rows.find((r) => r.progress.accountId === "ACC-1")!;
    assert.equal(a1.daysRemaining, 0);
    assert.equal(a1.profitRemainingPct, 3);
    assert.equal(a1.holdBucket, "on_hold");
    assert.ok(!a1.holdSummary.includes("-"));
    assert.equal(a1.kycStatus, "approved");

    assert.equal(rows.find((r) => r.progress.accountId === "ACC-2")?.holdBucket, "ready_for_release");
    assert.equal(rows.find((r) => r.progress.accountId === "ACC-3")?.holdBucket, "released");

    const filtered = filterTierAccounts(rows, { search: "", holdFilter: "ready_for_release", tierId: "t2" });
    assert.equal(filtered.length, 1);
    assert.equal(buildHoldRegisterCsvRows(filtered).length, 1);
  });

  it("auditTierPolicy catches non-monotonic splits, duplicates, missing base, and >95% split", () => {
    assert.equal(auditTierPolicy(TIERS).length, 0);
    const bad: ProfitSplitTier[] = [
      { ...TIERS[0], minProfitPct: 5, traderSplitPct: 98 },
      { ...TIERS[1], minProfitPct: 5, traderSplitPct: 85 },
    ];
    const issues = auditTierPolicy(bad);
    assert.ok(issues.some((i) => i.id === "missing-base"));
    assert.ok(issues.some((i) => i.id.startsWith("dup-thresh-")));
    assert.ok(issues.some((i) => i.id.startsWith("non-mono-")));
    assert.ok(issues.some((i) => i.id.startsWith("thin-retention-")));
  });

  it("computes payout economics summing cleanly to gross pool and validates inputs", () => {
    const rows = enrichTierAccounts({ progressRows: PROGRESS, tiers: TIERS, kycRecords: KYC, breaches: BREACHES });
    const econ = computePayoutEconomicsSimulation(TIERS, rows, 300000);
    assert.equal(Math.round(econ.totalTraderPayoutUsd + econ.totalFirmRetainedUsd), 300000);
    assert.equal(econ.plus5PctShiftCostUsd, 15000);
    assert.equal(econ.distribution.length, 2);

    assert.ok(validateReleaseJustification("short") !== null);
    assert.equal(validateReleaseJustification("KYC verified and trades audited"), null);
    assert.ok(
      validateTierForm({
        name: "",
        description: "",
        traderSplitPct: 40,
        minProfitPct: -1,
        holdMinDays: -1,
        holdMinProfitPct: 0,
        holdMinCycles: 0,
        requireZeroBreaches: true,
        expressPayout: false,
        weekendPass: false,
        prioritySupport: false,
        customLeverage: false,
        dedicatedAccountManager: false,
      }).length >= 4,
    );
  });
});
