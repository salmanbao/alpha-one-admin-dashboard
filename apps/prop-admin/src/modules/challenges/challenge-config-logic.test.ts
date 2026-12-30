import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  CONFIG_PRESET_PROFILES,
  DEFAULT_CHALLENGE_GLOBAL_CONFIG,
  buildConfigExportJson,
  computeConfigRiskPosture,
  diffChallengeGlobalConfigs,
  runCalibratedCohortSimulation,
  runConfigDryRun,
  validateChallengeGlobalConfig,
} from "./challenge-config-logic";

describe("challenge-config-logic", () => {
  it("all 4 preset profiles pass validation cleanly", () => {
    for (const profile of CONFIG_PRESET_PROFILES) {
      const errs = validateChallengeGlobalConfig(profile.config);
      assert.equal(errs.length, 0, `Profile ${profile.id} had errors: ${errs.join("; ")}`);
    }
  });

  it("validateChallengeGlobalConfig rejects malformed HH:MM and invalid guardrails", () => {
    const errs = validateChallengeGlobalConfig({
      ...DEFAULT_CHALLENGE_GLOBAL_CONFIG,
      dailyResetTime: "25:99",
      retryDiscountPct: 95,
      softWarningThresholdPct: 40,
      maxTotalFundedCapitalPerTraderUsd: 5000,
      freeExtensionEnabled: true,
      freeExtensionDays: 0,
    });
    assert.ok(errs.some((e) => e.includes("HH:MM")));
    assert.ok(errs.some((e) => e.includes("Retry discount")));
    assert.ok(errs.some((e) => e.includes("Soft warning")));
    assert.ok(errs.some((e) => e.includes("$10,000")));
    assert.ok(errs.some((e) => e.includes("extension days")));
  });

  it("diffChallengeGlobalConfigs tracks field changes and tags high-impact risk fields", () => {
    const next = {
      ...DEFAULT_CHALLENGE_GLOBAL_CONFIG,
      dailyResetTime: "22:00",
      retryDiscountPct: 15,
    };
    const diffs = diffChallengeGlobalConfigs(DEFAULT_CHALLENGE_GLOBAL_CONFIG, next);
    assert.equal(diffs.length, 2);
    assert.equal(diffs.find((d) => d.key === "dailyResetTime")?.riskImpact, "high");
    assert.equal(diffs.find((d) => d.key === "retryDiscountPct")?.riskImpact, "medium");
  });

  it("computeConfigRiskPosture ranks Strict Institutional above High-Growth Retail", () => {
    const strict = CONFIG_PRESET_PROFILES.find((p) => p.id === "strict-institutional")!.config;
    const growth = CONFIG_PRESET_PROFILES.find((p) => p.id === "high-growth-retail")!.config;
    const strictScore = computeConfigRiskPosture(strict);
    const growthScore = computeConfigRiskPosture(growth);
    assert.ok(strictScore.score > growthScore.score);
    assert.equal(strictScore.label, "Conservative");
  });

  it("runConfigDryRun reacts dynamically to live config changes", () => {
    const strictHold = { ...DEFAULT_CHALLENGE_GLOBAL_CONFIG, minTradeDurationSeconds: 30 };
    const noHold = { ...DEFAULT_CHALLENGE_GLOBAL_CONFIG, minTradeDurationSeconds: 0 };
    assert.equal(runConfigDryRun(strictHold, "tick_scalp_check", 100000).verdict, "BREACH");
    assert.equal(runConfigDryRun(noHold, "tick_scalp_check", 100000).verdict, "PASS");

    const blockOpen = { ...DEFAULT_CHALLENGE_GLOBAL_CONFIG, requireFlatPositionsForPromotion: true };
    const allowOpen = { ...DEFAULT_CHALLENGE_GLOBAL_CONFIG, requireFlatPositionsForPromotion: false, autoPromoteEvalToNextPhase: true };
    assert.equal(runConfigDryRun(blockOpen, "phase_promotion_open_pos", 100000).verdict, "BLOCKED");
    assert.equal(runConfigDryRun(allowOpen, "phase_promotion_open_pos", 100000).verdict, "PASS");

    const shortGrace = { ...DEFAULT_CHALLENGE_GLOBAL_CONFIG, weekendRolloverGraceMins: 3 };
    const longGrace = { ...DEFAULT_CHALLENGE_GLOBAL_CONFIG, weekendRolloverGraceMins: 10 };
    assert.equal(runConfigDryRun(shortGrace, "rollover_spread_spike", 100000).verdict, "BREACH");
    assert.equal(runConfigDryRun(longGrace, "rollover_spread_spike", 100000).verdict, "PASS");
  });

  it("runCalibratedCohortSimulation is deterministic and monotonic across drawdown models", () => {
    const base = {
      profitTargetPct: 8,
      dailyDrawdownPct: 5,
      maxDrawdownPct: 10,
      timeLimitDays: 30,
      cohortSize: 250,
      drawdownModel: "static" as const,
      entryFeeUsd: 549,
      fundedPayoutRatePct: 38,
      avgFundedPayoutUsd: 3200,
      affiliateDragPct: 12,
      pspDragPct: 3.5,
    };

    const s1 = runCalibratedCohortSimulation(base);
    const s2 = runCalibratedCohortSimulation(base);
    assert.deepEqual(s1, s2);
    assert.equal(s1.distribution.length, 8);

    const trailing = runCalibratedCohortSimulation({ ...base, drawdownModel: "intraday_trailing" });
    assert.ok(trailing.passRatePct <= s1.passRatePct);

    const harder = runCalibratedCohortSimulation({ ...base, profitTargetPct: 14 });
    assert.ok(harder.passRatePct <= s1.passRatePct);

    const exported = JSON.parse(buildConfigExportJson(DEFAULT_CHALLENGE_GLOBAL_CONFIG, 3));
    assert.equal(exported.configVersion, 3);
    assert.equal(exported.globalChallengeConfig.defaultCurrency, "USD");
  });
});
