import test from "node:test";
import assert from "node:assert/strict";
import type { Position, Trader, TradingAccount } from "@/lib/platform/mock-data";
import type { BridgeServer } from "@/modules/trading/pages/bridge-infrastructure-pages";
import {
  buildAccountConfigCsvRow,
  buildAccountConfigurationSnapshot,
  computeAccountRiskHeadroom,
  computeConfigFieldDiffs,
  parseSafeLocalDatetime,
  toLocalInputValue,
  validateAccountConfigurationDraft,
  validateInterventionPayload,
} from "@/modules/trading/account-configuration-logic";

const NOW_ISO = "2026-12-30T12:00:00.000Z";

const SAMPLE_ACCOUNT: TradingAccount = {
  id: "acc-cfg-1",
  tenantId: "t-1",
  traderId: "tr-cfg-1",
  traderName: "Elena Rostova",
  login: "882049",
  platform: "MT5",
  type: "challenge",
  phase: "phase-1",
  balance: 100000,
  equity: 101500,
  leverage: "1:100",
  currency: "USD",
  status: "active",
  createdAt: "2026-10-01T00:00:00.000Z",
};

const SAMPLE_TRADER: Trader = {
  id: "tr-cfg-1",
  tenantId: "t-1",
  name: "Elena Rostova",
  email: "elena@propfirm.io",
  country: "GB",
  status: "active",
  joinedAt: "2026-01-15",
  challengePhase: "phase-1",
  accountBalance: 100000,
  equity: 101500,
  totalPnl: 1500,
  winRate: 62,
  trades: 30,
};

const SAMPLE_SERVERS: BridgeServer[] = [
  {
    id: "srv-1",
    name: "Terra-LD4-01",
    platform: "MT5",
    region: "EU West (LD4)",
    endpoint: "terra-ld4-01.equinix.com:443",
    status: "online",
    latencyMs: 12,
    accounts: 120,
    maxAccounts: 500,
    routingMode: "A-Book (STP)",
    spreadMarkupPips: 0.2,
    lpProvider: "LMAX",
  },
];

const SAMPLE_POSITIONS: Position[] = [
  {
    id: "pos-1",
    tenantId: "t-1",
    accountId: "acc-cfg-1",
    traderId: "tr-cfg-1",
    symbol: "EURUSD",
    side: "buy",
    volume: 1.5,
    entryPrice: 1.08,
    currentPrice: 1.084,
    pnl: 600,
    pnlPct: 0.6,
    swap: -4,
    openedAt: "2026-12-30T08:00:00.000Z",
  },
  {
    id: "pos-2",
    tenantId: "t-1",
    accountId: "acc-cfg-1",
    traderId: "tr-cfg-1",
    symbol: "XAUUSD",
    side: "sell",
    volume: 0.5,
    entryPrice: 2640,
    currentPrice: 2644,
    pnl: -200,
    pnlPct: -0.2,
    swap: 0,
    openedAt: "2026-12-30T09:00:00.000Z",
  },
];

test("safe datetime helpers never throw on empty or invalid input", () => {
  assert.equal(parseSafeLocalDatetime("", NOW_ISO), "");
  assert.equal(parseSafeLocalDatetime("not-a-date", NOW_ISO), NOW_ISO);
  assert.equal(toLocalInputValue(""), "");
  assert.equal(toLocalInputValue("invalid"), "");
  assert.equal(toLocalInputValue("2026-12-30T14:30:00.000Z"), "2026-12-30T14:30");
});

test("buildAccountConfigurationSnapshot merges interventions, positions, and persisted overrides", () => {
  const snapshot = buildAccountConfigurationSnapshot({
    account: SAMPLE_ACCOUNT,
    trader: SAMPLE_TRADER,
    bridgeServers: SAMPLE_SERVERS,
    manualRecord: undefined,
    interventionOverride: {
      balanceDeltaUsd: 500,
      extendedDays: 10,
      statusOverride: "passed",
      phaseOverride: "Phase 2",
      closeOnlyOverride: true,
      serverGroupOverride: "mt5\\funded\\vip\\100k",
      leverageOverride: 50,
    },
    persistedConfig: {
      updatedAt: NOW_ISO,
      updatedBy: "admin",
      revisions: [],
      patch: {
        profitSplit: 90,
        drawdownModel: "static",
        allowWeekendHolding: true,
      },
    },
    positions: SAMPLE_POSITIONS,
    nowIso: NOW_ISO,
  });

  assert.equal(snapshot.userEmail, "elena@propfirm.io");
  assert.equal(snapshot.effectivePhase, "Phase 2");
  assert.equal(snapshot.effectiveStatus, "passed");
  assert.equal(snapshot.effectiveBalance, 102000);
  assert.equal(snapshot.effectiveEquity, 102000);
  assert.equal(snapshot.closeOnlyActive, true);
  assert.equal(snapshot.openPositionsCount, 2);
  assert.equal(snapshot.floatingPnlUsd, 400);
  assert.equal(snapshot.openLotsTotal, 2);
  assert.equal(snapshot.config.profitSplit, 90);
  assert.equal(snapshot.config.drawdownModel, "static");
  assert.equal(snapshot.config.allowWeekendHolding, true);
  assert.equal(snapshot.config.managerGroup, "mt5\\funded\\vip\\100k");
  assert.equal(snapshot.config.leverage, "1:50");
  assert.equal(snapshot.hasCustomOverrides, true);

  const csvRow = buildAccountConfigCsvRow(snapshot);
  assert.equal(csvRow.closeOnly, "Yes");
  assert.equal(csvRow.profitSplit, 90);
  assert.equal(csvRow.drawdownModel, "static");
  assert.equal(csvRow.leverage, "1:50");
});

