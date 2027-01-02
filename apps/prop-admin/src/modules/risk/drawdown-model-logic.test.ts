import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DrawdownConfig } from "@/lib/drawdown-model-store";
import type { TradingAccount } from "@/lib/platform/mock-data";
import {
  DEFAULT_DRAWDOWN_EXTENSION,
  buildDrawdownConfigsCsvRows,
  buildDrawdownModelReport,
  computeNextResetCountdown,
  detectDrawdownConflicts,
  filterDrawdownConfigs,
  validateDrawdownConfigInput,
} from "./drawdown-model-logic";

const CONFIGS: DrawdownConfig[] = [
  {
    id: "dd-static",
    name: "Static 10/5",
    description: "Static balance floor",
    drawdownType: "static",
    maxDrawdownPct: 10,
    dailyDrawdownPct: 5,
    resetTime: "00:00",
    resetTimezone: "UTC",
    resetMethod: "utc",
    watermarkSource: "balance",
    enabled: true,
    appliesToPrograms: ["2-Step Standard"],
  },
  {
    id: "dd-trailing",
    name: "Trailing 10/5 Locked",
    description: "Trailing floor locks at start balance",
    drawdownType: "trailing",
    maxDrawdownPct: 10,
    dailyDrawdownPct: 5,
    resetTime: "22:00",
    resetTimezone: "UTC",
    resetMethod: "broker",
    watermarkSource: "equity",
    recalculationIntervalHours: 4,
    enabled: true,
    appliesToPrograms: ["Instant Funded"],
  },
];

const ACCOUNTS: TradingAccount[] = [
  {
    id: "acc-1",
    tenantId: "t1",
    traderId: "tr-1",
    traderName: "Elena Vance",
    login: "MT5-1001",
    platform: "MT5",
    type: "challenge",
    phase: "phase-1",
    balance: 100_000,
    equity: 92_000, // 80% of $10k static budget used -> critical!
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
    login: "MT5-1002",
    platform: "MT5",
    type: "funded",
    phase: "funded",
    balance: 115_000, // +15% profit -> trailing floor would be 103.5k, capped at 100k start!
    equity: 112_000,
    leverage: "1:100",
    currency: "USD",
    status: "active",
    createdAt: "2026-01-05T00:00:00.000Z",
  },
];

describe("drawdown-model-logic", () => {
  it("validates drawdown inputs strictly (daily < max, HH:MM, recalc, flatten buffer)", () => {
    assert.ok(
      validateDrawdownConfigInput({
        name: "Bad Limits",
        maxDrawdownPct: 5,
        dailyDrawdownPct: 5,
        resetTime: "00:00",
        drawdownType: "static",
        recalculationIntervalHours: 4,
        autoFlattenBufferPct: 90,
      }) !== null,
    );
    assert.ok(
      validateDrawdownConfigInput({
        name: "Bad Time",
        maxDrawdownPct: 10,
        dailyDrawdownPct: 5,
        resetTime: "25:00",
        drawdownType: "static",
        recalculationIntervalHours: 4,
        autoFlattenBufferPct: 90,
      }) !== null,
    );
    assert.ok(
      validateDrawdownConfigInput({
        name: "Bad Buffer",
        maxDrawdownPct: 10,
        dailyDrawdownPct: 5,
        resetTime: "00:00",
        drawdownType: "trailing",
        recalculationIntervalHours: 4,
        autoFlattenBufferPct: 20,
      }) !== null,
    );
    assert.equal(
      validateDrawdownConfigInput({
        name: "Valid Trailing",
        maxDrawdownPct: 10,
        dailyDrawdownPct: 5,
        resetTime: "22:00",
        drawdownType: "trailing",
        recalculationIntervalHours: 4,
        autoFlattenBufferPct: 90,
      }),
      null,
    );
  });

  it("detects missing active, multiple global defaults, program overlap, and invalid limits", () => {
    assert.equal(detectDrawdownConflicts(CONFIGS).length, 0);

    const noActive = detectDrawdownConflicts(
      CONFIGS.map((c) => ({ ...c, enabled: false })),
    );
    assert.equal(noActive[0]?.kind, "no_active_config");

    const overlapping = detectDrawdownConflicts([
      ...CONFIGS,
      {
        ...CONFIGS[0],
        id: "dd-dup",
        name: "Overlap Static",
        appliesToPrograms: ["2-Step Standard"],
      },
    ]);
    assert.ok(overlapping.some((i) => i.kind === "program_overlap"));

    const multiGlobal = detectDrawdownConflicts([
      { ...CONFIGS[0], appliesToPrograms: [] },
      { ...CONFIGS[1], appliesToPrograms: [] },
    ]);
    assert.ok(multiGlobal.some((i) => i.kind === "multiple_global_defaults"));

    const invalid = detectDrawdownConflicts([
      { ...CONFIGS[0], dailyDrawdownPct: 10, maxDrawdownPct: 8 },
    ]);
    assert.ok(invalid.some((i) => i.kind === "invalid_limits"));
  });

  it("models static floors, trailing lock-at-breakeven, and risk bands accurately", () => {
    const report = buildDrawdownModelReport({
      configs: CONFIGS,
      extensionsById: {
        "dd-trailing": {
          ...DEFAULT_DRAWDOWN_EXTENSION,
          lockAtStartingBalance: true,
        },
      },
      accounts: ACCOUNTS,
    });

    const p1 = report.watermarkRows.find((r) => r.accountId === "acc-1");
    const funded = report.watermarkRows.find((r) => r.accountId === "acc-2");
    assert.ok(p1 && funded);

    assert.equal(p1.floorUsd, 90_000);
    assert.equal(p1.headroomUsd, 2_000);
    assert.equal(p1.drawdownUsedPct, 80);
    assert.equal(p1.riskBand, "critical");

    assert.equal(funded.floorLockedAtBreakeven, true);
    assert.equal(funded.floorUsd, 100_000);
    assert.equal(funded.headroomUsd, 12_000);
    assert.equal(report.lockedBreakevenCount, 1);
    assert.equal(report.accountsCriticalCount, 1);
  });

  it("computes reset countdown, filters configs, and builds CSV rows", () => {
    const nowUtc = Date.UTC(2026, 4, 20, 18, 30, 0);
    assert.equal(computeNextResetCountdown("00:00", "UTC", nowUtc), "in 5h 30m");
    assert.equal(computeNextResetCountdown("22:00", "UTC", nowUtc), "in 3h 30m");

    assert.equal(
      filterDrawdownConfigs(CONFIGS, {
        search: "locked",
        type: "trailing",
        status: "enabled",
      }).length,
      1,
    );

    const csv = buildDrawdownConfigsCsvRows(CONFIGS, {});
    assert.equal(csv.length, 2);
    assert.equal(csv[1].LockAtBreakeven, "YES");
    assert.equal(csv[0].Programs, "2-Step Standard");
  });
});
