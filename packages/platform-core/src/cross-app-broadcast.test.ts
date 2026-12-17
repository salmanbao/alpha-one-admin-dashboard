import test from "node:test";
import assert from "node:assert/strict";
import {
  getCrossAppEventsForTenant,
  type CrossAppEventRecord,
} from "./cross-app-broadcast";

test("cross-app event filtering excludes other and unscoped tenants", () => {
  const events: CrossAppEventRecord[] = [
    {
      id: "alpha-event",
      type: "payout.requested",
      source: "trader",
      tenantId: "tenant-alpha",
      actor: "Trader",
      title: "Payout requested",
      detail: "A payout needs review.",
      severity: "warning",
      timestamp: "2026-12-17T00:00:00.000Z",
    },
    {
      id: "beta-event",
      type: "payout.requested",
      source: "trader",
      tenantId: "tenant-beta",
      actor: "Trader",
      title: "Payout requested",
      detail: "A payout needs review.",
      severity: "warning",
      timestamp: "2026-12-17T00:00:00.000Z",
    },
    {
      id: "unscoped-event",
      type: "incident.published",
      source: "platform-admin",
      actor: "Platform operator",
      title: "Platform incident",
      detail: "An incident was published.",
      severity: "critical",
      timestamp: "2026-12-17T00:00:00.000Z",
    },
  ];

  assert.deepEqual(
    getCrossAppEventsForTenant(events, "tenant-alpha").map((event) => event.id),
    ["alpha-event"],
  );
});
