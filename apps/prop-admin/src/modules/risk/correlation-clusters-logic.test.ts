import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ClusterCase } from "@/lib/clusters-store";
import type {
  Payout,
  Position,
  Trader,
  TradingAccount,
} from "@/lib/platform/mock-data";
import {
  DEFAULT_CORRELATION_POLICY,
  buildClustersCsvRows,
  buildCorrelationClustersReport,
  filterAndSortClusters,
  validateClusterReason,
  validateCorrelationPolicy,
} from "./correlation-clusters-logic";

const TRADERS: Trader[] = [
  {
    id: "tr-1",
    tenantId: "t1",
    name: "Elena Vance",
    email: "elena@example.com",
    country: "GB",
    status: "active",
    joinedAt: "2026-01-01T00:00:00.000Z",
    challengePhase: "funded",
    accountBalance: 100000,
    equity: 104000,
    totalPnl: 4000,
    winRate: 60,
    trades: 20,
  },
  {
    id: "tr-2",
    tenantId: "t1",
    name: "Marcus Chen",
    email: "marcus@example.com",
    country: "US",
    status: "active",
    joinedAt: "2026-01-02T00:00:00.000Z",
    challengePhase: "phase-1",
    accountBalance: 50000,
    equity: 51000,
    totalPnl: 1000,
    winRate: 52,
    trades: 15,
  },
];

const ACCOUNTS: TradingAccount[] = [
  {
    id: "acc-1",
    tenantId: "t1",
    traderId: "tr-1",
    traderName: "Elena Vance",
    login: "100001",
    platform: "MT5",
    type: "funded",
    phase: "funded",
    balance: 100000,
    equity: 104000,
    leverage: "1:100",
    currency: "USD",
    status: "active",
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "acc-2",
    tenantId: "t1",
    traderId: "tr-2",
    traderName: "Marcus Chen",
    login: "100002",
    platform: "MT5",
    type: "challenge",
    phase: "phase-1",
    balance: 50000,
    equity: 51000,
    leverage: "1:100",
    currency: "USD",
    status: "active",
    createdAt: "2026-01-02T00:00:00.000Z",
  },
];

const PAYOUTS: Payout[] = [
  {
    id: "p1",
    tenantId: "t1",
    traderId: "tr-1",
    traderName: "Elena Vance",
    amount: 6000,
    currency: "USD",
    method: "bank-transfer",
    status: "pending",
    profitSplit: 80,
    createdAt: "2026-05-10T00:00:00.000Z",
    reference: "PO-101",
  },
  {
    id: "p2",
    tenantId: "t1",
    traderId: "tr-1",
    traderName: "Elena Vance",
    amount: 2500,
    currency: "USD",
    method: "bank-transfer",
    status: "paid",
    profitSplit: 80,
    createdAt: "2026-04-10T00:00:00.000Z",
    reference: "PO-102",
  },
];

const POSITIONS: Position[] = [
  {
    id: "pos-1",
    tenantId: "t1",
    accountId: "acc-1",
    traderId: "tr-1",
    symbol: "EURUSD",
    side: "buy",
    volume: 1,
    entryPrice: 1.08,
    currentPrice: 1.082,
    pnl: 200,
    pnlPct: 0.2,
    swap: 0,
    openedAt: "2026-05-10T08:00:00.000Z",
  },
];

const CLUSTERS: ClusterCase[] = [
  {
    id: "cluster-ring-1",
    accountIds: ["acc-1", "acc-2"],
    accountLogins: ["100001", "100002"],
    traderIds: ["tr-1", "tr-2"],
    traderNames: ["Elena Vance", "Marcus Chen"],
    signals: ["ip-overlap", "mirrored-fills", "shared-referral"],
    evidence: ["Shared IP 203.0.113.42", "Mirrored EURUSD fills"],
    status: "candidate",
    notes: [],
    createdAt: "2026-05-10T09:00:00.000Z",
  },
  {
    id: "cluster-single-2",
    accountIds: ["acc-2", "acc-3"],
    accountLogins: ["100002", "100003"],
    traderIds: ["tr-2", "tr-3"],
    traderNames: ["Marcus Chen", "Unknown"],
    signals: ["ip-overlap"],
    evidence: ["Shared office IP"],
    status: "candidate",
    notes: [],
    createdAt: "2026-05-11T09:00:00.000Z",
  },
];

