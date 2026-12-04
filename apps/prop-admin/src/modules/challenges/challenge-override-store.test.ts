import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  applyChallengeOverride,
  computeExtendedOverride,
  computeForceFailOverride,
} from "./challenge-override-helpers";
import type { Challenge } from "../../lib/platform/mock-data";

const sampleChallenge: Challenge = {
  id: "ch-1",
  tenantId: "tenant-alpha",
  traderId: "tr-1",
  traderName: "Ava Brooks",
  name: "Alpha Pro 100K",
  phase: "phase-1",
  accountSize: 100_000,
  profitTarget: 10,
  maxDrawdown: 10,
  dailyDrawdown: 5,
  progressPct: 62,
  daysLeft: 12,
  currentProfit: 6200,
  status: "in-progress",
  createdAt: "2026-11-01T00:00:00Z",
};

describe("challenge-override-store pure helpers", () => {
  it("extends days cumulatively without altering status", () => {
    const ext1 = computeExtendedOverride(undefined, 7);
    const ext2 = computeExtendedOverride(ext1, 5);
    assert.equal(ext2.addedDays, 12);

    const updated = applyChallengeOverride(sampleChallenge, ext2);
    assert.equal(updated.daysLeft, 24);
    assert.equal(updated.status, "in-progress");
  });

  it("applies EVL-20 force-fail override cleanly while preserving addedDays", () => {
    const ext = computeExtendedOverride(undefined, 7);
    const failed = computeForceFailOverride(ext, "Weekend gap hold violation", "EVL-20-TEST", "2026-12-04T00:00:00Z");

    const updated = applyChallengeOverride(sampleChallenge, failed);
    assert.equal(updated.status, "failed");
    assert.equal(updated.daysLeft, 19);
    assert.equal(updated.overrideId, "EVL-20-TEST");
  });
});
