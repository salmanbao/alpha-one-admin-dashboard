import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCopilotContextFingerprint,
  formatCopilotCount,
  formatCopilotStatus,
} from "./ai-copilot-helpers";

test("formatCopilotCount handles singular, zero, and custom plural nouns", () => {
  assert.equal(formatCopilotCount(0, "position"), "0 positions");
  assert.equal(formatCopilotCount(1, "position"), "1 position");
  assert.equal(formatCopilotCount(4, "position"), "4 positions");
  assert.equal(formatCopilotCount(1, "alert"), "1 alert");
  assert.equal(formatCopilotCount(2, "policy", "policies"), "2 policies");
});

test("formatCopilotStatus turns raw enum strings into calm title-case labels", () => {
  assert.equal(formatCopilotStatus("approved"), "Approved");
  assert.equal(formatCopilotStatus("PENDING_REVIEW"), "Pending Review");
  assert.equal(formatCopilotStatus("phase_2"), "Phase 2");
  assert.equal(formatCopilotStatus("funded"), "Funded Live");
  assert.equal(formatCopilotStatus("high"), "High");
  assert.equal(formatCopilotStatus("custom_status"), "Custom Status");
  assert.equal(formatCopilotStatus(""), "Unknown");
});

test("buildCopilotContextFingerprint changes whenever account, market, or timeframe changes", () => {
  const base = buildCopilotContextFingerprint({
    tenantId: "t1",
    activeAccountId: "ACC-1",
    defaultSymbol: "XAUUSD",
    selectedTimeframe: "15M",
  });
  const diffAccount = buildCopilotContextFingerprint({
    tenantId: "t1",
    activeAccountId: "ACC-2",
    defaultSymbol: "XAUUSD",
    selectedTimeframe: "15M",
  });
  const diffSymbol = buildCopilotContextFingerprint({
    tenantId: "t1",
    activeAccountId: "ACC-1",
    defaultSymbol: "EURUSD",
    selectedTimeframe: "15M",
  });
  assert.notEqual(base, diffAccount);
  assert.notEqual(base, diffSymbol);
  assert.equal(
    base,
    buildCopilotContextFingerprint({
      tenantId: "t1",
      activeAccountId: "ACC-1",
      defaultSymbol: "XAUUSD",
      selectedTimeframe: "15M",
    }),
  );
});
