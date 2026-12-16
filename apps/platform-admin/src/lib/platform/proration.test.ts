import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { computeProration, simulateMidCyclePlanTransition } from "./proration";

describe("proration engine", () => {
  it("computes cycleDay in days (not milliseconds) relative to billingCycleAnchor", () => {
    const anchorIso = "2026-04-01T00:00:00.000Z";
    const now = new Date("2026-04-11T12:00:00.000Z"); // 10.5 days elapsed -> Day 11 of 30
    const res = computeProration({
      fromPrice: 900,
      toPrice: 1800,
      anchorIso,
      cycle: "monthly",
      now,
    });

    assert.equal(res.cycleDays, 30);
    assert.equal(res.cycleDay, 11);
    assert.equal(res.daysRemaining, 19);
    assert.equal(Math.round(res.creditUnused), 570);
    assert.equal(Math.round(res.chargeRemaining), 1140);
    assert.equal(Math.round(res.netProration), 570);
  });

  it("simulates mid-cycle upgrades with add-ons and seat/account overages", () => {
    const sim = simulateMidCyclePlanTransition({
      fromPrice: 1900,
      toPrice: 4900,
      cycleDays: 30,
      cycleDayOverride: 15, // 15 days remaining -> 50% proration
      seatOverageCount: 4,
      seatOverageRateUsd: 29,
      accountOverageBlocks: 2,
      accountOverageRateUsd: 150,
      addons: [
        { id: "battle-arena", label: "Battle Arena PvP Module", monthlyUsd: 399 },
        { id: "ai-copilot-pro", label: "AI Copilot Pro", monthlyUsd: 299 },
      ],
      effectiveDate: new Date("2026-04-15T00:00:00.000Z"),
    });

    assert.equal(sim.cycleDay, 15);
    assert.equal(sim.daysRemaining, 15);
    assert.equal(sim.unusedCredit, 950);
    assert.equal(sim.proratedNewPlanCharge, 2450);
    assert.equal(sim.planNetProration, 1500);
    assert.equal(sim.addonLineItems.length, 2);
    assert.equal(sim.proratedAddonsTotal, 349); // 199.5 + 149.5
    assert.equal(sim.overageLineItems.length, 2);
    assert.equal(sim.overagesTotal, 416); // 4*29 + 2*150
    assert.equal(sim.netImmediateInvoiceDue, 2265); // 1500 + 349 + 416
    assert.equal(sim.projectedNextMonthlyTotal, 6014); // 4900 + 698 + 416
    assert.equal(sim.effectiveInvoiceDate, "2026-04-15T00:00:00.000Z");
  });

  it("clamps cycleDayOverride into 1..cycleDays and handles downgrades with credits", () => {
    const sim = simulateMidCyclePlanTransition({
      fromPrice: 4900,
      toPrice: 1900,
      cycleDays: 30,
      cycleDayOverride: 45, // clamped to 30 -> 0 days remaining
      seatOverageCount: 0,
      seatOverageRateUsd: 29,
      accountOverageBlocks: 0,
      accountOverageRateUsd: 150,
      addons: [],
    });

    assert.equal(sim.cycleDay, 30);
    assert.equal(sim.daysRemaining, 0);
    assert.equal(sim.netImmediateInvoiceDue, 0);
  });
});
