import test from "node:test";
import assert from "node:assert/strict";
import {
  computeChargebackRatios,
  computeFuturesTrailingDrawdown,
  computeProportionalCopyLots,
  computeSaltedAuditHash,
  computeTenantMarginMetrics,
  detectCrossAccountHedge,
  detectLoginRangeCollision,
  evaluateLoginRangeCapacity,
  matchFraudConsortiumIdentifier,
  mergeCustomTenants,
  resolveFuturesContractCap,
  selectCascadingMid,
  validateAccountMerge,
  validateTaxSubmission,
  type LoginRangeBlock,
  type MidRouteRule,
} from "./audit-workflows";

test("validateTaxSubmission enforces W-9 9-digit TIN and W-8BEN foreign TIN", () => {
  const badW9 = validateTaxSubmission({
    isUsPerson: true,
    legalName: "Alex Rivera",
    country: "United States",
    tinOrSsn: "12345",
  });
  assert.equal(badW9.valid, false);
  assert.equal(badW9.formType, "W-9");

  const goodW9 = validateTaxSubmission({
    isUsPerson: true,
    legalName: "Alex Rivera",
    country: "United States",
    tinOrSsn: "123-45-6789",
  });
  assert.equal(goodW9.valid, true);
  assert.equal(goodW9.maskedTin, "*****6789");

  const goodW8 = validateTaxSubmission({
    isUsPerson: false,
    legalName: "Elena Rostova",
    country: "United Kingdom",
    tinOrSsn: "GB9812345",
  });
  assert.equal(goodW8.valid, true);
  assert.equal(goodW8.formType, "W-8BEN");
});

test("computeFuturesTrailingDrawdown distinguishes EOD vs Intraday & locks at origin", () => {
  const eod = computeFuturesTrailingDrawdown({
    mode: "eod",
    startingBalance: 50000,
    maxTrailingDrawdownUsd: 2500,
    currentBalance: 51200,
    currentEquity: 51900,
    eodHighWaterMark: 51500,
    intradayHighWaterMark: 53000,
    lockAtStartingBalance: true,
  });
  assert.equal(eod.activeHighWaterMark, 51500);
  assert.equal(eod.liquidationThresholdUsd, 49000);
  assert.equal(eod.remainingBufferUsd, 2200);
  assert.equal(eod.lockedAtOrigin, false);

  const intradayLocked = computeFuturesTrailingDrawdown({
    mode: "intraday",
    startingBalance: 50000,
    maxTrailingDrawdownUsd: 2500,
    currentBalance: 52500,
    currentEquity: 53200,
    eodHighWaterMark: 52500,
    intradayHighWaterMark: 53500,
    lockAtStartingBalance: true,
  });
  assert.equal(intradayLocked.lockedAtOrigin, true);
  assert.equal(intradayLocked.liquidationThresholdUsd, 50000);
  assert.equal(resolveFuturesContractCap(5000).maxMiniContracts, 6);
});

test("validateAccountMerge blocks open positions, mixed programs, and cap overflow", () => {
  const blocked = validateAccountMerge(
    [
      { id: "A1", programName: "2-Step Prime", phase: "funded", status: "active", startingBalance: 250000, openPositionCount: 1 },
      { id: "A2", programName: "2-Step Prime", phase: "funded", status: "active", startingBalance: 200000, openPositionCount: 0 },
    ],
    400000,
  );
  assert.equal(blocked.eligible, false);
  assert.equal(blocked.reasons.length, 2);

  const ok = validateAccountMerge(
    [
      { id: "A1", programName: "2-Step Prime", phase: "funded", status: "active", startingBalance: 100000, openPositionCount: 0 },
      { id: "A2", programName: "2-Step Prime", phase: "funded", status: "active", startingBalance: 200000, openPositionCount: 0 },
    ],
    400000,
  );
  assert.equal(ok.eligible, true);
  assert.equal(ok.combinedCapitalUsd, 300000);
});

