import test from "node:test";
import assert from "node:assert/strict";
import type {
  EffectiveTerminalPolicy,
  TenantTerminalGovernanceConfig,
} from "@pfaas/platform-core";
import type { BridgeServer } from "@/modules/trading/pages/bridge-infrastructure-pages";
import {
  buildTerminalPolicyExportRows,
  computeTerminalControlMetrics,
  createDefaultFirmTerminalOpsConfig,
  evaluateTerminalOrderPreflight,
  resolvePlaybookPreset,
  validateCriticalToggleReason,
  validateGuardrailsInput,
} from "@/modules/trading/trading-terminal-control-logic";

const BASE_POLICY: EffectiveTerminalPolicy = {
  tenantId: "tenant-alpha",
  terminalEnabled: true,
  disabledReason: null,
  closeOnlyMode: false,
  closeOnlySource: null,
  requireStopLoss: false,
  maxOrderLots: 20,
  maxOpenPositions: 15,
  defaultTimeframe: "15m",
  announcementBanner: null,
  platformTier: "institutional",
  features: {
    one_click_trading: true,
    pending_orders: true,
    dom_ladder: true,
    partial_close_and_reverse: true,
    bulk_flatten: true,
    chart_trading: true,
    technical_indicators: true,
    drawing_tools: true,
    risk_sizing_calculator: true,
    trailing_stops: true,
    own_account_copier: true,
    price_alerts: true,
    execution_journal_export: true,
    keyboard_hotkeys: true,
  },
  provisionedCount: 14,
  firmEnabledCount: 14,
  effectiveEnabledCount: 14,
  lockedCount: 0,
};

const SAMPLE_SERVERS: BridgeServer[] = [
  {
    id: "s1",
    name: "Terra-LD4-01",
    platform: "MT5",
    region: "LD4",
    endpoint: "ld4.example.com:443",
    status: "online",
    latencyMs: 12,
    accounts: 80,
    maxAccounts: 300,
    routingMode: "A-Book (STP)",
    spreadMarkupPips: 0.2,
    lpProvider: "LMAX",
  },
  {
    id: "s2",
    name: "DX-NY4-02",
    platform: "DXTrade",
    region: "NY4",
    endpoint: "ny4.example.com:443",
    status: "degraded",
    latencyMs: 42,
    accounts: 40,
    maxAccounts: 200,
    routingMode: "Hybrid Threshold",
    spreadMarkupPips: 0.3,
    lpProvider: "CFH",
  },
];

test("default ops config respects platform ceilings and playbook presets apply cleanly", () => {
  const ops = createDefaultFirmTerminalOpsConfig(20, 10);
  assert.equal(ops.phasePolicies["phase-1"].maxOrderLots, 20);
  assert.equal(ops.phasePolicies.funded.requireStopLoss, true);
  assert.equal(ops.assetClassPolicies.length, 6);

  const news = resolvePlaybookPreset("news-lockdown", 20, 10);
  assert.equal(news.firmSettings.firmRequireStopLoss, true);
  assert.equal(news.firmSettings.firmMaxOrderLots, 10);
  assert.equal(news.assetClassStatuses.metals, "close_only");
  assert.equal(news.assetClassStatuses.indices, "close_only");

  const lp = resolvePlaybookPreset("lp-degraded", 20, 10);
  assert.equal(lp.firmSettings.firmCloseOnlyMode, true);
  assert.equal(lp.guardrailsPatch.maxOrdersPerMinute, 4);
  assert.equal(lp.assetClassStatuses.crypto, "halted");
});

test("validators catch short reasons, lot bounds, and inverted maintenance windows", () => {
  assert.equal(validateCriticalToggleReason("no").valid, false);
  assert.equal(validateCriticalToggleReason("NFP release protection").valid, true);

  const ops = createDefaultFirmTerminalOpsConfig(20, 10);
  assert.equal(
    validateGuardrailsInput({
      firmMaxLots: 15,
      platformMaxLots: 20,
      guardrails: ops.guardrails,
    }).valid,
    true,
  );

  const bad = validateGuardrailsInput({
    firmMaxLots: 50,
    platformMaxLots: 20,
    guardrails: {
      ...ops.guardrails,
      maxOrdersPerMinute: 0,
      maintenanceWindow: {
        enabled: true,
        startUtc: "2026-12-31T10:00:00.000Z",
        endUtc: "2026-12-31T09:00:00.000Z",
        closeOnlyLeadMinutes: 15,
        reason: "Upgrade",
      },
    },
  });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.some((e) => e.includes("Firm max order size")));
  assert.ok(bad.errors.some((e) => e.includes("Order-rate throttle")));
  assert.ok(bad.errors.some((e) => e.includes("end time must be after")));
});