describe("correlation-clusters-logic", () => {
  it("classifies typologies, aggregates exposure/pending payouts, and merges ops overrides", () => {
    const report = buildCorrelationClustersReport({
      clusters: CLUSTERS,
      accounts: ACCOUNTS,
      traders: TRADERS,
      payouts: PAYOUTS,
      positions: POSITIONS,
      overridesByClusterId: {
        "cluster-ring-1": {
          enforcement: "quarantined",
          escalatedCaseId: "RC-501",
          extraNotes: [
            {
              id: "n1",
              text: "Quarantined pending interview",
              at: "2026-05-12T00:00:00.000Z",
              actor: "Risk Lead",
            },
          ],
        },
      },
      fraudFlaggedIds: new Set(["cluster-ring-1"]),
      policy: DEFAULT_CORRELATION_POLICY,
    });

    assert.equal(report.totalClusters, 2);
    assert.equal(report.multiSignalCount, 1);
    assert.equal(report.quarantinedOrBannedCount, 1);
    assert.equal(report.totalPendingPayoutsAtRiskUsd, 6000);

    const ring = report.records.find((r) => r.cluster.id === "cluster-ring-1");
    const single = report.records.find((r) => r.cluster.id === "cluster-single-2");
    assert.ok(ring && single);

    assert.equal(ring.typology, "funded_hedging_ring");
    assert.equal(ring.combinedBalanceUsd, 150000);
    assert.equal(ring.pendingPayoutsUsd, 6000);
    assert.equal(ring.realizedPayoutsUsd, 2500);
    assert.equal(ring.fundedAccountsCount, 1);
    assert.equal(ring.enforcement, "quarantined");
    assert.equal(ring.escalatedCaseId, "RC-501");
    assert.equal(ring.hasFraudFlag, true);
    assert.equal(ring.allNotes.length, 1);
    assert.ok(ring.timingOverlapRows.length >= 1);
    assert.equal(ring.riskTier, "critical");

    assert.equal(single.typology, "single_signal_watch");
    assert.equal(single.riskTier, "low");
  });

  it("filters, sorts, validates policy/reasons, and builds CSV rows", () => {
    const report = buildCorrelationClustersReport({
      clusters: CLUSTERS,
      accounts: ACCOUNTS,
      traders: TRADERS,
      payouts: PAYOUTS,
      positions: POSITIONS,
      overridesByClusterId: {},
      fraudFlaggedIds: new Set(),
      policy: DEFAULT_CORRELATION_POLICY,
    });

    const filtered = filterAndSortClusters(report.records, {
      search: "elena",
      status: "candidate",
      signal: "mirrored-fills",
      typology: "funded_hedging_ring",
      multiSignalOnly: true,
      sortKey: "pending_payouts_desc",
    });
    assert.equal(filtered.length, 1);
    assert.equal(filtered[0].cluster.id, "cluster-ring-1");

    assert.ok(validateClusterReason("short") !== null);
    assert.equal(validateClusterReason("Verified family household IP"), null);
    assert.equal(validateCorrelationPolicy(DEFAULT_CORRELATION_POLICY), null);
    assert.ok(
      validateCorrelationPolicy({
        ...DEFAULT_CORRELATION_POLICY,
        minSignalsToEscalate: 9,
      }) !== null,
    );

    const csv = buildClustersCsvRows(filtered);
    assert.equal(csv.length, 1);
    assert.equal(csv[0].Typology, "funded_hedging_ring");
    assert.equal(csv[0].PendingPayoutsUSD, 6000);
  });
});
