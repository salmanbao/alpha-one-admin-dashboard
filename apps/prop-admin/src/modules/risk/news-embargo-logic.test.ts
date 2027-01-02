import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_NEWS_DESK_POLICY,
  buildNewsEmbargoCsvRows,
  evaluateNewsEmbargoSchedule,
  getAffectedSymbolsForCurrency,
  simulateTradeAgainstEmbargoes,
  validateNewsEmbargoInput,
} from "./news-embargo-logic";
import type { FirmExposureStore } from "@/lib/exposure-store";
import type { NewsEmbargoEvent } from "@/lib/platform/trader-desk-store";

const SAMPLE_EXPOSURE: FirmExposureStore = {
  positions: [
    {
      accountId: "acc-1",
      accountLogin: "L-1",
      program: "Pro",
      symbol: "EURUSD",
      side: "long",
      size: 5,
      entryPrice: 1.08,
      currentPrice: 1.08,
      notional: 108_000,
      unrealizedPnL: 0,
      openedAt: "2026-12-18T10:00:00Z",
    },
    {
      accountId: "acc-2",
      accountLogin: "L-2",
      program: "Pro",
      symbol: "XAUUSD",
      side: "short",
      size: 2,
      entryPrice: 2650,
      currentPrice: 2650,
      notional: 53_000,
      unrealizedPnL: 0,
      openedAt: "2026-12-18T10:00:00Z",
    },
  ],
  symbolExposures: [],
  hedgedPairs: [],
  programLiabilities: [],
  totalGrossNotional: 161_000,
  totalNetNotional: 55_000,
  lastUpdated: 0,
  includesSimulatedAccounts: true,
};

const SAMPLE_EVENTS: NewsEmbargoEvent[] = [
  {
    id: "EV-CPI",
    title: "US Core CPI",
    currency: "USD",
    impact: "high",
    scheduledUtc: "2026-12-18T13:30:00Z",
    windowMinutes: 2,
    enforcement: "auto_deduct",
    affectedTiers: ["2-Step Funded", "Instant Funding"],
    preNewsLeverageDrop: true,
    reducedLeverage: "1:30",
    active: true,
  },
  {
    id: "EV-OVERLAP",
    title: "ECB Press Conference",
    currency: "EUR",
    impact: "high",
    scheduledUtc: "2026-12-18T13:40:00Z",
    windowMinutes: 5,
    enforcement: "hard_breach",
    affectedTiers: ["All Funded Tiers"],
    preNewsLeverageDrop: true,
    reducedLeverage: "1:20",
    active: true,
  },
  {
    id: "EV-PAST",
    title: "Past Release",
    currency: "GBP",
    impact: "medium",
    scheduledUtc: "2026-12-18T08:00:00Z",
    windowMinutes: 2,
    enforcement: "auto_deduct",
    affectedTiers: ["2-Step Funded"],
    preNewsLeverageDrop: false,
    reducedLeverage: "1:50",
    active: true,
  },
];

