import test from "node:test";
import assert from "node:assert/strict";
import {
  formatAgeHours,
  computeOldestQueueAgeHours,
  formatControlKeyLabel,
  computeFleetTraderCount,
  computeChurnSummary,
} from "./dashboard-flow-helpers";

test("formatAgeHours formats sub-hour, hours, days, and months cleanly", () => {
  assert.equal(formatAgeHours(null), "—");
  assert.equal(formatAgeHours(Infinity), "—");
  assert.equal(formatAgeHours(0.4), "<1h");
  assert.equal(formatAgeHours(14), "14h");
  assert.equal(formatAgeHours(72), "3d");
  assert.equal(formatAgeHours(3168), "4mo");
});

test("computeOldestQueueAgeHours returns maximum age in hours or null for empty", () => {
  const now = Date.UTC(2026, 5, 10, 12, 0, 0);
  assert.equal(computeOldestQueueAgeHours([], now), null);
  assert.equal(computeOldestQueueAgeHours([null, undefined, "invalid"], now), null);
  const twoHoursAgo = new Date(now - 2 * 3_600_000).toISOString();
  const thirtyHoursAgo = new Date(now - 30 * 3_600_000).toISOString();
  assert.equal(computeOldestQueueAgeHours([twoHoursAgo, thirtyHoursAgo], now), 30);
});

test("formatControlKeyLabel formats multi-underscore emergency keys cleanly", () => {
  assert.equal(formatControlKeyLabel("platform_halt"), "Platform Halt");
  assert.equal(formatControlKeyLabel("flag_kill_switches"), "Flag Kill Switches");
  assert.equal(formatControlKeyLabel("relay_pause"), "Relay Pause");
});

test("computeFleetTraderCount aggregates firm traders while excluding platform pseudo-tenant", () => {
  const count = computeFleetTraderCount(
    [{ id: "platform" }, { id: "tenant-alpha" }, { id: "tenant-beta" }],
    (id) => (id === "tenant-alpha" ? [1, 2, 3] : id === "tenant-beta" ? [1, 2] : [99]),
  );
  assert.equal(count, 5);
});

test("computeChurnSummary reflects intervened tenants in savedRevenue and excludes platform", () => {
  const summary = computeChurnSummary(
    [
      { tenantId: "platform", stage: "at-risk", mrr: 0 },
      { tenantId: "tenant-alpha", stage: "at-risk", mrr: 4900 },
      { tenantId: "tenant-beta", stage: "monitoring", mrr: 1900 },
      { tenantId: "tenant-gamma", stage: "recovered", mrr: 900 },
    ],
    ["tenant-alpha"],
    3,
  );
  assert.deepEqual(summary, {
    atRiskCount: 2,
    mrrAtRisk: 6800,
    savedRevenue: 4900,
    activeRules: 3,
  });
});
