import { describe, it } from "vitest";
import assert from "node:assert/strict";
import { readTenants } from "./tenant-store";
import { purgeEligibleAt } from "./retention";

describe("tenant retention", () => {
  it("uses an explicitly approved purge schedule ahead of the default eligibility date", () => {
    const tenant = readTenants()[0];
    assert.ok(tenant, "Expected seeded tenant data");

    const scheduled = purgeEligibleAt({
      ...tenant,
      terminatedAt: "2026-01-01T00:00:00.000Z",
      purgeScheduledFor: "2026-02-15T00:00:00.000Z",
    });

    assert.equal(scheduled?.toISOString(), "2026-02-15T00:00:00.000Z");
  });
});