describe("news-embargo-logic", () => {
  it("expands currency baskets into affected prop-firm symbols", () => {
    assert.ok(getAffectedSymbolsForCurrency("USD").includes("XAUUSD"));
    assert.ok(getAffectedSymbolsForCurrency("USD").includes("EURUSD"));
    assert.ok(getAffectedSymbolsForCurrency("EUR").includes("GER40"));
    assert.ok(getAffectedSymbolsForCurrency("GBP").includes("UK100"));
    assert.ok(getAffectedSymbolsForCurrency("XAU").includes("XAGUSD"));
  });

  it("computes UTC blackout bounds, leverage windows, exposure, window states, and overlaps", () => {
    const enriched = evaluateNewsEmbargoSchedule(
      SAMPLE_EVENTS,
      DEFAULT_NEWS_DESK_POLICY,
      SAMPLE_EXPOSURE,
      Date.parse("2026-12-18T12:00:00Z"),
    );

    const past = enriched.find((e) => e.id === "EV-PAST")!;
    assert.equal(past.windowState, "elapsed");

    const cpi = enriched.find((e) => e.id === "EV-CPI")!;
    assert.equal(cpi.windowState, "imminent");
    assert.equal(cpi.windowStartUtc, "2026-12-18T13:28:00.000Z");
    assert.equal(cpi.windowEndUtc, "2026-12-18T13:32:00.000Z");
    assert.equal(cpi.leverageStartUtc, "2026-12-18T13:15:00.000Z");
    assert.equal(cpi.leverageEndUtc, "2026-12-18T13:35:00.000Z");
    assert.equal(cpi.exposedPositionCount, 2);
    assert.equal(cpi.exposedGrossNotionalUsd, 161_000);
    assert.ok(cpi.overlappingEventIds.includes("EV-OVERLAP"));
  });

  it("simulates compliant, auto_deduct, hard_breach, exempt, and global lock override verdicts", () => {
    // Compliant outside window
    assert.equal(
      simulateTradeAgainstEmbargoes(
        {
          symbol: "XAUUSD",
          fillUtc: "2026-12-18T15:00:00Z",
          tier: "2-Step Funded",
          hasNewsAddon: false,
          isEvaluationPhase: false,
          positionAgeMinutes: 0,
        },
        SAMPLE_EVENTS,
        DEFAULT_NEWS_DESK_POLICY,
        false,
      ).verdict,
      "compliant",
    );

    // Auto-deduct inside CPI window
    assert.equal(
      simulateTradeAgainstEmbargoes(
        {
          symbol: "XAUUSD",
          fillUtc: "2026-12-18T13:30:45Z",
          tier: "2-Step Funded",
          hasNewsAddon: false,
          isEvaluationPhase: false,
          positionAgeMinutes: 0,
        },
        SAMPLE_EVENTS,
        DEFAULT_NEWS_DESK_POLICY,
        false,
      ).verdict,
      "auto_deduct",
    );

    // Hard breach inside ECB window on EURUSD
    assert.equal(
      simulateTradeAgainstEmbargoes(
        {
          symbol: "EURUSD",
          fillUtc: "2026-12-18T13:41:00Z",
          tier: "2-Step Funded",
          hasNewsAddon: false,
          isEvaluationPhase: false,
          positionAgeMinutes: 0,
        },
        SAMPLE_EVENTS,
        DEFAULT_NEWS_DESK_POLICY,
        false,
      ).verdict,
      "hard_breach",
    );

    // Exempt with News Add-On
    assert.equal(
      simulateTradeAgainstEmbargoes(
        {
          symbol: "EURUSD",
          fillUtc: "2026-12-18T13:41:00Z",
          tier: "2-Step Funded",
          hasNewsAddon: true,
          isEvaluationPhase: false,
          positionAgeMinutes: 0,
        },
        SAMPLE_EVENTS,
        DEFAULT_NEWS_DESK_POLICY,
        false,
      ).verdict,
      "exempt",
    );

    // Global News Lock overrides exemptions
    assert.equal(
      simulateTradeAgainstEmbargoes(
        {
          symbol: "EURUSD",
          fillUtc: "2026-12-18T13:41:00Z",
          tier: "2-Step Funded",
          hasNewsAddon: true,
          isEvaluationPhase: true,
          positionAgeMinutes: 60,
        },
        SAMPLE_EVENTS,
        DEFAULT_NEWS_DESK_POLICY,
        true,
      ).verdict,
      "hard_breach",
    );
  });

  it("validates event input and builds CSV rows", () => {
    assert.ok(validateNewsEmbargoInput({ title: "ab", scheduledUtc: "2026-12-22T13:30:00Z", affectedTiers: ["2-Step Funded"] }));
    assert.ok(validateNewsEmbargoInput({ title: "US PCE", scheduledUtc: "bad-date", affectedTiers: ["2-Step Funded"] }));
    assert.ok(validateNewsEmbargoInput({ title: "US PCE", scheduledUtc: "2026-12-22T13:30:00Z", affectedTiers: [] }));
    assert.equal(
      validateNewsEmbargoInput({ title: "US Core PCE", scheduledUtc: "2026-12-22T13:30:00Z", affectedTiers: ["2-Step Funded"] }),
      null,
    );

    const enriched = evaluateNewsEmbargoSchedule(
      SAMPLE_EVENTS,
      DEFAULT_NEWS_DESK_POLICY,
      SAMPLE_EXPOSURE,
      Date.parse("2026-12-18T12:00:00Z"),
    );
    const rows = buildNewsEmbargoCsvRows(enriched, DEFAULT_NEWS_DESK_POLICY);
    assert.equal(rows.length, 3);
    assert.equal(rows[1].id, "EV-CPI");
    assert.equal(rows[1].exposedGrossNotionalUsd, 161_000);
  });
});
