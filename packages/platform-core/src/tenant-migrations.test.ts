import test from "node:test";
import assert from "node:assert/strict";
import {
  claimMigratedTraderInvite,
  createTenantMigration,
  listMigratedTraderProfiles,
  resetTenantMigrations,
  updateTenantMigration,
} from "./tenant-migrations";

test("completed migration invitations can be claimed once without activating demo auth", () => {
  const originalWindow = globalThis.window;
  const storage = new Map<string, string>();
  const fakeWindow = {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    },
    addEventListener: () => undefined,
    dispatchEvent: () => true,
  };
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: fakeWindow,
  });

  try {
    resetTenantMigrations();
    const project = createTenantMigration({
      tenantId: "tenant-test",
      tenantName: "Test Firm",
      name: "Legacy transfer",
      sourceProvider: "LegacyCo",
      createdBy: "Test operator",
    });
    updateTenantMigration(project.id, (current) => ({
      ...current,
      status: "completed",
      step: 6,
      reconciliation: {
        sourceUsers: 2,
        importedUsers: 1,
        linkedUsers: 1,
        accountSnapshots: 0,
        skippedRows: 0,
        unmatchedRows: 0,
        completedAt: new Date().toISOString(),
      },
      inviteTokens: {
        "avery@example.com": "opaque-demo-token",
        "existing@example.com": "linked-demo-token",
      },
      rows: [
        {
          id: "row-2",
          sourceRow: 2,
          externalUserId: "legacy-user-1",
          fullName: "Avery Quinn",
          email: "avery@example.com",
          country: "Canada",
          joinedAt: "2025-01-01",
          accountId: "",
          accountPlatform: "",
          challengePhase: "",
          accountStatus: "",
          balance: null,
          equity: null,
          currency: "",
          leverage: "",
          closedTrades: null,
          totalPnl: null,
          winRate: null,
          kycStatus: "",
          action: "include",
          issues: [],
        },
        {
          id: "row-3",
          sourceRow: 3,
          externalUserId: "legacy-user-2",
          fullName: "Existing User",
          email: "existing@example.com",
          targetUserId: "existing-trader-9",
          country: "United States",
          joinedAt: "2025-02-01",
          accountId: "legacy-account-2",
          accountPlatform: "MT5",
          challengePhase: "phase-1",
          accountStatus: "Closed",
          balance: 10000,
          equity: 10200,
          currency: "USD",
          leverage: "1:100",
          closedTrades: 8,
          totalPnl: 200,
          winRate: 62.5,
          kycStatus: "",
          action: "link",
          issues: ["This email already belongs to a user in the tenant."],
        },
      ],
    }));

    const profiles = listMigratedTraderProfiles("tenant-test");
    const [profile] = profiles;
    const linkedProfile = profiles.find((candidate) => candidate.email === "existing@example.com");
    assert.equal(linkedProfile?.id, "existing-trader-9");
    assert.equal(linkedProfile?.linkedToExisting, true);
    assert.equal(profile.inviteStatus, "pending");
    assert.equal(profile.status, "invited");
    const linkedClaim = claimMigratedTraderInvite("linked-demo-token");
    assert.equal(linkedClaim?.profile.id, "existing-trader-9");
    assert.equal(linkedClaim?.profile.linkedToExisting, true);
    assert.equal(claimMigratedTraderInvite(profile.inviteToken)?.status, "claimed");
    const claimedProfile = listMigratedTraderProfiles("tenant-test")[0];
    assert.equal(claimedProfile.status, "invited");
    assert.equal(claimedProfile.inviteStatus, "claimed");
    assert.equal(claimMigratedTraderInvite(profile.inviteToken)?.status, "already-claimed");
  } finally {
    resetTenantMigrations();
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: originalWindow,
    });
  }
});
