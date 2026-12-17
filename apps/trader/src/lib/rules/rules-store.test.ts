import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeTraderRuleVersion,
  type TraderRuleVersion,
} from "./rules-store";

test("normalizeTraderRuleVersion defaults missing changes to empty array and preserves existing diffs", () => {
  const legacy = normalizeTraderRuleVersion({
    id: "rv-1",
    version: 1,
    programScope: ["*"],
    effectiveAt: "2026-01-01T00:00:00.000Z",
    notes: "Initial baseline",
    publishedBy: "Risk Desk",
    rules: [],
  });
  assert.deepEqual(legacy.changes, []);

  const withDiff: TraderRuleVersion = normalizeTraderRuleVersion({
    id: "rv-2",
    version: 2,
    programScope: ["2-Step Pro"],
    effectiveAt: "2026-05-01T00:00:00.000Z",
    changes: [{ field: "Max Daily Loss", from: "4%", to: "5%" }],
    notes: "Relaxed daily loss",
    publishedBy: "Risk Desk",
    rules: [],
  });
  assert.equal(withDiff.changes.length, 1);
  assert.equal(withDiff.changes[0]?.field, "Max Daily Loss");
});
