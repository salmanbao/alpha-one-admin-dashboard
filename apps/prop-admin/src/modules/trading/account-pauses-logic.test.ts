import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_PAUSE_POLICY,
  buildEnrichedPauseRows,
  buildSeedPauseItems,
  computePauseDeskMetrics,
  filterAndSortPauseRows,
  validatePauseApprovalInput,
  validatePauseCreationInput,
  validatePauseExtensionInput,
  validatePauseRejectionInput,
  type AccountLike,
  type PositionLike,
} from "./account-pauses-logic";

const SAMPLE_ACCOUNTS: AccountLike[] = Array.from({ length: 8 }, (_, idx) => ({
  id: `acc-${idx + 1}`,
  traderId: `tr-${idx + 1}`,
  traderName: `Trader ${idx + 1}`,
  login: `MT5-800${idx + 1}`,
  platform: "MT5",
  phase: idx % 3 === 0 ? "funded" : idx % 2 === 0 ? "phase-2" : "phase-1",
  balance: idx % 2 === 0 ? 100_000 : 50_000,
  equity: idx % 2 === 0 ? 100_000 : 50_000,
  status: "active",
}));

const SAMPLE_POSITIONS: PositionLike[] = [
  { accountId: "acc-2", pnl: -420.5 },
];

const FIXED_NOW = Date.parse("2026-12-30T12:00:00.000Z");

test("buildSeedPauseItems and buildEnrichedPauseRows model flat blockers, medical override, SLA overdue, and expired pause", () => {
  const seeds = buildSeedPauseItems("t-alpha", SAMPLE_ACCOUNTS, SAMPLE_POSITIONS, FIXED_NOW);
  assert.equal(seeds.length, 7);

  const rows = buildEnrichedPauseRows(seeds, SAMPLE_ACCOUNTS, SAMPLE_POSITIONS, DEFAULT_PAUSE_POLICY, {}, FIXED_NOW);
  assert.equal(rows.length, 7);

  const openPosBlocked = rows.find((r) => r.accountId === "acc-2")!;
  assert.equal(openPosBlocked.openPositionCount, 1);
  assert.equal(openPosBlocked.canApproveDirectly, false);
  assert.equal(openPosBlocked.canApproveWithOverride, false);
  assert.ok(openPosBlocked.guardrails.some((g) => g.code === "open-positions"));

  const medicalOverCap = rows.find((r) => r.category === "medical")!;
  assert.equal(medicalOverCap.requestedDays, 18);
  assert.equal(medicalOverCap.canApproveWithOverride, true);
  assert.ok(medicalOverCap.guardrails.some((g) => g.code === "exceeds-duration-cap" && g.overridable));

  const slaOverdue = rows.find((r) => r.category === "travel-restricted")!;
  assert.equal(slaOverdue.slaOverdue, true);

  const expired = rows.find((r) => r.effectiveStatus === "expired_awaiting_resume")!;
  assert.ok(expired);
  assert.ok(expired.remainingHours <= 0);
});

test("computePauseDeskMetrics and filterAndSortPauseRows compute frozen capital and triage accurately", () => {
  const seeds = buildSeedPauseItems("t-alpha", SAMPLE_ACCOUNTS, SAMPLE_POSITIONS, FIXED_NOW);
  const rows = buildEnrichedPauseRows(seeds, SAMPLE_ACCOUNTS, SAMPLE_POSITIONS, DEFAULT_PAUSE_POLICY, {}, FIXED_NOW);
  const metrics = computePauseDeskMetrics(rows);

  assert.equal(metrics.total, 7);
  assert.equal(metrics.pending, 4);
  assert.equal(metrics.expiredAwaitingResume, 1);
  assert.ok(metrics.totalActiveFrozenCapitalUsd > 0);
  assert.ok(metrics.slaOverdue >= 1);
  assert.ok(metrics.guardrailBlocked >= 1);

  const blocked = filterAndSortPauseRows(rows, {
    tab: "blocked",
    phase: "all",
    category: "all",
    query: "",
    sortBy: "urgency",
  });
  assert.ok(blocked.length >= 1);

  const urgent = filterAndSortPauseRows(rows, {
    tab: "all",
    phase: "all",
    category: "all",
    query: "",
    sortBy: "urgency",
  });
  assert.equal(urgent[0]!.effectiveStatus, "expired_awaiting_resume");
});

test("validators enforce flat positions, counter-offer clamping, medical override rationale, extension, and rejection", () => {
  const seeds = buildSeedPauseItems("t-alpha", SAMPLE_ACCOUNTS, SAMPLE_POSITIONS, FIXED_NOW);
  const rows = buildEnrichedPauseRows(seeds, SAMPLE_ACCOUNTS, SAMPLE_POSITIONS, DEFAULT_PAUSE_POLICY, {}, FIXED_NOW);

  const openPosRow = rows.find((r) => r.openPositionCount > 0)!;
  assert.ok(
    validatePauseApprovalInput({
      row: openPosRow,
      approvedDays: 7,
      policy: DEFAULT_PAUSE_POLICY,
      allowCapOverride: true,
      overrideReason: "Trying to override",
    })?.includes("open position"),
  );

  const vacationRow = rows.find((r) => r.category === "vacation" && r.effectiveStatus === "pending" && r.openPositionCount === 0)!;
  assert.ok(
    validatePauseApprovalInput({
      row: vacationRow,
      approvedDays: 20,
      policy: DEFAULT_PAUSE_POLICY,
      allowCapOverride: true,
      overrideReason: "Vacation override attempt",
    })?.includes("Clamp duration"),
  );
  assert.equal(
    validatePauseApprovalInput({
      row: vacationRow,
      approvedDays: 14,
      policy: DEFAULT_PAUSE_POLICY,
      allowCapOverride: false,
      overrideReason: "",
    }),
    null,
  );

  const medicalRow = rows.find((r) => r.category === "medical")!;
  assert.ok(
    validatePauseApprovalInput({
      row: medicalRow,
      approvedDays: 18,
      policy: DEFAULT_PAUSE_POLICY,
      allowCapOverride: false,
      overrideReason: "",
    }),
  );
  assert.equal(
    validatePauseApprovalInput({
      row: medicalRow,
      approvedDays: 18,
      policy: DEFAULT_PAUSE_POLICY,
      allowCapOverride: true,
      overrideReason: "Verified hospital admission certificate",
    }),
    null,
  );

  assert.ok(validatePauseCreationInput({ accountId: "", days: 7, category: "vacation", note: "" }));
  assert.ok(validatePauseCreationInput({ accountId: "acc-1", days: 45, category: "vacation", note: "" }));
  assert.equal(validatePauseCreationInput({ accountId: "acc-1", days: 7, category: "vacation", note: "Holiday" }), null);

  assert.ok(validatePauseExtensionInput({ extraDays: 20, reason: "Too long" }));
  assert.ok(validatePauseExtensionInput({ extraDays: 3, reason: "no" }));
  assert.equal(validatePauseExtensionInput({ extraDays: 3, reason: "Updated medical clearance" }), null);

  assert.ok(validatePauseRejectionInput("no"));
  assert.equal(validatePauseRejectionInput("Open positions must be closed first."), null);
});
