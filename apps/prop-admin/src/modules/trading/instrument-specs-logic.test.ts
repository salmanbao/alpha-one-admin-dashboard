import test from "node:test";
import assert from "node:assert/strict";
import {
  applyHighImpactNewsPreset,
  applyWeekendFlatPreset,
  auditInstrumentSpecs,
  buildInstrumentSpecsAuditCsvRows,
  computeAllInCostPerLot,
  computeSpecDiffs,
  DEFAULT_DEEP_META_BY_ASSET,
  parseLeverageRatio,
  restoreAllActivePreset,
  simulateExecutionImpact,
  validateBridgePushInput,
  validateDeepMeta,
  type InstrumentSpecRow,
} from "./instrument-specs-logic";

function makeRow(overrides: Partial<InstrumentSpecRow>): InstrumentSpecRow {
  return {
    id: "fx-majors",
    group: "FX Majors",
    instruments: "EURUSD, GBPUSD",
    assetClass: "FX",
    spreadMarkupPips: 0.2,
    commissionPerLotUsd: 3.5,
    leverageEval: "1:100",
    leverageFunded: "1:50",
    maxLotCap: 50,
    swapFreeEligible: true,
    swapFreeAdminFeeUsd: 5,
    weekendHolding: true,
    newsEmbargoMins: 2,
    tradingStatus: "active",
    bridgeStatus: "synced",
    ...overrides,
  };
}

test("parses leverage ratios and computes all-in cost and margin impact", () => {
  assert.equal(parseLeverageRatio("1:100"), 100);
  assert.equal(parseLeverageRatio("1:20"), 20);
  assert.equal(parseLeverageRatio("invalid"), 1);

  const row = makeRow({ spreadMarkupPips: 0.5, commissionPerLotUsd: 3.5, maxLotCap: 10 });
  const meta = { ...DEFAULT_DEEP_META_BY_ASSET.FX, maxTotalOpenLots: 20 };
  const cost = computeAllInCostPerLot(row, meta);
  assert.equal(cost.spreadCostUsd, 5);
  assert.equal(cost.commissionUsd, 3.5);
  assert.equal(cost.totalCostUsd, 8.5);
  assert.equal(cost.effectivePips, 0.85);

  const sim = simulateExecutionImpact({
    row,
    meta,
    accountSizeUsd: 100_000,
    lots: 12,
    monthlyLotVolume: 1000,
  });
  assert.equal(sim.exceedsTicketCap, true);
  assert.equal(sim.exceedsOpenCap, false);
  assert.equal(sim.roundTurnCostUsd, 102);
  assert.equal(sim.estMonthlyMarkupRevenueUsd, 8500);
});

test("audits misconfigurations and degraded bridge targets", () => {
  const rows = [
    makeRow({
      id: "bad-fx",
      leverageEval: "1:30",
      leverageFunded: "1:50",
      maxLotCap: 200,
      tradingStatus: "close_only",
    }),
    makeRow({
      id: "bad-crypto",
      group: "Crypto",
      assetClass: "Crypto",
      leverageEval: "1:20",
      leverageFunded: "1:5",
    }),
    makeRow({
      id: "bad-metals",
      group: "Metals",
      assetClass: "Metals",
      newsEmbargoMins: 0,
    }),
  ];

  const flags = auditInstrumentSpecs(rows, {}, [
    { id: "b1", name: "Terra-LD4-01", platform: "MT5", region: "LD4", status: "online" },
    { id: "b2", name: "DX-Cloud-EU", platform: "DXTrade", region: "EU", status: "degraded" },
  ]);

  const codes = new Set(flags.map((f) => f.code));
  assert.equal(codes.has("funded_leverage_exceeds_eval"), true);
  assert.equal(codes.has("ticket_cap_exceeds_open_cap"), true);
  assert.equal(codes.has("group_halted_or_close_only"), true);
  assert.equal(codes.has("high_risk_asset_leverage"), true);
  assert.equal(codes.has("zero_news_embargo_volatile"), true);
  assert.equal(codes.has("degraded_bridge_target"), true);
});

test("computes diffs with critical severities and validates bridge push input", () => {
  const base = [makeRow({ id: "g1" }), makeRow({ id: "g2", group: "Old" })];
  const current = [
    makeRow({ id: "g1", tradingStatus: "halted", spreadMarkupPips: 0.9 }),
    makeRow({ id: "g3", group: "FX Exotics" }),
  ];

  const diffs = computeSpecDiffs(base, current);
  assert.equal(diffs.some((d) => d.groupId === "g1" && d.severity === "critical"), true);
  assert.equal(diffs.some((d) => d.groupId === "g2" && d.field === "Group Removed"), true);
  assert.equal(diffs.some((d) => d.groupId === "g3" && d.field === "Group Added"), true);

  assert.notEqual(
    validateBridgePushInput({
      releaseNote: "short",
      hasCriticalDiff: false,
      typedConfirm: "",
      nextVersion: "v4.12.4",
    }),
    null,
  );
  assert.notEqual(
    validateBridgePushInput({
      releaseNote: "CHG-101 pre-FOMC halt",
      hasCriticalDiff: true,
      typedConfirm: "wrong",
      nextVersion: "v4.12.4",
    }),
    null,
  );
  assert.equal(
    validateBridgePushInput({
      releaseNote: "CHG-101 pre-FOMC halt",
      hasCriticalDiff: true,
      typedConfirm: "push v4.12.4",
      nextVersion: "v4.12.4",
    }),
    null,
  );
});

test("validates deep meta, applies risk presets, and builds CSV rows", () => {
  const validMeta = DEFAULT_DEEP_META_BY_ASSET.FX;
  assert.equal(validateDeepMeta(validMeta), null);
  assert.notEqual(validateDeepMeta({ ...validMeta, minLot: 0 }), null);

  const rows = [
    makeRow({ id: "fx", assetClass: "FX", newsEmbargoMins: 2, weekendHolding: true }),
    makeRow({ id: "met", assetClass: "Metals", newsEmbargoMins: 0, weekendHolding: false }),
    makeRow({ id: "cry", assetClass: "Crypto", newsEmbargoMins: 0, weekendHolding: true }),
  ];

  const afterNews = applyHighImpactNewsPreset(rows);
  assert.equal(afterNews[0].newsEmbargoMins, 5);
  assert.equal(afterNews[1].newsEmbargoMins, 5);
  assert.equal(afterNews[2].newsEmbargoMins, 0);

  const afterWeekend = applyWeekendFlatPreset(afterNews);
  assert.equal(afterWeekend[1].tradingStatus, "close_only");
  assert.equal(afterWeekend[0].tradingStatus, "active");

  const restored = restoreAllActivePreset(afterWeekend);
  assert.equal(restored[1].tradingStatus, "active");

  const csvRows = buildInstrumentSpecsAuditCsvRows(restored, {});
  assert.equal(csvRows.length, 3);
  assert.equal(csvRows[0].mt5_suffix, ".pro");
});
