import test from "node:test";
import assert from "node:assert/strict";
import {
  compareRuleVersions,
  getRuleVersions,
  publishNewRuleVersion,
  resetRuleVersioningStoreForTests,
} from "./rule-versioning-store";

test("publishing a new rule version grandfathers previous active_default without losing pinned accounts", () => {
  resetRuleVersioningStoreForTests();
  const before = getRuleVersions();
  const v20 = before.find((v) => v.id === "rv-100k-v2.0")!;
  assert.equal(v20.status, "active_default");
  assert.equal(v20.pinnedActiveAccounts, 418);

  const res = publishNewRuleVersion({
    programId: "eval-2step-100k",
    programName: "$100K 2-Step Pro",
    actor: "Head of Risk",
    changeNote: "Tighten consistency rule to 30% and lower max lot size to 15.",
    spec: {
      ...v20.spec,
      consistencyMaxDayPct: 30,
      maxLotSize: 15,
    },
  });
  assert.equal(res.ok, true);
  if (!res.ok) return;

  const after = getRuleVersions();
  const prevAfter = after.find((v) => v.id === "rv-100k-v2.0")!;
  assert.equal(prevAfter.status, "grandfathered");
  assert.equal(prevAfter.pinnedActiveAccounts, 418);

  const diffs = compareRuleVersions("rv-100k-v2.0", res.version.id);
  assert.equal(diffs.length, 2);
  assert.ok(diffs.some((d) => d.field === "consistencyMaxDayPct"));
  assert.ok(diffs.some((d) => d.field === "maxLotSize"));
});

test("rejects new rule version with short change note or invalid drawdown bounds", () => {
  resetRuleVersioningStoreForTests();
  const base = getRuleVersions()[0]!;
  const badNote = publishNewRuleVersion({
    programId: base.programId,
    programName: base.programName,
    actor: "Ops",
    changeNote: "fix",
    spec: base.spec,
  });
  assert.equal(badNote.ok, false);

  const badDd = publishNewRuleVersion({
    programId: base.programId,
    programName: base.programName,
    actor: "Ops",
    changeNote: "Invalid drawdown test case",
    spec: { ...base.spec, dailyLossPct: 10, maxDrawdownPct: 8 },
  });
  assert.equal(badDd.ok, false);
});
