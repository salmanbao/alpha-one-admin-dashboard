import test from "node:test";
import assert from "node:assert/strict";
import {
  bumpSpecVersion,
  computeOrderReconciliationStats,
  computePredictionDeskSummary,
  evaluateFourEyesBatchEligibility,
  validateInstrumentSpecDraft,
  validatePredictionCapAndPrice,
} from "./trading-ops-helpers";

test("validateInstrumentSpecDraft accepts valid spec and rejects out-of-range fields", () => {
  const ok = validateInstrumentSpecDraft({
    group: "FX Exotics",
    instruments: "USDMXN, USDZAR",
    spreadMarkupPips: 1.5,
    commissionPerLotUsd: 4.0,
    maxLotCap: 20,
    swapFreeAdminFeeUsd: 5.5,
    newsEmbargoMins: 5,
  });
  assert.equal(ok.valid, true);
  assert.deepEqual(ok.errors, []);

  const bad = validateInstrumentSpecDraft({
    group: " ",
    instruments: "",
    spreadMarkupPips: -1,
    commissionPerLotUsd: 150,
    maxLotCap: 0,
    swapFreeAdminFeeUsd: -2,
    newsEmbargoMins: 90,
  });
  assert.equal(bad.valid, false);
  assert.equal(bad.errors.length, 7);
});

test("bumpSpecVersion increments patch segment deterministically", () => {
  assert.equal(bumpSpecVersion("v4.12.3"), "v4.12.4");
  assert.equal(bumpSpecVersion("v1.0.9"), "v1.0.10");
  assert.equal(bumpSpecVersion("invalid"), "v4.12.1");
});

test("computeOrderReconciliationStats tracks paid revenue and unprovisioned paid orders", () => {
  const stats = computeOrderReconciliationStats([
    { status: "paid", amount: 549, provisioned: true },
    { status: "paid", amount: 329, provisioned: false },
    { status: "pending", amount: 999, provisioned: false },
    { status: "refunded", amount: 249, provisioned: false },
    { status: "cancelled", amount: 149, provisioned: false },
    { status: "failed", amount: 99, provisioned: false },
  ]);
  assert.equal(stats.totalCount, 6);
  assert.equal(stats.paidCount, 2);
  assert.equal(stats.pendingCount, 1);
  assert.equal(stats.refundedCount, 1);
  assert.equal(stats.cancelledCount, 1);
  assert.equal(stats.failedCount, 1);
  assert.equal(stats.unprovisionedPaidCount, 1);
  assert.equal(stats.netPaidRevenue, 878);
});

test("evaluateFourEyesBatchEligibility blocks self-approval until distinct co-signer is provided", () => {
  const distinct = evaluateFourEyesBatchEligibility({
    requestedBy: "Sarah Chen",
    currentOperator: "Aiden Lloyd",
  });
  assert.equal(distinct.canApprove, true);
  assert.equal(distinct.isSelfApproval, false);
  assert.equal(distinct.approverLabel, "Aiden Lloyd");

  const blocked = evaluateFourEyesBatchEligibility({
    requestedBy: "Sarah Chen",
    currentOperator: "Sarah Chen",
    secondApproverName: "",
  });
  assert.equal(blocked.canApprove, false);
  assert.equal(blocked.isSelfApproval, true);
  assert.match(blocked.reason ?? "", /self-approval/i);

  const sameCosigner = evaluateFourEyesBatchEligibility({
    requestedBy: "Sarah Chen",
    currentOperator: "Sarah Chen",
    secondApproverName: "sarah chen",
  });
  assert.equal(sameCosigner.canApprove, false);

  const cosigned = evaluateFourEyesBatchEligibility({
    requestedBy: "Sarah Chen",
    currentOperator: "Sarah Chen",
    secondApproverName: "Elena Rostova",
  });
  assert.equal(cosigned.canApprove, true);
  assert.match(cosigned.approverLabel, /Elena Rostova/);
});

test("computePredictionDeskSummary and validatePredictionCapAndPrice compute risk metrics accurately", () => {
  const summary = computePredictionDeskSummary(
    [
      { id: "e1", ticker: "FOMC-25", status: "open", volumeUsd: 100_000, firmExposureUsd: 80_000, maxExposureUsd: 100_000 },
      { id: "e2", ticker: "BTC-115K", status: "paused", volumeUsd: 200_000, firmExposureUsd: 40_000, maxExposureUsd: 100_000 },
      { id: "e3", ticker: "XAU-3K", status: "settled", volumeUsd: 50_000, firmExposureUsd: 0, maxExposureUsd: 50_000 },
    ],
    [
      { eventId: "e1", stakeUsd: 500, maxPayoutUsd: 781.25 },
      { eventId: "e2", stakeUsd: 250, maxPayoutUsd: 500 },
    ],
  );
  assert.equal(summary.openCount, 1);
  assert.equal(summary.pausedCount, 1);
  assert.equal(summary.settledCount, 1);
  assert.equal(summary.totalVolumeUsd, 350_000);
  assert.equal(summary.totalExposureUsd, 120_000);
  assert.equal(summary.totalCapUsd, 250_000);
  assert.equal(summary.utilizationPct, 48);
  assert.deepEqual(summary.highUtilizationTickers, ["FOMC-25"]);
  assert.equal(summary.totalTicketStakeUsd, 750);
  assert.equal(summary.totalTicketMaxPayoutUsd, 1281.25);

  assert.equal(validatePredictionCapAndPrice(150_000, 64).valid, true);
  assert.equal(validatePredictionCapAndPrice(5_000, 0).valid, false);
  assert.equal(validatePredictionCapAndPrice(100_000, 100).valid, false);
});
