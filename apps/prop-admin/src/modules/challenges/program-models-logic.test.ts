import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { ProgramModelBlueprint } from "@/lib/platform/trader-desk-store";
import {
  ARCHETYPE_MODEL_PRESETS,
  buildProgramModelsCsvRows,
  computeFullProgramModelLedger,
  computePortfolioKpis,
  enrichProgramModels,
  filterAndSortProgramModels,
  inferDefaultMetaForModel,
  validateProgramModelForm,
} from "./program-models-logic";

describe("program-models-logic", () => {
  it("all 5 archetype presets pass validation and generate positive gross revenue", () => {
    for (const preset of ARCHETYPE_MODEL_PRESETS) {
      const errs = validateProgramModelForm(preset.blueprint, preset.meta);
      assert.equal(errs.length, 0, `Preset ${preset.id} had errors: ${errs.join("; ")}`);
      const ledger = computeFullProgramModelLedger({ ...preset.blueprint, id: preset.id }, preset.meta);
      assert.ok(ledger.grossMonthlyRevenueUsd > 0, `Preset ${preset.id} expected positive gross rev`);
      assert.equal(ledger.stressScenarios.length, 3);
    }
  });

  it("computeFullProgramModelLedger accounts for subscriptions, resets, vendor drag, and stress tests", () => {
    const futures = ARCHETYPE_MODEL_PRESETS.find((p) => p.id === "cme-futures-50k")!;
    const ledger = computeFullProgramModelLedger({ ...futures.blueprint, id: "pm-fut" }, futures.meta);

    assert.ok(ledger.subscriptionRevenueUsd > 0);
    assert.ok(ledger.resetRevenueUsd > 0);
    assert.ok(ledger.vendorDataAndSeatCostUsd > 0);
    assert.ok(ledger.acquisitionDragUsd > 0);
    assert.ok(ledger.projectedPayoutLiabilityUsd > 0);

    const expectedGross =
      ledger.upfrontRevenueUsd +
      ledger.deferredRevenueUsd +
      ledger.subscriptionRevenueUsd +
      ledger.resetRevenueUsd +
      ledger.trialConversionRevenueUsd;
    assert.equal(Math.round(ledger.grossMonthlyRevenueUsd), Math.round(expectedGross));

    // Promo stress (+8% affil) must always reduce net margin vs base
    const base = ledger.stressScenarios.find((s) => s.id === "base")!;
    const promo = ledger.stressScenarios.find((s) => s.id === "promo-affil-stress")!;
    assert.ok(promo.netMonthlyMarginUsd < base.netMonthlyMarginUsd);
  });

  it("inferDefaultMetaForModel infers archetypes and non-zero vendor fees accurately", () => {
    const base: ProgramModelBlueprint = {
      id: "m1",
      name: "$100K CME Futures Eval",
      modelType: "pay_after_pass",
      accountSizeUsd: 100000,
      upfrontFeeUsd: 0,
      deferredActivationFeeUsd: 149,
      drawdownMode: "Trailing EOD 8%",
      profitSplitPct: 90,
      monthlyLeadsOrStarts: 300,
      passOrConversionRatePct: 18,
      expectedPayoutCostPerPassUsd: 700,
      conversionNudgeEnabled: true,
      published: true,
    };
    const meta = inferDefaultMetaForModel(base);
    assert.equal(meta.archetype, "futures");
    assert.equal(meta.marketDataVendorFeeMonthlyUsd, 39);
  });

  it("filterAndSortProgramModels and computePortfolioKpis handle archived models correctly", () => {
    const models: ProgramModelBlueprint[] = ARCHETYPE_MODEL_PRESETS.slice(0, 3).map((p, i) => ({
      ...p.blueprint,
      id: `pm-${i}`,
    }));
    const metaById = {
      "pm-0": { ...ARCHETYPE_MODEL_PRESETS[0].meta, archived: false },
      "pm-1": { ...ARCHETYPE_MODEL_PRESETS[1].meta, archived: false },
      "pm-2": { ...ARCHETYPE_MODEL_PRESETS[2].meta, archived: true },
    };

    const enriched = enrichProgramModels(models, metaById);
    const kpis = computePortfolioKpis(enriched);
    assert.equal(kpis.totalActive, 2);
    assert.equal(kpis.archivedCount, 1);

    const activeRows = filterAndSortProgramModels(enriched, {
      search: "",
      archetype: "all",
      modelType: "all",
      status: "active",
      sortBy: "margin",
    });
    assert.equal(activeRows.length, 2);

    const archivedRows = filterAndSortProgramModels(enriched, {
      search: "",
      archetype: "all",
      modelType: "all",
      status: "archived",
      sortBy: "name",
    });
    assert.equal(archivedRows.length, 1);
    assert.equal(buildProgramModelsCsvRows(activeRows).length, 2);
  });

  it("validateProgramModelForm rejects bad splits, high drag, and zero subscription fee", () => {
    const badMeta = {
      ...ARCHETYPE_MODEL_PRESETS[0].meta,
      monthlySubscriptionFeeUsd: 0,
      affiliateDragPct: 50,
      pspFeePct: 15,
    };
    const errs = validateProgramModelForm(
      { ...ARCHETYPE_MODEL_PRESETS[0].blueprint, name: "", profitSplitPct: 99 },
      badMeta,
    );
    assert.ok(errs.some((e) => e.includes("name")));
    assert.ok(errs.some((e) => e.includes("Profit split")));
    assert.ok(errs.some((e) => e.includes("subscription")));
    assert.ok(errs.some((e) => e.includes("60%")));
  });
});
