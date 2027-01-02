import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { TradingAccount } from "@/lib/platform/mock-data";
import {
  DEFAULT_CRYPTO_WASH_POLICY,
  buildCryptoAuditCsvRows,
  buildCryptoFundingWashReport,
  filterAndSortCryptoAudits,
  validateCryptoDispositionNote,
  validateCryptoWashPolicy,
} from "./crypto-funding-wash-logic";

const ACCOUNTS: TradingAccount[] = Array.from({ length: 8 }, (_, i) => ({
  id: `acc-${i + 1}`,
  tenantId: "t1",
  traderId: `tr-${i + 1}`,
  traderName: `Crypto Trader ${i + 1}`,
  login: `PERP-${100 + i}`,
  platform: "DXTrade",
  type: "funded",
  phase: "funded",
  balance: 100000,
  equity: 104000,
  leverage: "1:10",
  currency: "USD",
  status: "active",
  createdAt: "2026-01-01T00:00:00.000Z",
}));

describe("crypto-funding-wash-logic", () => {
  it("hydrates multi-venue perp records with distinct typologies and venue snapshots", () => {
    const report = buildCryptoFundingWashReport({
      tenantId: "t1",
      accounts: ACCOUNTS,
      positions: [],
      overridesById: {},
      policy: DEFAULT_CRYPTO_WASH_POLICY,
    });

    assert.equal(report.records.length, 8);
    assert.equal(report.venueSnapshots.length, 4);
    assert.equal(
      report.venueSnapshots.find((v) => v.venue === "Hyperliquid")?.cadence,
      "1h",
    );
    assert.equal(
      report.venueSnapshots.find((v) => v.venue === "Bybit")?.cadence,
      "8h",
    );
    assert.ok(report.records.some((r) => r.typology === "cross_venue_wash"));
    assert.ok(report.records.some((r) => r.typology === "funding_rate_arb"));
    assert.ok(
      report.records.some((r) => r.typology === "funding_snapshot_snipe"),
    );
    assert.ok(report.flaggedCount > 0);
  });

  it("applies persisted deduction/breach overrides accurately to net payable", () => {
    const base = buildCryptoFundingWashReport({
      tenantId: "t1",
      accounts: ACCOUNTS,
      positions: [],
      overridesById: {},
      policy: DEFAULT_CRYPTO_WASH_POLICY,
    });
    const target = base.records.find((r) => r.status === "flagged_review")!;

    const updated = buildCryptoFundingWashReport({
      tenantId: "t1",
      accounts: ACCOUNTS,
      positions: [],
      overridesById: {
        [target.id]: {
          status: "deducted",
          deductedAmountUsd: 1500,
          note: "Deducted correlated wash leg",
          actor: "Risk Admin",
          escalatedCaseId: "RC-999",
        },
      },
      policy: DEFAULT_CRYPTO_WASH_POLICY,
    });

    const row = updated.records.find((r) => r.id === target.id)!;
    assert.equal(row.status, "deducted");
    assert.equal(row.appliedDeductionUsd, 1500);
    assert.equal(row.escalatedCaseId, "RC-999");
    assert.equal(
      row.netPayableUsd,
      Math.round(
        (row.grossTradingPnlUsd -
          row.fundingNetUsd -
          row.tradingFeesUsd -
          1500) *
          100,
      ) / 100,
    );
    assert.equal(updated.totalDeductedUsd, 1500);
  });

  it("filters, sorts, validates policy/notes, and builds CSV rows", () => {
    const report = buildCryptoFundingWashReport({
      tenantId: "t1",
      accounts: ACCOUNTS,
      positions: [],
      overridesById: {},
      policy: DEFAULT_CRYPTO_WASH_POLICY,
    });

    const washOnly = filterAndSortCryptoAudits(report.records, {
      search: "",
      venue: "all",
      typology: "cross_venue_wash",
      status: "all",
      sortKey: "wash_score_desc",
    });
    assert.ok(washOnly.length >= 1);

    assert.ok(validateCryptoDispositionNote("short") !== null);
    assert.equal(
      validateCryptoDispositionNote("Verified venue orderbook timestamp match"),
      null,
    );
    assert.equal(validateCryptoWashPolicy(DEFAULT_CRYPTO_WASH_POLICY), null);
    assert.ok(
      validateCryptoWashPolicy({
        ...DEFAULT_CRYPTO_WASH_POLICY,
        washScoreFlagThreshold: 85,
        criticalWashThreshold: 80,
      }) !== null,
    );

    const csv = buildCryptoAuditCsvRows(washOnly);
    assert.equal(csv.length, washOnly.length);
    assert.equal(csv[0].Typology, "cross_venue_wash");
  });
});
