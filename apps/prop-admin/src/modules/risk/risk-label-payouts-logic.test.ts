import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_LABEL_ECONOMICS_POLICY,
  buildLabelVsPayoutsCsvRows,
  computeLabelVsPayoutsReport,
  validateLabelOverrideRationale,
} from "./risk-label-payouts-logic";
import type {
  Breach,
  Payout,
  Trader,
  TradingAccount,
} from "@/lib/platform/mock-data";

const REF_NOW = Date.parse("2026-12-20T12:00:00Z");

const TRADERS: Trader[] = [
  {
    id: "tr-1",
    tenantId: "t1",
    name: "Alice",
    email: "alice@example.com",
    country: "UK",
    status: "active",
    joinedAt: "2026-08-01T00:00:00Z",
    challengePhase: "funded",
    accountBalance: 100_000,
    equity: 102_000,
    totalPnl: 2000,
    winRate: 55,
    trades: 30,
  },
  {
    id: "tr-2",
    tenantId: "t1",
    name: "Bob",
    email: "bob@example.com",
    country: "DE",
    status: "active",
    joinedAt: "2026-09-01T00:00:00Z",
    challengePhase: "funded",
    accountBalance: 100_000,
    equity: 104_000,
    totalPnl: 4000,
    winRate: 57,
    trades: 45,
  },
];

const ACCOUNTS: TradingAccount[] = [
  {
    id: "acc-7", // divisible by 7 -> giveaway
    tenantId: "t1",
    traderId: "tr-1",
    traderName: "Alice",
    login: "MT5-007",
    platform: "MT5",
    type: "funded",
    phase: "funded",
    balance: 100_000,
    equity: 102_000,
    leverage: "1:100",
    currency: "USD",
    status: "active",
    createdAt: "2026-08-01T00:00:00Z",
  },
  {
    id: "acc-100", // evaluation account for same trader; should NOT receive payout share
    tenantId: "t1",
    traderId: "tr-1",
    traderName: "Alice",
    login: "MT5-100",
    platform: "MT5",
    type: "challenge",
    phase: "phase-1",
    balance: 100_000,
    equity: 101_000,
    leverage: "1:100",
    currency: "USD",
    status: "active",
    createdAt: "2026-09-01T00:00:00Z",
  },
  {
    id: "acc-10", // divisible by 5 -> third-party (with 15% affiliate drag)
    tenantId: "t1",
    traderId: "tr-2",
    traderName: "Bob",
    login: "MT5-010",
    platform: "MT5",
    type: "funded",
    phase: "funded",
    balance: 100_000,
    equity: 104_000,
    leverage: "1:100",
    currency: "USD",
    status: "active",
    createdAt: "2026-09-01T00:00:00Z",
  },
];

const PAYOUTS: Payout[] = [
  {
    id: "po-1",
    reference: "PO-1",
    tenantId: "t1",
    traderId: "tr-1",
    traderName: "Alice",
    amount: 6000,
    currency: "USD",
    method: "bank-transfer",
    status: "paid",
    profitSplit: 80,
    createdAt: "2026-12-10T00:00:00Z",
  },
  {
    id: "po-2",
    reference: "PO-2",
    tenantId: "t1",
    traderId: "tr-1",
    traderName: "Alice",
    amount: 1000,
    currency: "USD",
    method: "crypto",
    status: "pending",
    profitSplit: 80,
    createdAt: "2026-12-18T00:00:00Z",
  },
  {
    id: "po-3",
    reference: "PO-3",
    tenantId: "t1",
    traderId: "tr-2",
    traderName: "Bob",
    amount: 5000,
    currency: "USD",
    method: "crypto",
    status: "rejected",
    profitSplit: 80,
    createdAt: "2026-12-12T00:00:00Z",
  },
];

const BREACHES: Breach[] = [];

describe("risk-label-payouts-logic", () => {
  it("bills giveaways at $0, applies affiliate drag, excludes rejected payouts, and attributes funded-first", () => {
    const report = computeLabelVsPayoutsReport({
      accounts: ACCOUNTS,
      payouts: PAYOUTS,
      traders: TRADERS,
      breaches: BREACHES,
      range: "all",
      policy: DEFAULT_LABEL_ECONOMICS_POLICY, // fee 0.6%, affiliate 15%, giveaway budget $5000
      overridesByAccountId: {},
      referenceNowMs: REF_NOW,
    });

    const giveaway = report.groups.find((g) => g.key === "giveaway")!;
    assert.equal(giveaway.revenueUsd, 0);
    // Entire $6000 paid attributed to funded acc-7 (NOT split with phase-1 acc-100!)
    assert.equal(giveaway.disbursedPayoutsUsd, 6000);
    assert.equal(giveaway.pendingPayoutsUsd, 1000);
    assert.equal(giveaway.health, "breached"); // > $5000 giveaway budget

    // acc-100 (third-party): $100k * 0.006 * (1 - 0.15) = $510
    const thirdParty = report.groups.find((g) => g.key === "third-party")!;
    assert.equal(thirdParty.accountCount, 2); // acc-100 and acc-10
    assert.equal(thirdParty.revenueUsd, 1020);
    assert.equal(thirdParty.disbursedPayoutsUsd, 0); // rejected $5000 excluded!
  });

  it("moves accounts across label groups when manual overrides exist", () => {
    const report = computeLabelVsPayoutsReport({
      accounts: ACCOUNTS,
      payouts: PAYOUTS,
      traders: TRADERS,
      breaches: BREACHES,
      range: "all",
      policy: DEFAULT_LABEL_ECONOMICS_POLICY,
      overridesByAccountId: {
        "acc-10": {
          label: "vip-scaling",
          reason: "Promoted to VIP scaling cohort after 3 profitable cycles.",
          actor: "CRO",
          atIso: "2026-12-19T10:00:00Z",
        },
      },
      referenceNowMs: REF_NOW,
    });

    const vip = report.groups.find((g) => g.key === "vip-scaling")!;
    assert.equal(vip.accountCount, 1);
    assert.equal(vip.accounts[0].account.id, "acc-10");
    assert.equal(vip.accounts[0].isOverridden, true);
  });

  it("validates re-label rationale and builds summary and account CSV rows", () => {
    assert.ok(validateLabelOverrideRationale(""));
    assert.ok(validateLabelOverrideRationale("short"));
    assert.equal(validateLabelOverrideRationale("Verified partner referral account"), null);

    const report = computeLabelVsPayoutsReport({
      accounts: ACCOUNTS,
      payouts: PAYOUTS,
      traders: TRADERS,
      breaches: BREACHES,
      range: "all",
      policy: DEFAULT_LABEL_ECONOMICS_POLICY,
      overridesByAccountId: {},
      referenceNowMs: REF_NOW,
    });
    const summaryRows = buildLabelVsPayoutsCsvRows(report.groups, "summary");
    const accountRows = buildLabelVsPayoutsCsvRows(report.groups, "accounts");
    assert.equal(summaryRows.length, report.groups.length);
    assert.equal(accountRows.length, ACCOUNTS.length);
  });
});
