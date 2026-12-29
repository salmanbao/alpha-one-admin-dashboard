import test from "node:test";
import assert from "node:assert/strict";
import type {
  Affiliate,
  Breach,
  KycRecord,
  Payout,
  Position,
  Trader,
  TradingAccount,
} from "@/lib/platform/mock-data";
import {
  computeParticipantCohortMetrics,
  computeParticipantProfile,
  filterAndSortParticipants,
  validateGovernanceReason,
  validateNewParticipantInput,
} from "./participant-desk-logic";

const baseTrader: Trader = {
  id: "tr-test-1",
  tenantId: "alpha-capital",
  name: "Maya Lin",
  email: "maya.lin@example.com",
  country: "US",
  status: "active",
  joinedAt: "2026-08-12",
  challengePhase: "funded",
  accountBalance: 200_000,
  equity: 214_500,
  totalPnl: 14_500,
  winRate: 61,
  trades: 88,
};

const fundedAccounts: TradingAccount[] = [
  {
    id: "acc-1",
    tenantId: "alpha-capital",
    traderId: "tr-test-1",
    traderName: "Maya Lin",
    login: "501201",
    platform: "MT5",
    type: "funded",
    phase: "funded",
    balance: 200_000,
    equity: 210_000,
    leverage: "1:100",
    currency: "USD",
    status: "active",
    createdAt: "2026-08-15",
  },
  {
    id: "acc-2",
    tenantId: "alpha-capital",
    traderId: "tr-test-1",
    traderName: "Maya Lin",
    login: "501202",
    platform: "DXTrade",
    type: "funded",
    phase: "funded",
    balance: 150_000,
    equity: 150_000,
    leverage: "1:100",
    currency: "USD",
    status: "active",
    createdAt: "2026-09-01",
  },
];

const verifiedKyc: KycRecord = {
  id: "kyc-1",
  tenantId: "alpha-capital",
  traderId: "tr-test-1",
  traderName: "Maya Lin",
  traderEmail: "maya.lin@example.com",
  provider: "sumsub",
  documentType: "passport",
  country: "US",
  status: "approved",
  submittedAt: "2026-08-13",
  riskScore: 10,
};

const paidPayout: Payout = {
  id: "pay-1",
  tenantId: "alpha-capital",
  traderId: "tr-test-1",
  traderName: "Maya Lin",
  amount: 8_400,
  currency: "USD",
  method: "bank-transfer",
  status: "paid",
  profitSplit: 80,
  createdAt: "2026-10-01",
  reference: "PAY-1001",
};

const criticalBreach: Breach = {
  id: "br-1",
  tenantId: "alpha-capital",
  traderId: "tr-test-1",
  traderName: "Maya Lin",
  accountId: "acc-1",
  type: "daily-drawdown",
  rule: "Daily loss > 5%",
  triggeredAt: "2026-10-12",
  severity: "critical",
  status: "open",
};

const affiliate: Affiliate = {
  id: "aff-1",
  tenantId: "alpha-capital",
  name: "Apex Signals",
  email: "partners@apex.io",
  code: "APEX20",
  referrals: 40,
  activeReferrals: 22,
  conversions: 15,
  commissionEarned: 4200,
  commissionPending: 300,
  status: "active",
  tier: "gold",
  joinedAt: "2026-01-01",
};

test("computes funded allocation cap utilization and W-9/W-8BEN payout eligibility", () => {
  const clean = computeParticipantProfile({
    trader: baseTrader,
    effectiveStatus: "active",
    accounts: fundedAccounts,
    positions: [] as Position[],
    kycRecord: verifiedKyc,
    effectiveKycStatus: "approved",
    breaches: [],
    payouts: [paidPayout],
    affiliates: [affiliate],
    governance: {
      taxFormOverride: "verified",
      allocationCapUsd: 400_000,
    },
  });

  // 210k + 150k = 360k / 400k = 90% -> cap warning
  assert.equal(clean.fundedAllocationUsd, 360_000);
  assert.equal(clean.allocationUtilizationPct, 90);
  assert.equal(clean.isCapWarning, true);
  assert.equal(clean.isCapExceeded, false);
  assert.equal(clean.taxFormType, "W-9");
  assert.equal(clean.payoutEligible, true);
  assert.equal(clean.payoutBlockers.length, 0);
  assert.equal(clean.totalPaidOutUsd, 8_400);

  // Payout hold + open critical breach + non-US W-8BEN missing blocks payout
  const blocked = computeParticipantProfile({
    trader: { ...baseTrader, id: "tr-test-2", country: "DE" },
    effectiveStatus: "active",
    accounts: fundedAccounts,
    positions: [],
    kycRecord: { ...verifiedKyc, status: "pending" },
    effectiveKycStatus: "pending",
    breaches: [criticalBreach],
    payouts: [],
    affiliates: [],
    governance: {
      allocationCapUsd: 300_000,
      taxFormOverride: "missing",
      payoutHold: {
        active: true,
        reason: "Chargeback velocity review",
        setAt: "2026-12-28T00:00:00Z",
        setBy: "Sarah Chen",
      },
    },
  });

  assert.equal(blocked.isCapExceeded, true);
  assert.equal(blocked.taxFormType, "W-8BEN");
  assert.equal(blocked.payoutEligible, false);
  assert.ok(blocked.payoutBlockers.some((b) => b.includes("KYC pending")));
  assert.ok(blocked.payoutBlockers.some((b) => b.includes("W-8BEN missing")));
  assert.ok(blocked.payoutBlockers.some((b) => b.includes("Payout hold")));
  assert.ok(blocked.payoutBlockers.some((b) => b.includes("critical breach")));
  assert.ok(blocked.riskScore >= 60);
});

