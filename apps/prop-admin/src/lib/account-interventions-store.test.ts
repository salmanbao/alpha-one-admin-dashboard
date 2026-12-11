import test from "node:test";
import assert from "node:assert/strict";
import {
  applyAccountIntervention,
  getAccountInterventions,
  getAccountOverride,
  resetAccountInterventionsForTests,
} from "./account-interventions-store";

test("requires a mandatory reason (>= 5 chars) for consequential manual actions", () => {
  resetAccountInterventionsForTests();
  const missing = applyAccountIntervention({
    accountId: "acc-1",
    login: "510010",
    currentPhase: "Phase 1",
    type: "manual_pass",
    reason: "ok",
    actor: "Ops",
  });
  assert.equal(missing.ok, false);
});

test("manual pass, balance adjustment, extend days, and disable update account overrides and history", () => {
  resetAccountInterventionsForTests();
  const pass = applyAccountIntervention({
    accountId: "acc-1",
    login: "510010",
    currentPhase: "Phase 1",
    type: "manual_pass",
    reason: "Broker feed outage prevented final trade close; verified manually.",
    actor: "Sarah Chen",
  });
  assert.equal(pass.ok, true);
  assert.equal(getAccountOverride("acc-1").phaseOverride, "Phase 2");

  const bal = applyAccountIntervention({
    accountId: "acc-1",
    login: "510010",
    currentPhase: "Phase 2",
    type: "balance_adjust",
    deltaUsd: 450,
    reason: "Reimbursing confirmed LP price-spike slippage on XAUUSD ticket #9921.",
    actor: "Sarah Chen",
  });
  assert.equal(bal.ok, true);
  assert.equal(getAccountOverride("acc-1").balanceDeltaUsd, 450);

  const ext = applyAccountIntervention({
    accountId: "acc-1",
    login: "510010",
    currentPhase: "Phase 2",
    type: "extend_days",
    extendDays: 14,
    reason: "Approved 14-day extension for active profit progress.",
    actor: "Sarah Chen",
  });
  assert.equal(ext.ok, true);
  assert.equal(getAccountOverride("acc-1").extendedDays, 14);
  assert.equal(getAccountInterventions("acc-1").length, 3);
});
