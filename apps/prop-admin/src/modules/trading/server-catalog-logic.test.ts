import test from "node:test";
import assert from "node:assert/strict";
import type {
  BridgeServer,
  BrokerGroupMapping,
} from "@/modules/trading/pages/bridge-infrastructure-pages";
import {
  auditBrokerGroupHealth,
  buildEnrichedBridgeServers,
  buildServerCatalogCsvRows,
  computeAllInCostPips,
  computeServerCatalogMetrics,
  filterBridgeServers,
  simulateExecutionRoute,
  validateBrokerGroupInput,
  validateFailoverReason,
  validateServerFormInput,
} from "@/modules/trading/server-catalog-logic";

const SERVERS: BridgeServer[] = [
  {
    id: "srv-1",
    name: "Terra-LD4-01",
    platform: "MT5",
    region: "London LD4",
    endpoint: "ld4.internal:443",
    status: "online",
    latencyMs: 8,
    accounts: 920,
    maxAccounts: 1000,
    routingMode: "Hybrid Threshold",
    spreadMarkupPips: 0.2,
    lpProvider: "LMAX",
    hybridThresholdLots: 5,
    hybridThresholdBalanceUsd: 100_000,
  },
  {
    id: "srv-2",
    name: "Terra-LD4-02",
    platform: "MT5",
    region: "London LD4",
    endpoint: "ld4-b.internal:443",
    status: "online",
    latencyMs: 10,
    accounts: 120,
    maxAccounts: 1000,
    routingMode: "A-Book (STP)",
    spreadMarkupPips: 0.1,
    lpProvider: "PrimeXM",
  },
  {
    id: "srv-3",
    name: "DX-EU-01",
    platform: "DXTrade",
    region: "Frankfurt FR2",
    endpoint: "fr2.internal:8443",
    status: "degraded",
    latencyMs: 86,
    accounts: 90,
    maxAccounts: 500,
    routingMode: "B-Book (Internal)",
    spreadMarkupPips: 0.4,
    lpProvider: "Internal",
  },
];

const GROUPS: BrokerGroupMapping[] = [
  {
    id: "g-1",
    challenge: "$100K Pro",
    phase: "Funded",
    platform: "MT5",
    server: "Terra-LD4-01",
    groupName: "real\\funded-100k",
    spreadMarkupPips: 0.2,
    commissionPerLot: 3.0,
    leverage: "1:50",
    swapFree: false,
  },
  {
    id: "g-2",
    challenge: "Instant 200K",
    phase: "Funded",
    platform: "TradeLocker",
    server: "DX-EU-01",
    groupName: "tl-instant-200k",
    spreadMarkupPips: 0.25,
    commissionPerLot: 4.0,
    leverage: "1:30",
    swapFree: true,
  },
  {
    id: "g-3",
    challenge: "Legacy",
    phase: "Phase 1",
    platform: "MT4",
    server: "Missing-Node",
    groupName: "old\\mt4",
    spreadMarkupPips: 0.3,
    commissionPerLot: 3.5,
    leverage: "1:100",
    swapFree: false,
  },
];

test("buildEnrichedBridgeServers computes capacity alerts, cert expiry, and linked groups", () => {
  const enriched = buildEnrichedBridgeServers(
    SERVERS,
    {
      "srv-1": { failoverServerId: "srv-2", tlsCertDaysRemaining: 14 },
    },
    GROUPS,
  );

  const s1 = enriched.find((s) => s.id === "srv-1")!;
  assert.equal(s1.loadPct, 92);
  assert.equal(s1.capacityAlert, true);
  assert.equal(s1.certExpiringSoon, true);
  assert.equal(s1.linkedGroupCount, 1);
  assert.equal(s1.failoverServerName, "Terra-LD4-02");
});

test("auditBrokerGroupHealth detects platform mismatch, orphan server, and degraded node", () => {
  const enriched = buildEnrichedBridgeServers(SERVERS, {}, GROUPS);
  const issues = auditBrokerGroupHealth(GROUPS, enriched);

  assert.ok(issues.some((i) => i.groupId === "g-2" && i.code === "PLATFORM_MISMATCH"));
  assert.ok(issues.some((i) => i.groupId === "g-2" && i.code === "SERVER_DEGRADED"));
  assert.ok(issues.some((i) => i.groupId === "g-3" && i.code === "ORPHAN_SERVER"));

  const metrics = computeServerCatalogMetrics(enriched, issues);
  assert.equal(metrics.totalServers, 3);
  assert.equal(metrics.onlineServers, 2);
  assert.equal(metrics.degradedServers, 1);
  assert.equal(metrics.hybridCount, 1);
  assert.equal(metrics.aBookCount, 1);
  assert.equal(metrics.bBookCount, 1);
});

test("simulateExecutionRoute resolves Hybrid Threshold and automatic failover", () => {
  const enriched = buildEnrichedBridgeServers(
    SERVERS,
    { "srv-1": { failoverServerId: "srv-2" } },
    GROUPS,
  );

  // Below thresholds -> B-Book
  const bBook = simulateExecutionRoute(
    { platform: "MT5", phase: "Funded", orderLots: 1, accountBalanceUsd: 50_000 },
    enriched,
    GROUPS,
  );
  assert.equal(bBook.resolvedBook, "B-Book (Internal)");
  assert.equal(bBook.allInCostPips, 0.5);

  // Exceeds lot threshold -> A-Book
  const aBook = simulateExecutionRoute(
    { platform: "MT5", phase: "Funded", orderLots: 6, accountBalanceUsd: 50_000 },
    enriched,
    GROUPS,
  );
  assert.equal(aBook.resolvedBook, "A-Book (STP)");

  // Draining primary triggers failover to standby
  const withDrain = enriched.map((s) =>
    s.id === "srv-1" ? { ...s, draining: true } : s,
  );
  const failedOver = simulateExecutionRoute(
    { platform: "MT5", phase: "Funded", orderLots: 1, accountBalanceUsd: 50_000 },
    withDrain,
    GROUPS,
  );
  assert.equal(failedOver.failoverUsed, true);
  assert.equal(failedOver.failoverFromName, "Terra-LD4-01");
  assert.equal(failedOver.matchedServer?.name, "Terra-LD4-02");
  assert.equal(failedOver.resolvedBook, "A-Book (STP)");
});

test("filters, cost rollup, validators, and CSV builder work accurately", () => {
  const enriched = buildEnrichedBridgeServers(SERVERS, {}, GROUPS);
  assert.equal(
    filterBridgeServers(enriched, {
      search: "primexm",
      platform: "MT5",
      routingMode: "A-Book (STP)",
      status: "online",
    }).length,
    1,
  );
  assert.equal(computeAllInCostPips(0.2, 3.5), 0.55);
  assert.equal(
    validateServerFormInput({ name: "A", endpoint: "bad", maxAccounts: 2 }).valid,
    false,
  );
  assert.equal(
    validateServerFormInput({ name: "MT5-01", endpoint: "ld4:443", maxAccounts: 500 }).valid,
    true,
  );
  assert.equal(
    validateBrokerGroupInput({
      challenge: "Pro",
      groupName: "g",
      spreadMarkupPips: -1,
      commissionPerLot: 3,
      leverage: "bad",
    }).valid,
    false,
  );
  assert.equal(validateFailoverReason("no").valid, false);
  assert.equal(validateFailoverReason("Latency spike on LD4").valid, true);

  const csvRows = buildServerCatalogCsvRows(enriched);
  assert.equal(csvRows.length, 3);
  assert.equal(csvRows[0]!.name, "Terra-LD4-01");
});
