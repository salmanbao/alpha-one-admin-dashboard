import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type {
  BlockedTrade,
  HolidayCalendar,
  LeverageTier,
  NewsWindow,
  SymbolRestriction,
  TradingHours,
} from "@/lib/pre-trade-restriction-store";
import {
  DEFAULT_PRE_TRADE_ORDER_GUARD_POLICY,
  buildBlockedTradesCsvRows,
  classifyOrderAssetBucket,
  detectPreTradeConflicts,
  evaluateAllPreTradeGates,
  filterBlockedTrades,
  validateOrderGuardPolicy,
  validateTradingHoursInput,
} from "./pre-trade-restrictions-logic";

const NOW = Date.UTC(2026, 4, 20, 14, 0, 0); // Wednesday May 20 2026 14:00 UTC
const SATURDAY = new Date(Date.UTC(2026, 4, 23, 14, 0, 0));

const NEWS: NewsWindow[] = [
  {
    id: "nw-live",
    name: "US FOMC",
    symbol: "XAUUSD",
    startTime: new Date(NOW - 10 * 60_000).toISOString(),
    endTime: new Date(NOW + 20 * 60_000).toISOString(),
    severity: "high",
    description: "FOMC rate decision",
    enabled: true,
  },
  {
    id: "nw-expired",
    name: "Old NFP",
    symbol: "EURUSD",
    startTime: new Date(NOW - 48 * 3600_000).toISOString(),
    endTime: new Date(NOW - 47 * 3600_000).toISOString(),
    severity: "high",
    description: "Expired window",
    enabled: true,
  },
];

const SYMBOLS: SymbolRestriction[] = [
  {
    id: "sr-deny",
    name: "Deny Exotics",
    symbols: "USDMXN, EXOTICUSD",
    action: "deny",
    appliesToPrograms: [],
    reason: "Wide spreads",
    enabled: true,
  },
  {
    id: "sr-allow",
    name: "Allow List",
    symbols: "EURUSD, XAUUSD, USDMXN",
    action: "allow",
    appliesToPrograms: ["2-Step Standard"],
    reason: "Approved pairs",
    enabled: true,
  },
];

const LEVERAGE: LeverageTier[] = [
  {
    id: "lev-1",
    name: "Standard Eval",
    maxLeverage: 100,
    appliesToPhases: ["phase-1"],
    appliesToPrograms: [],
    enabled: true,
  },
  {
    id: "lev-2",
    name: "Funded Cap",
    maxLeverage: 50,
    appliesToPhases: ["phase-1", "funded"],
    appliesToPrograms: ["2-Step Standard"],
    enabled: true,
  },
];

const HOURS: TradingHours[] = [
  {
    id: "hours-forex",
    name: "FX Session",
    days: [1, 2, 3, 4, 5],
    startTime: "00:00",
    endTime: "23:59",
    timezone: "UTC",
    enabled: true,
  },
  {
    id: "hours-bad",
    name: "Broken Session",
    days: [],
    startTime: "18:00",
    endTime: "12:00",
    timezone: "UTC",
    enabled: true,
  },
];

const HOLIDAYS: HolidayCalendar[] = [
  {
    id: "hol-1",
    name: "Christmas",
    date: "2026-12-25",
    description: "Global market halt",
    region: "Global",
    enabled: true,
  },
];