test("evaluateTerminalOrderPreflight accurately gates orders across all rules", () => {
  const ops = createDefaultFirmTerminalOpsConfig(20, 10);

  // Clean allowed order
  const okRes = evaluateTerminalOrderPreflight({
    policy: BASE_POLICY,
    opsConfig: ops,
    order: {
      phase: "funded",
      assetClassId: "fx-majors",
      symbol: "EURUSD",
      side: "buy",
      lots: 2,
      orderMode: "market",
      hasStopLoss: true,
      slDistancePips: 10,
      ordersLastMinute: 1,
      requestedSlippagePips: 1,
      isClosingPosition: false,
      newsWindowActive: false,
    },
  });
  assert.equal(okRes.outcome, "ALLOWED");

  // Fat-finger confirmation required
  const warnRes = evaluateTerminalOrderPreflight({
    policy: BASE_POLICY,
    opsConfig: ops,
    order: {
      phase: "phase-1",
      assetClassId: "fx-majors",
      symbol: "EURUSD",
      side: "buy",
      lots: 8,
      orderMode: "market",
      hasStopLoss: true,
      slDistancePips: 10,
      ordersLastMinute: 1,
      requestedSlippagePips: 1,
      isClosingPosition: false,
      newsWindowActive: false,
    },
  });
  assert.equal(warnRes.outcome, "CONFIRM_REQUIRED");

  // Halted asset class + missing SL on funded + rate throttle -> REJECTED
  const haltedOps = {
    ...ops,
    assetClassPolicies: ops.assetClassPolicies.map((a) =>
      a.id === "metals" ? { ...a, status: "halted" as const } : a,
    ),
  };
  const rejRes = evaluateTerminalOrderPreflight({
    policy: BASE_POLICY,
    opsConfig: haltedOps,
    order: {
      phase: "funded",
      assetClassId: "metals",
      symbol: "XAUUSD",
      side: "buy",
      lots: 2,
      orderMode: "one_click",
      hasStopLoss: false,
      slDistancePips: 0,
      ordersLastMinute: 20,
      requestedSlippagePips: 1,
      isClosingPosition: false,
      newsWindowActive: true,
      newsWindowName: "CPI",
    },
  });
  assert.equal(rejRes.outcome, "REJECTED");
  assert.ok(rejRes.checks.some((c) => c.rule === "Asset-Class Gate" && c.status === "fail"));
  assert.ok(rejRes.checks.some((c) => c.rule === "Mandatory Stop-Loss" && c.status === "fail"));
  assert.ok(rejRes.checks.some((c) => c.rule === "Order-Rate Throttle" && c.status === "fail"));

  // Close-Only permits closing an existing position
  const exitRes = evaluateTerminalOrderPreflight({
    policy: { ...BASE_POLICY, closeOnlyMode: true, closeOnlySource: "firm" },
    opsConfig: ops,
    order: {
      phase: "funded",
      assetClassId: "fx-majors",
      symbol: "EURUSD",
      side: "sell",
      lots: 2,
      orderMode: "market",
      hasStopLoss: false,
      slDistancePips: 0,
      ordersLastMinute: 0,
      requestedSlippagePips: 1,
      isClosingPosition: true,
      newsWindowActive: false,
    },
  });
  assert.equal(exitRes.outcome, "ALLOWED");
});

test("computeTerminalControlMetrics and buildTerminalPolicyExportRows return accurate rollups", () => {
  const ops = createDefaultFirmTerminalOpsConfig(20, 10);
  ops.assetClassPolicies[2] = {
    ...ops.assetClassPolicies[2]!,
    status: "close_only",
  };

  const metrics = computeTerminalControlMetrics({
    accountsCount: 12,
    openPositionsCount: 7,
    openLotsTotal: 14.556,
    bridgeServers: SAMPLE_SERVERS,
    opsConfig: ops,
    highRiskEnabledCount: 3,
    activeNewsWindowsCount: 2,
    blockedTradesCount: 5,
  });
  assert.equal(metrics.openLotsTotal, 14.56);
  assert.equal(metrics.onlineServersCount, 1);
  assert.equal(metrics.restrictedAssetClassesCount, 1);

  const mockTenantCfg: TenantTerminalGovernanceConfig = {
    tenantId: "tenant-alpha",
    platformTerminalEnabled: true,
    platformTier: "institutional",
    platformCloseOnlyLock: false,
    platformMaxOrderLots: 20,
    platformMaxOpenPositions: 15,
    features: {} as TenantTerminalGovernanceConfig["features"],
    firmTerminalEnabled: true,
    firmCloseOnlyMode: false,
    firmRequireStopLoss: false,
    firmMaxOrderLots: 20,
    firmDefaultTimeframe: "15m",
    updatedAt: "2026-12-30T12:00:00.000Z",
  };
  const rows = buildTerminalPolicyExportRows(mockTenantCfg, BASE_POLICY, ops);
  assert.ok(rows.length >= 13);
  assert.ok(rows.some((r) => r.scope === "PHASE" && r.item === "Funded Account"));
  assert.ok(rows.some((r) => r.scope === "ASSET_CLASS" && r.value === "CLOSE_ONLY"));
});
