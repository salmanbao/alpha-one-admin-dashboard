import test from "node:test";
import assert from "node:assert/strict";
import type { CopyMirrorTraderRule } from "@pfaas/platform-core";
import {
  buildCopyMirrorCsvRows,
  buildEnrichedMirrorRules,
  computeDeskSummaryMetrics,
  computeLpMarginHealth,
  computeSymbolNetExposure,
  createDefaultGlobalMirrorConfig,
  generateMirrorBlotterFills,
  validateEnrollTraderInput,
  validateKillSwitchReason,
  validateRuleUpdateInput,
} from "@/modules/trading/copy-mirroring-logic";

const SAMPLE_RULES: CopyMirrorTraderRule[] = [
  {
    id: "r-1",
    traderName: "Alex Rivera",
    accountId: "ACC-90210",
    tenantName: "Apex",
    primaryStyle: "London FX Breakout",
    accountSizeUsd: 200_000,
    sharpe: 2.6,
    winRatePct: 66,
    simulatedPnlUsd: 28_000,
    projectedDailyPnlUsd: 1_200,
    multiplier: 1.5,
    maxDailyRiskUsd: 6_000,
    slippageCapPips: 0.6,
    lpTarget: "PrimeXM-LD4",
    enabled: true,
  },
  {
    id: "r-2",
    traderName: "Marcus Vance",
    accountId: "ACC-66201",
    tenantName: "Apex",
    primaryStyle: "London FX Scalper",
    accountSizeUsd: 200_000,
    sharpe: 1.5,
    winRatePct: 51,
    simulatedPnlUsd: 4_000,
    projectedDailyPnlUsd: 800,
    multiplier: 1.0,
    maxDailyRiskUsd: 5_000,
    slippageCapPips: 0.8,
    lpTarget: "LMAX-NY4",
    enabled: true,
  },
];

test("buildEnrichedMirrorRules supports Follow/Reverse, alerts, and Master Kill Switch", () => {
  const globalCfg = createDefaultGlobalMirrorConfig();
  const rows = buildEnrichedMirrorRules({
    platformRules: SAMPLE_RULES,
    customRules: [],
    guardsById: {
      "r-1": { direction: "follow" },
      "r-2": { direction: "reverse" },
    },
    globalConfig: globalCfg,
  });

  const r1 = rows.find((r) => r.id === "r-1")!;
  const r2 = rows.find((r) => r.id === "r-2")!;
  assert.equal(r1.effectiveEnabled, true);
  assert.equal(r1.preview.mirroredExposureUsd, 300_000);
  assert.ok(r1.preview.projectedDailyPnlUsd > 0);
  assert.equal(r2.guard.direction, "reverse");
  assert.ok(r2.preview.projectedDailyPnlUsd < 0);
  assert.equal(r2.sharpeDecayAlert, true);

  // Master kill switch zeroes effective exposure without flipping individual flags
  const halted = buildEnrichedMirrorRules({
    platformRules: SAMPLE_RULES,
    customRules: [],
    guardsById: {},
    globalConfig: { ...globalCfg, masterKillSwitchActive: true, killSwitchReason: "Incident" },
  });
  assert.equal(halted[0]!.effectiveEnabled, false);
  assert.equal(halted[0]!.enabled, true);
  assert.equal(halted[0]!.preview.mirroredExposureUsd, 0);
});

test("computeDeskSummaryMetrics, LP margin health, and net symbol exposure compute accurately", () => {
  const globalCfg = createDefaultGlobalMirrorConfig();
  const rows = buildEnrichedMirrorRules({
    platformRules: SAMPLE_RULES,
    customRules: [],
    guardsById: {
      "r-1": { direction: "follow" },
      "r-2": { direction: "reverse" },
    },
    globalConfig: globalCfg,
  });

  const metrics = computeDeskSummaryMetrics(rows, globalCfg);
  assert.equal(metrics.activeCount, 2);
  assert.equal(metrics.followCount, 1);
  assert.equal(metrics.reverseCount, 1);
  assert.equal(metrics.totalMirroredNotionalUsd, 500_000);
  assert.equal(metrics.grossNotionalUtilPct, 20);
  assert.ok(metrics.totalTrackingErrorUsd <= 0);

  const lpHealth = computeLpMarginHealth(rows);
  assert.equal(lpHealth.length, 4);
  assert.equal(lpHealth.find((l) => l.lp === "PrimeXM-LD4")?.marginUsedUsd, 30_000);

  // Force opposing biases on the same symbol to confirm natural offset > 0
  const forcedOpposing = rows.map((r, i) => ({
    ...r,
    primarySymbol: "EURUSD",
    netDirectionBias: i === 0 ? ("long" as const) : ("short" as const),
  }));
  const netExp = computeSymbolNetExposure(forcedOpposing);
  assert.equal(netExp.length, 1);
  assert.equal(netExp[0]!.longNotionalUsd, 300_000);
  assert.equal(netExp[0]!.shortNotionalUsd, 200_000);
  assert.equal(netExp[0]!.netNotionalUsd, 100_000);
  assert.equal(netExp[0]!.naturalOffsetPct, 80);
});

test("blotter fills, validators, and CSV export rows work end-to-end", () => {
  const globalCfg = createDefaultGlobalMirrorConfig();
  const rows = buildEnrichedMirrorRules({
    platformRules: SAMPLE_RULES,
    customRules: [],
    guardsById: {},
    globalConfig: globalCfg,
  });

  const fills = generateMirrorBlotterFills(rows);
  assert.equal(fills.length, 4);
  assert.ok(fills.every((f) => f.simPrice > 0 && f.lpPrice > 0));

  assert.equal(validateKillSwitchReason("ok").valid, false);
  assert.equal(validateKillSwitchReason("Bridge outage detected").valid, true);

  assert.equal(
    validateRuleUpdateInput({
      multiplier: 0,
      maxDailyRiskUsd: 50,
      slippageCapPips: 30,
      maxLotPerTrade: 0,
      autoPauseOnDrawdownPct: 40,
    }).valid,
    false,
  );
  assert.equal(
    validateRuleUpdateInput({
      multiplier: 1.25,
      maxDailyRiskUsd: 5000,
      slippageCapPips: 0.7,
      maxLotPerTrade: 5,
      autoPauseOnDrawdownPct: 4.5,
    }).valid,
    true,
  );

  assert.equal(
    validateEnrollTraderInput({
      accountId: "",
      traderName: "A",
      primaryStyle: "FX",
      accountSizeUsd: 100,
      multiplier: 1,
      maxDailyRiskUsd: 1000,
      slippageCapPips: 0.5,
      reason: "no",
    }).valid,
    false,
  );

  const csvRows = buildCopyMirrorCsvRows(rows);
  assert.equal(csvRows.length, 2);
  assert.equal(csvRows[0]!.status, "Active");
  assert.equal(csvRows[0]!.multiplier, "1.5x");
});
