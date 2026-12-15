import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  computeBreachSummary,
  computeEvaluationProgressPct,
  computeSupportTicketStats,
  filterChallenges,
  filterPendingQueueCards,
} from "./prop-flow-helpers";

describe("prop-flow-helpers", () => {
  it("computes clamped evaluation progress and guards zero/negative targets", () => {
    assert.equal(computeEvaluationProgressPct(4, 8), 50);
    assert.equal(computeEvaluationProgressPct(12, 8), 100);
    assert.equal(computeEvaluationProgressPct(-3.2, 8), 0);
    assert.equal(computeEvaluationProgressPct(2.5, 0), 100);
    assert.equal(computeEvaluationProgressPct(0, 0), 0);
    assert.equal(computeEvaluationProgressPct(Number.NaN, 8), 0);
  });

  it("summarizes support tickets including active urgent/high count", () => {
    const stats = computeSupportTicketStats([
      { status: "open", priority: "urgent" },
      { status: "open", priority: "low" },
      { status: "pending", priority: "high" },
      { status: "closed", priority: "urgent" },
      { status: "closed", priority: "medium" },
    ]);

    assert.deepEqual(stats, {
      total: 5,
      open: 2,
      urgentHigh: 2,
      pending: 1,
      closed: 2,
    });
  });

  it("filters challenges by grouped status and free-text query", () => {
    const rows = [
      { id: "c1", traderName: "Elena Vance", accountId: "ACC-101", planName: "100K Pro", status: "in-progress" },
      { id: "c2", traderName: "Marcus Reed", accountId: "ACC-102", planName: "50K Swift", status: "funded" },
      { id: "c3", traderName: "Aria Chen", accountId: "ACC-103", planName: "200K Prime", status: "passed" },
      { id: "c4", traderName: "Liam Park", accountId: "ACC-104", planName: "25K Starter", status: "failed" },
    ];

    assert.deepEqual(
      filterChallenges(rows, "", "passed").map((r) => r.id),
      ["c2", "c3"],
    );
    assert.deepEqual(
      filterChallenges(rows, "acc-101", "in-progress").map((r) => r.id),
      ["c1"],
    );
    assert.deepEqual(
      filterChallenges(rows, "starter", "failed").map((r) => r.id),
      ["c4"],
    );
    assert.equal(filterChallenges(rows, "nonexistent", "all").length, 0);
  });

  it("computes breach summary across open, critical, warning, and resolved", () => {
    const summary = computeBreachSummary([
      { status: "open", severity: "critical" },
      { status: "escalated", severity: "high" },
      { status: "investigating", severity: "warning" },
      { status: "resolved", severity: "critical" },
      { status: "dismissed", severity: "low" },
    ]);

    assert.deepEqual(summary, {
      total: 5,
      open: 3,
      criticalOpen: 2,
      warningOpen: 1,
      resolved: 2,
    });
  });

  it("filters pending queue cards by actionable toggle and search query", () => {
    const cards = [
      { title: "Pending Payouts", subtitle: "Wire & crypto queue", count: 4 },
      { title: "KYC Queue", subtitle: "Identity checks", count: 0 },
      { title: "Open Breaches", subtitle: "Daily drawdown alerts", count: 2 },
    ];

    assert.deepEqual(
      filterPendingQueueCards(cards, true, "").map((c) => c.title),
      ["Pending Payouts", "Open Breaches"],
    );
    assert.deepEqual(
      filterPendingQueueCards(cards, false, "identity").map((c) => c.title),
      ["KYC Queue"],
    );
    assert.deepEqual(
      filterPendingQueueCards(cards, true, "drawdown").map((c) => c.title),
      ["Open Breaches"],
    );
  });
});
