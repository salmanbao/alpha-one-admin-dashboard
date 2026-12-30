import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Challenge } from "@/lib/platform/mock-data";
import {
  SEED_EDITABLE_PROGRAMS,
  buildEditableProgramJson,
  computeActuarialDelta,
  diffEditablePrograms,
  resolveProgramFromIdParam,
  validateEditableProgram,
  validatePublishReason,
} from "./challenge-edit-logic";

const SAMPLE_CHALLENGES: Challenge[] = [
  {
    id: "CH-9001",
    tenantId: "tenant-alpha",
    traderId: "t-9",
    traderName: "Maya Lin",
    name: "1-Step Express 50K",
    phase: "phase-1",
    accountSize: 50000,
    profitTarget: 5000,
    maxDrawdown: 3000,
    dailyDrawdown: 2000,
    progressPct: 60,
    daysLeft: 0,
    currentProfit: 3000,
    status: "in-progress",
    createdAt: "2026-12-10T00:00:00.000Z",
  },
];

describe("challenge-edit-logic", () => {
  it("all SEED_EDITABLE_PROGRAMS pass validation with zero errors", () => {
    for (const prog of SEED_EDITABLE_PROGRAMS) {
      const errs = validateEditableProgram(prog);
      assert.equal(errs.length, 0, `${prog.id} had errors: ${errs.join("; ")}`);
    }
  });

  it("resolveProgramFromIdParam resolves program id, program name, and Challenge instance id", () => {
    const byId = resolveProgramFromIdParam("prog-3step-bootcamp", SEED_EDITABLE_PROGRAMS, SAMPLE_CHALLENGES);
    assert.equal(byId.programId, "prog-3step-bootcamp");
    assert.equal(byId.matchedChallenge, undefined);

    const byName = resolveProgramFromIdParam("Instant Funded", SEED_EDITABLE_PROGRAMS, SAMPLE_CHALLENGES);
    assert.equal(byName.programId, "prog-instant-pro");

    const byChallenge = resolveProgramFromIdParam("CH-9001", SEED_EDITABLE_PROGRAMS, SAMPLE_CHALLENGES);
    assert.equal(byChallenge.programId, "prog-1step-express");
    assert.equal(byChallenge.matchedChallenge?.id, "CH-9001");
  });

  it("validateEditableProgram catches duplicate tiers, daily >= max, and bad scaling", () => {
    const bad = JSON.parse(JSON.stringify(SEED_EDITABLE_PROGRAMS[0]));
    bad.tiers.push({ id: "dup", size: 100000, feeUsd: 499, resetFeeUsd: 399, splitPct: 80 });
    bad.phases[0].dailyLossPct = 10;
    bad.phases[0].maxDrawdownPct = 10;
    bad.scalingPlan.maxProfitSplitPct = 70;
    const errs = validateEditableProgram(bad);
    assert.ok(errs.some((e) => e.includes("Duplicate tier")));
    assert.ok(errs.some((e) => e.includes("strictly less")));
    assert.ok(errs.some((e) => e.includes("Scaling max split")));
  });

  it("diffEditablePrograms detects changes and computes deterministic actuarial delta", () => {
    const before = SEED_EDITABLE_PROGRAMS[0];
    const after = JSON.parse(JSON.stringify(before));
    after.phases[0].targetPct = 5; // easier Phase 1 -> higher pass rate, lower margin
    after.tiers[0].feeUsd = 129;

    const diffs = diffEditablePrograms(before, after);
    assert.equal(diffs.length, 2);
    assert.equal(diffs.find((d) => d.section === "Phases")?.riskImpact, "high");
    assert.equal(diffs.find((d) => d.section === "Pricing")?.riskImpact, "medium");

    const delta = computeActuarialDelta(before, after);
    assert.ok(delta.afterPassRatePct >= delta.beforePassRatePct);
    assert.ok(delta.afterAvgFeeUsd > delta.beforeAvgFeeUsd);

    assert.ok(validatePublishReason("short", "scheduled_cutover", "").length === 2);
    assert.equal(validatePublishReason("Seasonal target adjustment", "new_purchases_only", "").length, 0);

    const exported = JSON.parse(buildEditableProgramJson(before, 4));
    assert.equal(exported.versionNumber, 4);
    assert.equal(exported.program.id, before.id);
  });
});
