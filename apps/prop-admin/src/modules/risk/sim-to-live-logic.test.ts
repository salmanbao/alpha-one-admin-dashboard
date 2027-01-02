import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { LiveGraduationRecord } from "@pfaas/platform-core";
import type {
  Breach,
  Payout,
  Trader,
  TradingAccount,
} from "@/lib/platform/mock-data";
import {
  DEFAULT_GRADUATION_TRIGGER_POLICY,
  buildGraduationsCsvRows,
  buildSimToLiveReport,
  filterAndSortGraduations,
  validateAllocationInput,
  validateDemoteReason,
  validateTriggerPolicy,
} from "./sim-to-live-logic";

const RECORDS: LiveGraduationRecord[] = [
  {
    id: "GRAD-1",
    tenantId: "t1",
    traderId: "tr-1",
    traderName: "Alex Rivera",
    traderEmail: "alex@example.com",
    simAccountId: "ACC-1",
    completedPayouts: 4,
    netProfitPct: 22,
    profitBufferCarryoverUsd: 10000,
    allocatedLiveCapitalUsd: 200000,
    lpVenue: "LMAX Institutional LD4 (A-Book STP)",
    liveSubAccountLogin: "LP-101",
    status: "live_active",
    updatedAt: "2026-05-10T00:00:00.000Z",
  },
  {
    id: "GRAD-2",
    tenantId: "t1",
    traderId: "tr-2",
    traderName: "Maya Lin",
    traderEmail: "maya@example.com",
    simAccountId: "ACC-2",
    completedPayouts: 3,
    netProfitPct: 16,
    profitBufferCarryoverUsd: 5000,
    allocatedLiveCapitalUsd: 100000,
    lpVenue: "PrimeXM Equinix NY4 (A-Book)",
    liveSubAccountLogin: "LP-102",
    status: "eligible",
    updatedAt: "2026-05-11T00:00:00.000Z",
  },
  {
    id: "GRAD-3",
    tenantId: "t1",
    traderId: "tr-3",
    traderName: "Risk Flagged",
    traderEmail: "flagged@example.com",
    simAccountId: "ACC-3",
    completedPayouts: 4,
    netProfitPct: 28,
    profitBufferCarryoverUsd: 7000,
    allocatedLiveCapitalUsd: 150000,
    lpVenue: "LMAX Institutional LD4 (A-Book STP)",
    liveSubAccountLogin: "LP-103",
    status: "eligible",
    updatedAt: "2026-05-12T00:00:00.000Z",
  },
];

const ACCOUNTS: TradingAccount[] = [
  {
    id: "acc-4",
    tenantId: "t1",
    traderId: "tr-4",
    traderName: "Nomination Star",
    login: "MT5-404",
    platform: "MT5",
    type: "funded",
    phase: "funded",
    balance: 100000,
    equity: 112000,
    leverage: "1:100",
    currency: "USD",
    status: "active",
    createdAt: "2026-01-01T00:00:00.000Z",
  },
];

const TRADERS: Trader[] = [
  {
    id: "tr-4",
    tenantId: "t1",
    name: "Nomination Star",
    email: "star@example.com",
    country: "US",
    status: "active",
    joinedAt: "2026-01-01T00:00:00.000Z",
    challengePhase: "funded",
    accountBalance: 100000,
    equity: 112000,
    totalPnl: 12000,
    winRate: 64,
    trades: 32,
  },
];

const PAYOUTS: Payout[] = [
  {
    id: "p1",
    tenantId: "t1",
    traderId: "tr-4",
    traderName: "Nomination Star",
    amount: 4000,
    currency: "USD",
    method: "bank-transfer",
    status: "paid",
    profitSplit: 80,
    createdAt: "2026-05-01T00:00:00.000Z",
    reference: "PO-404",
  },
];

const BREACHES: Breach[] = [
  {
    id: "b1",
    tenantId: "t1",
    traderId: "tr-3",
    traderName: "Risk Flagged",
    accountId: "ACC-3",
    type: "daily-drawdown",
    rule: "Daily DD 5%",
    triggeredAt: "2026-05-10T00:00:00.000Z",
    severity: "critical",
    status: "open",
  },
];

describe("sim-to-live-logic", () => {
  it("evaluates 5-point readiness gate, routing exposure, LP venues, and nomination pool", () => {
    const report = buildSimToLiveReport({
      records: RECORDS,
      extensionsById: {
        "GRAD-1": {
          routingMode: "hybrid_50",
          hedgeMultiplier: 0.5,
          interviewCompleted: true,
          agreementSigned: true,
        },
        "GRAD-2": {
          routingMode: "shadow_copy",
          hedgeMultiplier: 0,
          interviewCompleted: false,
          agreementSigned: false,
        },
      },
      policy: DEFAULT_GRADUATION_TRIGGER_POLICY,
      accounts: ACCOUNTS,
      traders: TRADERS,
      payouts: PAYOUTS,
      breaches: BREACHES,
      clusterTraderIds: new Set(["tr-3"]),
    });

    const g1 = report.records.find((r) => r.record.id === "GRAD-1");
    const g2 = report.records.find((r) => r.record.id === "GRAD-2");
    const g3 = report.records.find((r) => r.record.id === "GRAD-3");
    assert.ok(g1 && g2 && g3);

    assert.equal(g1.readinessStatus, "ready");
    assert.equal(g1.effectiveLpExposureUsd, 100000); // 200k * 0.5 hybrid
    assert.equal(report.totalAllocatedCapitalUsd, 200000);
    assert.equal(report.totalEffectiveLpExposureUsd, 100000);
    assert.equal(report.topVenueName, "LMAX LD4");

    assert.equal(g2.readinessStatus, "needs_review");
    assert.equal(g2.effectiveLpExposureUsd, 0);

    assert.equal(g3.readinessStatus, "blocked");
    assert.equal(g3.hasBreachOrClusterBlock, true);
    assert.equal(report.blockedByRiskCount, 1);

    assert.equal(report.nominationCandidates.length, 1);
    assert.equal(report.nominationCandidates[0].traderId, "tr-4");
    assert.equal(report.nominationCandidates[0].alreadyInPipeline, false);
  });

  it("filters, sorts, validates policy/allocations/demotion, and builds CSV rows", () => {
    const report = buildSimToLiveReport({
      records: RECORDS,
      extensionsById: {},
      policy: DEFAULT_GRADUATION_TRIGGER_POLICY,
      accounts: ACCOUNTS,
      traders: TRADERS,
      payouts: PAYOUTS,
      breaches: BREACHES,
      clusterTraderIds: new Set(),
    });

    const filtered = filterAndSortGraduations(report.records, {
      search: "alex",
      status: "live_active",
      venue: "all",
      routingMode: "all",
      readiness: "ready",
      sortKey: "capital_desc",
    });
    assert.equal(filtered.length, 1);
    assert.equal(filtered[0].record.id, "GRAD-1");

    assert.ok(
      validateTriggerPolicy({
        ...DEFAULT_GRADUATION_TRIGGER_POLICY,
        minPayouts: 0,
      }) !== null,
    );
    assert.ok(
      validateAllocationInput({
        allocatedUsd: 10000,
        lpVenue: "LMAX",
        interviewSlot: "Thu",
      }) !== null,
    );
    assert.ok(validateDemoteReason("short") !== null);
    assert.equal(validateDemoteReason("Style drift detected on live feed"), null);

    const csv = buildGraduationsCsvRows(filtered);
    assert.equal(csv.length, 1);
    assert.equal(csv[0].Readiness, "ready");
  });
});
