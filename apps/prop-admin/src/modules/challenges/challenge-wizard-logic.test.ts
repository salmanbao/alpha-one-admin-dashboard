import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  CHALLENGE_BLUEPRINTS,
  applyChallengeTypePreset,
  auditWizardReadiness,
  buildWizardBlueprintJson,
  calculateCheckoutPreview,
  cloneBlueprintDraft,
  computePhasePassRate,
  computeScalingLadder,
  computeWizardUnitEconomics,
  createDefaultWizardDraft,
  draftFromPublishedTemplate,
  toPublishTemplatePayload,
  validateWizardStep,
} from "./challenge-wizard-logic";

const SAMPLE_BRIDGES = [
  { id: "br-1", name: "MT5-Live-EU", platform: "MT5", status: "healthy" },
  { id: "br-2", name: "cTrader-NY", platform: "cTrader", status: "degraded" },
];

describe("challenge-wizard-logic", () => {
  it("all 5 industry blueprints pass readiness audit with zero blockers", () => {
    for (const bp of CHALLENGE_BLUEPRINTS) {
      const draft = cloneBlueprintDraft(bp.id);
      draft.targetBridgeId = "br-1";
      const audit = auditWizardReadiness(draft, SAMPLE_BRIDGES);
      const blockers = audit.filter((i) => i.severity === "blocker");
      assert.equal(
        blockers.length,
        0,
        `Blueprint ${bp.id} had blockers: ${blockers.map((b) => b.title).join(", ")}`,
      );
    }
  });

  it("applyChallengeTypePreset adjusts phases cleanly for all 4 types", () => {
    const base = createDefaultWizardDraft();
    assert.equal(base.phases.length, 2);

    const instant = applyChallengeTypePreset(base, "instant");
    assert.equal(instant.type, "instant");
    assert.equal(instant.phases.length, 0);

    const oneStep = applyChallengeTypePreset(instant, "1-step");
    assert.equal(oneStep.type, "1-step");
    assert.equal(oneStep.phases.length, 1);

    const threeStep = applyChallengeTypePreset(oneStep, "3-step");
    assert.equal(threeStep.type, "3-step");
    assert.equal(threeStep.phases.length, 3);

    const backToTwo = applyChallengeTypePreset(threeStep, "2-step");
    assert.equal(backToTwo.type, "2-step");
    assert.equal(backToTwo.phases.length, 2);
  });

  it("computePhasePassRate is deterministic and stricter rules lower pass rate", () => {
    const easyPhase = {
      id: "p1",
      label: "Phase 1",
      target: 6,
      daily: 5,
      overall: 10,
      minDays: 2,
      timeLimited: false,
      maxCalendarDays: 0,
    };
    const hardPhase = { ...easyPhase, target: 14 };

    const easy1 = computePhasePassRate(easyPhase, "static", false, 35, 1);
    const easy2 = computePhasePassRate(easyPhase, "static", false, 35, 1);
    assert.deepEqual(easy1, easy2);

    const hard = computePhasePassRate(hardPhase, "static", false, 35, 1);
    assert.ok(
      hard.passRatePct <= easy1.passRatePct,
      `Expected harder target (${hard.passRatePct}%) <= easier target (${easy1.passRatePct}%)`,
    );

    const trailing = computePhasePassRate(easyPhase, "intraday_trailing", false, 35, 1);
    assert.ok(
      trailing.passRatePct <= easy1.passRatePct,
      `Expected intraday trailing (${trailing.passRatePct}%) <= static (${easy1.passRatePct}%)`,
    );
  });

  it("computeWizardUnitEconomics calculates $/10K, inverted pricing, add-on uplift, and margin", () => {
    const draft = createDefaultWizardDraft();
    // Force an inverted pricing tier: make $200K cost more per $10K than $100K
    const s100 = draft.sizes.find((s) => s.size === 100000)!;
    const s200 = draft.sizes.find((s) => s.size === 200000)!;
    s100.price = 400; // $40 / 10K
    s200.price = 1200; // $60 / 10K -> inverted!

    const econ = computeWizardUnitEconomics(draft);
    assert.ok(econ.combinedPassRatePct > 0 && econ.combinedPassRatePct < 100);
    assert.ok(econ.addOnAovUpliftUsd > 0);
    assert.ok(econ.effectiveArpuUsd > econ.avgTicketUsd);

    const row200 = econ.tierEconomics.find((t) => t.id === s200.id)!;
    assert.equal(row200.pricePer10kUsd, 60);
    assert.equal(row200.pricingFlag, "inverted");
  });

  it("validateWizardStep and auditWizardReadiness catch invalid rules and degraded bridges", () => {
    const draft = createDefaultWizardDraft();
    draft.targetBridgeId = "br-2"; // degraded
    draft.sizes.push({ id: "dup", size: 100000, price: 499, split: 80, resetFeeUsd: 399 });
    draft.phases[0].daily = 12;
    draft.phases[0].overall = 10;
    draft.scalingPlan.maxProfitSplitPct = 70; // below 80% funded split
    draft.fundedStage.profitSplitPct = 80;

    assert.ok(validateWizardStep(1, draft).some((e) => e.toLowerCase().includes("duplicate")));
    assert.ok(validateWizardStep(2, draft).some((e) => e.toLowerCase().includes("daily loss")));
    assert.ok(validateWizardStep(4, draft).some((e) => e.toLowerCase().includes("max profit split")));

    const audit = auditWizardReadiness(draft, SAMPLE_BRIDGES);
    assert.ok(audit.some((i) => i.id === "sizes-dup" && i.severity === "blocker"));
    assert.ok(audit.some((i) => i.id === "phase-dd-p1" && i.severity === "blocker"));
    assert.ok(audit.some((i) => i.id === "scale-split" && i.severity === "blocker"));
    assert.ok(audit.some((i) => i.id === "bridge-degraded" && i.severity === "warning"));
  });

  it("computeScalingLadder respects maxScaleAmount and maxProfitSplitPct caps", () => {
    const draft = createDefaultWizardDraft();
    draft.scalingPlan = {
      enabled: true,
      increaseSplitOnScale: true,
      triggerPayouts: 4,
      scalePctPerStep: 25,
      maxScaleAmount: 160000,
      maxProfitSplitPct: 85,
    };
    const ladder = computeScalingLadder(draft, 100000);
    assert.equal(ladder[0].balanceUsd, 100000);
    assert.equal(ladder[0].profitSplitPct, 80);
    const last = ladder[ladder.length - 1];
    assert.equal(last.balanceUsd, 160000);
    assert.equal(last.profitSplitPct, 85);
  });

  it("calculateCheckoutPreview computes flat and percentage add-ons and split boost", () => {
    const draft = createDefaultWizardDraft();
    const tier = draft.sizes.find((s) => s.size === 100000)!; // $549
    const splitAddOn = draft.addOns.find((a) => a.pricingMode === "pct_of_fee")!; // +20%
    const flatAddOn = draft.addOns.find((a) => a.pricingMode === "flat_usd")!; // $39

    const result = calculateCheckoutPreview(draft, tier.id, [splitAddOn.id, flatAddOn.id]);
    assert.equal(result.baseFee, 549);
    assert.equal(result.addOnsTotal, 148.8); // 549 * 0.2 + 39 = 109.8 + 39
    assert.equal(result.grandTotal, 697.8);
    assert.equal(result.effectiveProfitSplit, 90);
    assert.ok(result.feeRefundLabel.includes("Refundable"));
  });

  it("toPublishTemplatePayload and draftFromPublishedTemplate round-trip cleanly", () => {
    const draft = createDefaultWizardDraft();
    const payload = toPublishTemplatePayload(draft, "QA Operator");
    const cloned = draftFromPublishedTemplate({
      ...payload,
      id: "tpl-test",
      publishedAt: "2026-12-30T00:00:00.000Z",
    });

    assert.equal(cloned.type, draft.type);
    assert.equal(cloned.drawdownModel, draft.drawdownModel);
    assert.equal(cloned.sizes.length, draft.sizes.length);
    assert.equal(cloned.phases.length, draft.phases.length);
    assert.ok(cloned.name.includes("(Copy)"));

    const econ = computeWizardUnitEconomics(draft);
    const json = JSON.parse(buildWizardBlueprintJson(draft, econ));
    assert.equal(json.schemaVersion, "2.0");
    assert.equal(json.program.name, draft.name);
  });
});