describe("pre-trade-restrictions-logic", () => {
  it("classifies asset buckets and detects all 4 conflict types", () => {
    assert.equal(classifyOrderAssetBucket("BTCUSD"), "crypto");
    assert.equal(classifyOrderAssetBucket("XAUUSD"), "metals_indices");
    assert.equal(classifyOrderAssetBucket("NAS100"), "metals_indices");
    assert.equal(classifyOrderAssetBucket("EURUSD"), "fx");

    const conflicts = detectPreTradeConflicts({
      newsWindows: NEWS,
      symbolRestrictions: SYMBOLS,
      leverageTiers: LEVERAGE,
      tradingHours: HOURS,
      referenceNowMs: NOW,
    });
    assert.ok(conflicts.some((c) => c.kind === "expired_news_window"));
    assert.ok(conflicts.some((c) => c.kind === "symbol_allow_deny_overlap"));
    assert.ok(conflicts.some((c) => c.kind === "leverage_tier_overlap"));
    assert.ok(conflicts.some((c) => c.kind === "invalid_hours_window"));
  });

  it("evaluates all 8 gates including kill-switch, Weekend Pass exemption, news, sizing, and SL", () => {
    // 1. Clean EURUSD order passes all 8 gates
    const clean = evaluateAllPreTradeGates({
      request: {
        accountId: "a1",
        symbol: "EURUSD",
        side: "buy",
        volume: 2,
        leverage: 50,
        phase: "phase-1",
        programId: "2-Step Standard",
        at: new Date(NOW),
        hasStopLoss: true,
        openPositionsCount: 1,
        hasWeekendPass: false,
      },
      newsWindows: NEWS,
      symbolRestrictions: SYMBOLS,
      leverageTiers: LEVERAGE,
      tradingHours: HOURS.slice(0, 1),
      holidays: HOLIDAYS,
      orderGuard: DEFAULT_PRE_TRADE_ORDER_GUARD_POLICY,
    });
    assert.equal(clean.allowed, true);
    assert.equal(clean.gates.length, 8);

    // 2. Kill-switch halts everything
    const halted = evaluateAllPreTradeGates({
      request: {
        accountId: "a1",
        symbol: "EURUSD",
        side: "buy",
        volume: 1,
        leverage: 30,
        phase: "phase-1",
        at: new Date(NOW),
        hasStopLoss: true,
        openPositionsCount: 0,
        hasWeekendPass: false,
      },
      newsWindows: NEWS,
      symbolRestrictions: SYMBOLS,
      leverageTiers: LEVERAGE,
      tradingHours: HOURS.slice(0, 1),
      holidays: HOLIDAYS,
      orderGuard: {
        ...DEFAULT_PRE_TRADE_ORDER_GUARD_POLICY,
        killSwitchActive: true,
        killSwitchReason: "LP bridge outage detected",
      },
    });
    assert.equal(halted.allowed, false);
    assert.equal(halted.primaryBlockGate, "kill_switch");

    // 3. Weekend FX blocked without pass, weekend gate passes WITH pass
    const noPass = evaluateAllPreTradeGates({
      request: {
        accountId: "a1",
        symbol: "EURUSD",
        side: "buy",
        volume: 1,
        leverage: 50,
        phase: "phase-1",
        at: SATURDAY,
        hasStopLoss: true,
        openPositionsCount: 0,
        hasWeekendPass: false,
      },
      newsWindows: [],
      symbolRestrictions: [],
      leverageTiers: LEVERAGE,
      tradingHours: [],
      holidays: HOLIDAYS,
      orderGuard: DEFAULT_PRE_TRADE_ORDER_GUARD_POLICY,
    });
    assert.equal(noPass.gates.find((g) => g.gate === "weekend")?.passed, false);

    const withPass = evaluateAllPreTradeGates({
      request: {
        accountId: "a1",
        symbol: "EURUSD",
        side: "buy",
        volume: 1,
        leverage: 50,
        phase: "phase-1",
        at: SATURDAY,
        hasStopLoss: true,
        openPositionsCount: 0,
        hasWeekendPass: true,
      },
      newsWindows: [],
      symbolRestrictions: [],
      leverageTiers: LEVERAGE,
      tradingHours: [],
      holidays: HOLIDAYS,
      orderGuard: DEFAULT_PRE_TRADE_ORDER_GUARD_POLICY,
    });
    assert.equal(withPass.allowed, true);
    assert.equal(
      withPass.gates.find((g) => g.gate === "weekend")?.exemptNote,
      "Weekend Trading Pass",
    );

    // 4. Mandatory SL & lot cap enforcement
    const slBlocked = evaluateAllPreTradeGates({
      request: {
        accountId: "a1",
        symbol: "EURUSD",
        side: "buy",
        volume: 2,
        leverage: 50,
        phase: "phase-1",
        at: new Date(NOW),
        hasStopLoss: false,
        openPositionsCount: 0,
        hasWeekendPass: false,
      },
      newsWindows: [],
      symbolRestrictions: [],
      leverageTiers: LEVERAGE,
      tradingHours: [],
      holidays: HOLIDAYS,
      orderGuard: {
        ...DEFAULT_PRE_TRADE_ORDER_GUARD_POLICY,
        requireStopLossOnEntry: true,
      },
    });
    assert.equal(slBlocked.allowed, false);
    assert.equal(slBlocked.primaryBlockGate, "order_sizing");
  });

  it("validates order guards, session hours, and filters/exports blocked trades", () => {
    assert.ok(
      validateOrderGuardPolicy({
        ...DEFAULT_PRE_TRADE_ORDER_GUARD_POLICY,
        killSwitchActive: true,
        killSwitchReason: "short",
      }) !== null,
    );
    assert.equal(validateOrderGuardPolicy(DEFAULT_PRE_TRADE_ORDER_GUARD_POLICY), null);
    assert.ok(
      validateTradingHoursInput({
        startTime: "18:00",
        endTime: "10:00",
        days: [1, 2],
        timezone: "UTC",
      }) !== null,
    );
    assert.equal(
      validateTradingHoursInput({
        startTime: "00:00",
        endTime: "23:59",
        days: [1, 2, 3, 4, 5],
        timezone: "UTC",
      }),
      null,
    );

    const sampleBlocked: BlockedTrade[] = [
      {
        id: "b1",
        timestamp: new Date(NOW).toISOString(),
        accountId: "acc-1",
        accountLogin: "MT5-1001",
        symbol: "XAUUSD",
        side: "buy",
        volume: 3,
        reason: "FOMC blackout",
        restrictionType: "news",
        restrictionId: "nw-live",
      },
    ];
    assert.equal(
      filterBlockedTrades(sampleBlocked, { search: "xau", gate: "news" }).length,
      1,
    );
    assert.equal(
      filterBlockedTrades(sampleBlocked, { search: "eur", gate: "all" }).length,
      0,
    );
    const csv = buildBlockedTradesCsvRows(sampleBlocked);
    assert.equal(csv.length, 1);
    assert.equal(csv[0].RestrictionGate, "news");
  });
});