test("computes cohort metrics and filters/sorts participants accurately", () => {
  const p1 = computeParticipantProfile({
    trader: baseTrader,
    effectiveStatus: "active",
    accounts: fundedAccounts,
    positions: [],
    kycRecord: verifiedKyc,
    effectiveKycStatus: "approved",
    breaches: [],
    payouts: [paidPayout],
    affiliates: [affiliate],
    governance: { tags: ["VIP"], taxFormOverride: "verified" },
  });

  const p2 = computeParticipantProfile({
    trader: { ...baseTrader, id: "tr-test-3", name: "Jonas Weber", email: "jonas@example.com", country: "DE", equity: 45_000, totalPnl: -3_200 },
    effectiveStatus: "suspended",
    accounts: [],
    positions: [],
    breaches: [criticalBreach],
    payouts: [],
    affiliates: [],
    governance: {
      tags: ["Watchlist"],
      taxFormOverride: "pending",
      blacklisted: {
        active: true,
        reason: "Confirmed latency arbitrage ring",
        scopes: ["identity", "ip-device"],
        setAt: "2026-12-29T00:00:00Z",
        setBy: "Risk Desk",
      },
    },
  });

  const metrics = computeParticipantCohortMetrics([p1, p2]);
  assert.equal(metrics.totalParticipants, 2);
  assert.equal(metrics.kycVerifiedCount, 1);
  assert.equal(metrics.kycVerifiedPct, 50);
  assert.equal(metrics.blacklistedCount, 1);
  assert.equal(metrics.capAlertCount, 1);

  const byRisk = filterAndSortParticipants([p1, p2], {
    cohort: "all",
    status: "all",
    phase: "all",
    country: "all",
    kyc: "all",
    risk: "all",
    tag: "all",
    query: "",
    sortBy: "riskScore",
    sortDir: "desc",
  });
  assert.equal(byRisk[0].trader.id, "tr-test-3");

  const byLogin = filterAndSortParticipants([p1, p2], {
    cohort: "all",
    status: "all",
    phase: "all",
    country: "all",
    kyc: "all",
    risk: "all",
    tag: "all",
    query: "501202",
    sortBy: "equity",
    sortDir: "desc",
  });
  assert.equal(byLogin.length, 1);
  assert.equal(byLogin[0].trader.id, "tr-test-1");
});

test("validates onboarding restrictions and mandatory governance audit reasons", () => {
  assert.ok(validateGovernanceReason("  ok ").includes("at least 5"));
  assert.equal(validateGovernanceReason("Chargeback alert on card"), null);

  const sanctioned = validateNewParticipantInput({
    name: "Test User",
    email: "user@example.com",
    country: "IR",
    allocationCapUsd: 400_000,
    existingEmails: [],
  });
  assert.equal(sanctioned.valid, false);
  assert.ok(sanctioned.error?.includes("sanctions"));

  const duplicate = validateNewParticipantInput({
    name: "Test User",
    email: "MAYA.LIN@EXAMPLE.COM",
    country: "GB",
    allocationCapUsd: 400_000,
    existingEmails: ["maya.lin@example.com"],
  });
  assert.equal(duplicate.valid, false);
  assert.ok(duplicate.error?.includes("already exists"));

  const valid = validateNewParticipantInput({
    name: "Clara Jensen",
    email: "clara.jensen@example.com",
    country: "GB",
    allocationCapUsd: 400_000,
    existingEmails: ["maya.lin@example.com"],
  });
  assert.equal(valid.valid, true);
});