test("detectCrossAccountHedge and computeProportionalCopyLots guard multi-account execution", () => {
  const hedge = detectCrossAccountHedge("ACC-90210", "XAUUSD", "BUY", [
    { accountId: "ACC-77105", symbol: "XAUUSD", side: "SELL", lots: 1.5 },
    { accountId: "ACC-90210", symbol: "EURUSD", side: "SELL", lots: 1.0 },
  ]);
  assert.equal(hedge.detected, true);
  assert.deepEqual(hedge.conflictingAccountIds, ["ACC-77105"]);
  assert.equal(hedge.totalOpposingLots, 1.5);

  const clean = detectCrossAccountHedge("ACC-90210", "XAUUSD", "SELL", [
    { accountId: "ACC-77105", symbol: "XAUUSD", side: "SELL", lots: 1.5 },
  ]);
  assert.equal(clean.detected, false);

  assert.equal(computeProportionalCopyLots(2.0, 200000, 50000), 0.5);
});

test("chargeback VAMP/ECP math and MID cascading route selection", () => {
  const ratios = computeChargebackRatios({
    visaTxCount: 1000,
    visaDisputes: 4,
    visaTc40FraudAlerts: 6,
    mcTxCount: 1000,
    mcDisputes: 5,
    rdrDeflectedCount: 12,
    avgTicketUsd: 350,
  });
  assert.equal(ratios.visaVampRatioPct, 1.0);
  assert.equal(ratios.visaStatus, "breach");
  assert.equal(ratios.mastercardStatus, "safe");
  assert.equal(ratios.preventedLossUsd, 4200);

  const rules: MidRouteRule[] = [
    {
      id: "mid-1",
      pspName: "Checkout.com EU",
      priority: 1,
      regions: ["EU", "UK"],
      cardNetworks: ["VISA", "MASTERCARD"],
      approvalRatePct: 91.2,
      vampRatioPct: 0.94, // over cap -> skip!
      enabled: true,
      dailyVolumeUsedUsd: 10000,
      dailyCapUsd: 100000,
    },
    {
      id: "mid-2",
      pspName: "Nuvei High-Risk",
      priority: 2,
      regions: ["GLOBAL"],
      cardNetworks: ["VISA", "MASTERCARD"],
      approvalRatePct: 88.7,
      vampRatioPct: 0.42,
      enabled: true,
      dailyVolumeUsedUsd: 15000,
      dailyCapUsd: 100000,
    },
  ];
  const selected = selectCascadingMid(rules, "EU", "VISA", 549);
  assert.equal(selected?.id, "mid-2");
});

test("PFaaS GMV rev-share & COGS margin + broker sharding + fraud consortium hashing", () => {
  const margin = computeTenantMarginMetrics({
    tenantId: "t-1",
    tenantName: "Alpha",
    baseSaasFeeUsd: 4500,
    monthlyGmvUsd: 1_000_000,
    revShareBps: 150, // 1.5% = $15,000
    kycVerificationsCount: 500,
    kycUnitCostUsd: 2.2,
    cmeSeatsCount: 200,
    cmeSeatCostUsd: 12,
    bridgeHostCostUsd: 900,
    aiTokenCostUsd: 300,
  });
  assert.equal(margin.revShareUsd, 15000);
  assert.equal(margin.totalRevenueUsd, 19500);
  assert.equal(margin.totalPassThroughCogsUsd, 4700);
  assert.equal(margin.unprofitable, false);

  const blocks: LoginRangeBlock[] = [
    { id: "b1", serverId: "MT5-LIVE-01", tenantId: "t1", tenantName: "Alpha", startLogin: 100000, endLogin: 149999, activeLogins: 42500 },
  ];
  assert.equal(evaluateLoginRangeCapacity(blocks[0]).exhaustionWarning, true);
  assert.ok(
    detectLoginRangeCollision(blocks, { serverId: "MT5-LIVE-01", startLogin: 140000, endLogin: 160000 }),
  );
  assert.equal(
    detectLoginRangeCollision(blocks, { serverId: "MT5-LIVE-01", startLogin: 150000, endLogin: 199999 }),
    null,
  );

  const h1 = computeSaltedAuditHash("Chargeback.Ring@Proton.me ");
  const h2 = computeSaltedAuditHash("chargeback.ring@proton.me");
  assert.equal(h1, h2);
  assert.equal(h1.length, 64);

  const hit = matchFraudConsortiumIdentifier("chargeback.ring@proton.me");
  assert.equal(hit?.id, "FC-9001");

  const merged = mergeCustomTenants(
    [{ id: "t-a", name: "Old" }],
    [{ id: "t-a", name: "Updated" }, { id: "t-b", name: "New KYB Firm" }],
  );
  assert.equal(merged.length, 2);
  assert.equal(merged.find((t) => t.id === "t-a")?.name, "Updated");
});
