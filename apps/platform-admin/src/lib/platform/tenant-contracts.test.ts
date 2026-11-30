import test from "node:test";
import assert from "node:assert/strict";
import {
  PLAN_BASE_PRICES,
  effectiveMonthlyPrice,
  daysUntilRenewal,
  renewalStatus,
  effectiveEntitlements,
  summarizeTenantContracts,
} from "./tenant-contracts";
import { createPendingTask, listOpenTasks } from "./pending-tasks-store";
import type { TenantContext } from "./types";

function makeTenant(overrides: Partial<TenantContext> = {}): TenantContext {
  return {
    id: "t-test",
    slug: "test",
    name: "Test Firm",
    application: "prop-admin",
    branding: {
      name: "Test Firm",
      initials: "TF",
      primaryColor: "#4a7c59",
      accentColor: "#705c30",
      surfaceColor: "#f5efe6",
      radius: "0.5rem",
    },
    locale: "en-US",
    timezone: "UTC",
    currency: "USD",
    domain: "test.pfaas.io",
    subdomain: "test",
    enabledModules: ["trading", "challenges"],
    enabledFeatures: [],
    moduleRollout: {},
    terminology: {},
    plan: "growth",
    status: "active",
    createdAt: "2025-01-01T00:00:00.000Z",
    ...overrides,
  };
}

test("effectiveMonthlyPrice uses catalog plan price when priceOverride is 0 or absent", () => {
  assert.equal(effectiveMonthlyPrice({ plan: "starter" }), PLAN_BASE_PRICES.starter);
  assert.equal(
    effectiveMonthlyPrice({ plan: "growth", priceOverride: 0, discountPct: 25 }),
    PLAN_BASE_PRICES.growth,
  );
  assert.equal(
    effectiveMonthlyPrice({ plan: "enterprise", priceOverride: 15000, discountPct: 10 }),
    13500,
  );
  assert.equal(
    effectiveMonthlyPrice({ plan: "scale", priceOverride: 5000, discountPct: 150 }),
    0,
  );
});

test("renewalStatus classifies expired, expiring_soon, upcoming, healthy, and unconfigured", () => {
  const base = Date.parse("2026-06-01T00:00:00.000Z");
  assert.equal(renewalStatus(undefined, base), "unconfigured");
  assert.equal(renewalStatus("2026-05-15T00:00:00.000Z", base), "expired");
  assert.equal(renewalStatus("2026-06-20T00:00:00.000Z", base), "expiring_soon");
  assert.equal(renewalStatus("2026-07-15T00:00:00.000Z", base), "upcoming");
  assert.equal(renewalStatus("2026-12-01T00:00:00.000Z", base), "healthy");
  assert.equal(daysUntilRenewal("2026-06-11T00:00:00.000Z", base), 10);
});

test("effectiveEntitlements falls back to plan defaults and detects custom overrides", () => {
  const plain = makeTenant({ plan: "scale" });
  const effPlain = effectiveEntitlements(plain);
  assert.equal(effPlain.seats, 50);
  assert.equal(effPlain.hasCustomOverride, false);

  const custom = makeTenant({
    plan: "scale",
    entitlements: { seats: 120, quotas: { apiCallsPerDay: 9_000_000 } },
  });
  const effCustom = effectiveEntitlements(custom);
  assert.equal(effCustom.seats, 120);
  assert.equal(effCustom.apiCallsPerDay, 9_000_000);
  assert.equal(effCustom.storageGb, 1000);
  assert.equal(effCustom.hasCustomOverride, true);
});

test("summarizeTenantContracts excludes platform pseudo-tenant and aggregates MRR & counts", () => {
  const now = Date.parse("2026-06-01T00:00:00.000Z");
  const list: TenantContext[] = [
    makeTenant({ id: "platform", plan: "enterprise", priceOverride: 99999 }),
    makeTenant({
      id: "t-1",
      plan: "growth",
      priceOverride: 10000,
      discountPct: 10,
      region: "us-east-1",
      contract: { startedAt: "2026-01-01", renewsAt: "2026-06-15", term: "annual" },
    }),
    makeTenant({
      id: "t-2",
      plan: "starter",
      contract: { startedAt: "2025-01-01", renewsAt: "2026-05-01", term: "annual" },
    }),
  ];
  const summary = summarizeTenantContracts(list, now);
  assert.equal(summary.totalTenants, 2);
  assert.equal(summary.contractedMrr, 9000 + 890);
  assert.equal(summary.customPricedCount, 1);
  assert.equal(summary.expiringSoonCount, 1);
  assert.equal(summary.expiredCount, 1);
  assert.equal(summary.unpinnedResidencyCount, 1);
});

test("createPendingTask creates persistent open task and deduplicates repeats", () => {
  const before = listOpenTasks().length;
  const first = createPendingTask({
    title: "Tenant check-in: Alpha Capital",
    description: "Review recent breaches and stalled module adoption.",
    category: "operations",
    priority: "high",
    route: "tenant-detail",
    actor: "unit-test",
  });
  assert.equal(first.created, true);
  assert.equal(listOpenTasks().length, before + 1);

  const duplicate = createPendingTask({
    title: "Tenant check-in: Alpha Capital",
    description: "Duplicate click should not spam tasks.",
    category: "operations",
    priority: "high",
    route: "tenant-detail",
    actor: "unit-test",
  });
  assert.equal(duplicate.created, false);
  assert.equal(duplicate.task.id, first.task.id);
  assert.equal(listOpenTasks().length, before + 1);
});
