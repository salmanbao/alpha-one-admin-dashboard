import test from "node:test";
import assert from "node:assert/strict";
import {
  computeFleetRiskExposure,
  computeClusterUtilization,
  computeInvoiceFinancialBreakdown,
  computeLiveQueueRollup,
  DEFAULT_BROKER_CLUSTERS,
} from "./fleet-governance";

test("computeFleetRiskExposure aggregates funded capital, floating P&L, and risk tier per firm", () => {
  const tenants = [
    { id: "platform", name: "Platform", plan: "enterprise" as const, status: "active" as const },
    { id: "t-a", name: "Alpha Capital", plan: "growth" as const, status: "active" as const },
    { id: "t-b", name: "Beta Trading", plan: "scale" as const, status: "active" as const },
  ];
  const accounts = [
    { id: "a1", tenantId: "t-a", platform: "MT5", type: "funded" as const, balance: 500000, equity: 512000, status: "active" },
    { id: "a2", tenantId: "t-a", platform: "MT5", type: "challenge" as const, balance: 50000, equity: 49500, status: "pending" },
    { id: "a3", tenantId: "t-b", platform: "DXTrade", type: "funded" as const, balance: 150000, equity: 145000, status: "breached" },
  ];
  const breaches = [
    { id: "b1", tenantId: "t-a", severity: "critical" as const, status: "open" as const },
    { id: "b2", tenantId: "t-a", severity: "critical" as const, status: "open" as const },
    { id: "b3", tenantId: "t-b", severity: "warning" as const, status: "resolved" as const },
  ];
  const positions = [
    { id: "p1", tenantId: "t-a", pnl: 4200, volume: 1.5 },
    { id: "p2", tenantId: "t-b", pnl: -1800, volume: 0.5 },
  ];

  const summary = computeFleetRiskExposure(tenants, accounts, breaches, positions);
  assert.equal(summary.rows.length, 2);
  assert.equal(summary.totalFundedCapital, 650000);
  assert.equal(summary.totalFundedAccounts, 2);
  assert.equal(summary.totalChallengeAccounts, 1);
  assert.equal(summary.totalFloatingPnl, 2400);
  assert.equal(summary.totalOpenBreaches, 2);
  assert.equal(summary.criticalFirms, 1);
  assert.equal(summary.rows[0]?.tenantId, "t-a");
  assert.equal(summary.rows[0]?.riskTier, "critical");
  assert.equal(summary.rows[1]?.riskTier, "healthy");
});

test("computeClusterUtilization counts non-breached accounts for assigned tenants & matching engine", () => {
  const accounts = [
    { tenantId: "tenant-alpha", platform: "MT5", status: "active" },
    { tenantId: "tenant-alpha", platform: "MT5", status: "breached" },
    { tenantId: "tenant-gamma", platform: "MT5", status: "pending" },
    { tenantId: "tenant-alpha", platform: "DXTrade", status: "active" },
  ];

  const rows = computeClusterUtilization(DEFAULT_BROKER_CLUSTERS, accounts);
  const mt5Ny4 = rows.find((r) => r.id === "srv-mt5-ny4");
  assert.ok(mt5Ny4);
  assert.equal(mt5Ny4.activeAccounts, 2);
});

test("computeInvoiceFinancialBreakdown separates plan vs usage vs tax and skips cancelled", () => {
  const breakdown = computeInvoiceFinancialBreakdown([
    {
      id: "inv-1",
      tenantId: "t1",
      status: "paid",
      total: 1180,
      lines: [
        { description: "Growth subscription", amount: 900 },
        { description: "API overage", amount: 100 },
      ],
    },
    {
      id: "inv-2",
      tenantId: "t2",
      status: "past due",
      total: 590,
      lines: [{ description: "Starter subscription", amount: 500 }],
    },
    {
      id: "inv-3",
      tenantId: "t3",
      status: "cancelled",
      total: 9999,
      lines: [{ description: "Enterprise plan", amount: 9999 }],
    },
  ]);

  assert.equal(breakdown.mrr, 1770);
  assert.equal(breakdown.arr, 1770 * 12);
  assert.equal(breakdown.planRevenue, 1400);
  assert.equal(breakdown.usageRevenue, 100);
  assert.equal(breakdown.taxAndFeesRevenue, 270);
  assert.equal(breakdown.paidCount, 1);
  assert.equal(breakdown.pastDueCount, 1);
  assert.equal(breakdown.outstandingTotal, 590);
});

test("computeLiveQueueRollup calculates open counts and SLA breaches accurately", () => {
  const now = new Date("2026-11-29T12:00:00Z").getTime();
  const rollup = computeLiveQueueRollup(
    {
      kycTimestamps: ["2026-11-29T08:00:00Z", "2026-11-29T10:00:00Z"],
      riskTimestamps: ["2026-11-28T18:00:00Z"],
      payoutTimestamps: ["2026-11-27T00:00:00Z"],
      supportTimestamps: [],
    },
    now,
  );
  assert.equal(rollup.kyc.count, 2);
  assert.equal(rollup.kyc.oldestHours, 4);
  assert.equal(rollup.kyc.slaBreached, false);
  assert.equal(rollup.risk.oldestHours, 18);
  assert.equal(rollup.risk.slaBreached, true);
  assert.equal(rollup.payouts.slaBreached, true);
  assert.equal(rollup.totalOpen, 4);
});