test("computeAccountRiskHeadroom calculates buffers and health grade thresholds", () => {
  const healthy = computeAccountRiskHeadroom({
    initialBalance: 100000,
    dailyLossLimitPct: 5,
    maxDrawdownPct: 10,
    profitTargetPct: 8,
    dailyDrawdownAmount: 1000,
    globalDrawdownAmount: 2000,
    effectivePnl: 3000,
  });
  assert.equal(healthy.dailyLimitUsd, 5000);
  assert.equal(healthy.dailyRemainingUsd, 4000);
  assert.equal(healthy.maxRemainingUsd, 8000);
  assert.equal(healthy.profitRemainingUsd, 5000);
  assert.equal(healthy.healthGrade, "healthy");

  const caution = computeAccountRiskHeadroom({
    initialBalance: 100000,
    dailyLossLimitPct: 5,
    maxDrawdownPct: 10,
    profitTargetPct: 8,
    dailyDrawdownAmount: 3000,
    globalDrawdownAmount: 4000,
    effectivePnl: 0,
  });
  assert.equal(caution.healthGrade, "caution");

  const critical = computeAccountRiskHeadroom({
    initialBalance: 100000,
    dailyLossLimitPct: 5,
    maxDrawdownPct: 10,
    profitTargetPct: 8,
    dailyDrawdownAmount: 4200,
    globalDrawdownAmount: 6000,
    effectivePnl: -4200,
  });
  assert.equal(critical.healthGrade, "critical");
});

test("computeConfigFieldDiffs and validateAccountConfigurationDraft enforce rules and sensitive audit reason", () => {
  const snapshot = buildAccountConfigurationSnapshot({
    account: SAMPLE_ACCOUNT,
    trader: SAMPLE_TRADER,
    bridgeServers: SAMPLE_SERVERS,
    manualRecord: undefined,
    interventionOverride: { balanceDeltaUsd: 0, extendedDays: 0 },
    persistedConfig: undefined,
    positions: [],
    nowIso: NOW_ISO,
  });

  // Non-sensitive visibility change does NOT require audit reason
  const visDraft = {
    ...snapshot.config,
    hideAccount: !snapshot.config.hideAccount,
  };
  const visDiffs = computeConfigFieldDiffs(snapshot.config, visDraft);
  assert.equal(visDiffs.length, 1);
  assert.equal(visDiffs[0]?.sensitive, false);
  assert.equal(validateAccountConfigurationDraft(visDraft, snapshot.config, "").valid, true);

  // Sensitive risk/commercial change requires audit reason >= 5 chars
  const riskDraft = {
    ...snapshot.config,
    profitSplit: 90,
  };
  const missingReason = validateAccountConfigurationDraft(riskDraft, snapshot.config, "ok");
  assert.equal(missingReason.valid, false);
  assert.equal(missingReason.requiresReason, true);
  assert.equal(
    validateAccountConfigurationDraft(riskDraft, snapshot.config, "VIP retention approval #99").valid,
    true,
  );

  // Cross-field validation: dailyLossLimitPct >= maxDrawdownPct, endDate <= startDate, profitSplit > 100
  const invalidDraft = {
    ...snapshot.config,
    profitSplit: 120,
    dailyLossLimitPct: 10,
    maxDrawdownPct: 10,
    endDate: snapshot.config.startDate,
  };
  const invalidRes = validateAccountConfigurationDraft(
    invalidDraft,
    snapshot.config,
    "Testing invalid rules",
  );
  assert.equal(invalidRes.valid, false);
  assert.ok(invalidRes.errors.some((e) => e.includes("Profit split")));
  assert.ok(invalidRes.errors.some((e) => e.includes("strictly less than")));
  assert.ok(invalidRes.errors.some((e) => e.includes("End date")));
});

test("validateInterventionPayload validates all intervention-specific arguments", () => {
  assert.equal(validateInterventionPayload("manual_pass", { reason: "no" }).valid, false);
  assert.equal(
    validateInterventionPayload("balance_adjust", { reason: "Fee rebate", deltaUsd: 0 }).valid,
    false,
  );
  assert.equal(
    validateInterventionPayload("balance_adjust", { reason: "Fee rebate", deltaUsd: 250 }).valid,
    true,
  );
  assert.equal(
    validateInterventionPayload("extend_days", { reason: "Medical", extendDays: 0 }).valid,
    false,
  );
  assert.equal(
    validateInterventionPayload("group_swap", { reason: "Move to STP", serverGroup: "" }).valid,
    false,
  );
  assert.equal(
    validateInterventionPayload("leverage_swap", { reason: "ESMA cap", leverage: 999 }).valid,
    false,
  );
  assert.equal(
    validateInterventionPayload("reset", { reason: "Paid reset", resetBalanceToUsd: -100 }).valid,
    false,
  );
  assert.equal(
    validateInterventionPayload("reset", { reason: "Paid reset", resetBalanceToUsd: 100000 }).valid,
    true,
  );
});
