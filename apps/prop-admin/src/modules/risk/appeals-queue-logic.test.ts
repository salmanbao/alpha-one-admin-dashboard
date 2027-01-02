import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Appeal } from "@/lib/appeals-store";
import type { TradingAccount } from "@/lib/platform/mock-data";
import {
  DEFAULT_APPEAL_SLA_POLICY,
  buildAppealsCsvRows,
  enrichAppealsQueue,
  filterAndSortAppeals,
  mapAccountPhaseForIntervention,
  validateInternalNote,
  validateVerdictReason,
} from "./appeals-queue-logic";

const NOW = Date.UTC(2026, 4, 20, 12, 0, 0);

const ACCOUNTS: TradingAccount[] = [
  {
    id: "acc-1",
    tenantId: "t1",
    traderId: "tr-1",
    traderName: "Elena Vance",
    login: "MT5-1001",
    platform: "MT5",
    type: "funded",
    phase: "funded",
    balance: 100000,
    equity: 94950,
    leverage: "1:100",
    currency: "USD",
    status: "breached",
    createdAt: "2026-01-01T00:00:00.000Z",
  },
];

const APPEALS: Appeal[] = [
  {
    id: "AP-1",
    traderId: "tr-1",
    accountId: "acc-1",
    kind: "outage-claim",
    status: "open",
    openedAt: new Date(NOW - 30 * 3_600_000).toISOString(), // 30h old -> SLA overdue!
    evidence: {
      ruleId: "daily-loss",
      threshold: 5,
      observed: 5.1,
      tradeRefs: ["T1"],
      breachSnapshot: {
        triggerTickPrice: 2345.2,
        equityAtBreach: 94950,
        drawdownFloor: 95000,
        symbol: "XAUUSD",
        bridgeLatencyMs: 340, // > 200ms -> likely_bridge_fault
        slippagePips: 3.1,
        openPositionsAtLiquidation: [],
        tickSeries: [],
        traderClaimNotes: "Freeze during London open",
        traderAttachments: [],
      },
    },
  },
  {
    id: "AP-2",
    traderId: "tr-1",
    accountId: "acc-1",
    kind: "breach-dispute",
    status: "accepted",
    openedAt: new Date(NOW - 10 * 3_600_000).toISOString(),
    decidedAt: new Date(NOW - 2 * 3_600_000).toISOString(),
    verdictReason: "[Courtesy Reset Granted] Minor first-time breach.",
    evidence: {
      ruleId: "daily-loss",
      tradeRefs: [],
      breachSnapshot: {
        triggerTickPrice: 1.08,
        equityAtBreach: 94940,
        drawdownFloor: 95000, // delta $60 <= $100 -> borderline_micro_breach
        symbol: "EURUSD",
        bridgeLatencyMs: 42,
        slippagePips: 0.4,
        openPositionsAtLiquidation: [],
        tickSeries: [],
        traderClaimNotes: "Tiny overshoot",
        traderAttachments: [],
      },
    },
  },
  {
    id: "AP-3",
    traderId: "tr-2",
    accountId: "acc-2",
    kind: "breach-dispute",
    status: "rejected",
    openedAt: new Date(NOW - 5 * 3_600_000).toISOString(),
    decidedAt: new Date(NOW - 1 * 3_600_000).toISOString(),
    verdictReason: "Normal execution; clear trader sizing error.",
    evidence: {
      ruleId: "max-dd",
      tradeRefs: [],
      breachSnapshot: {
        triggerTickPrice: 18500,
        equityAtBreach: 89200,
        drawdownFloor: 90000, // delta $800 > $100 -> clear_trader_breach
        symbol: "NAS100",
        bridgeLatencyMs: 38,
        slippagePips: 0.6,
        openPositionsAtLiquidation: [],
        tickSeries: [],
        traderClaimNotes: "Disagree with breach",
        traderAttachments: [],
      },
    },
  },
];

describe("appeals-queue-logic", () => {
  it("computes SLA overdue, forensic attribution, repeat appellant history, and reversal rate", () => {
    const report = enrichAppealsQueue({
      appeals: APPEALS,
      accounts: ACCOUNTS,
      overridesByAppealId: {
        "AP-1": { underReview: true, assignee: "Sarah Chen" },
      },
      policy: DEFAULT_APPEAL_SLA_POLICY,
      referenceNowMs: NOW,
    });

    assert.equal(report.totalAppeals, 3);
    assert.equal(report.openCount, 1);
    assert.equal(report.underReviewCount, 1);
    assert.equal(report.overdueSlaCount, 1);
    assert.equal(report.likelyBridgeFaultCount, 1);
    assert.equal(report.reversedCount, 1);
    assert.equal(report.upheldCount, 1);
    assert.equal(report.reversalRatePct, 50);

    const ap1 = report.records.find((r) => r.appeal.id === "AP-1");
    const ap2 = report.records.find((r) => r.appeal.id === "AP-2");
    const ap3 = report.records.find((r) => r.appeal.id === "AP-3");

    assert.equal(ap1?.effectiveStatus, "under-review");
    assert.equal(ap1?.slaStatus, "overdue");
    assert.equal(ap1?.attribution, "likely_bridge_fault");
    assert.equal(ap1?.recommendedVerdict, "reverse");
    assert.equal(ap1?.assignee, "Sarah Chen");
    assert.equal(ap1?.traderTotalAppealsCount, 2);
    assert.equal(ap1?.traderPriorCourtesyResetsCount, 1);
    assert.equal(ap1?.accountLogin, "MT5-1001");

    assert.equal(ap2?.attribution, "borderline_micro_breach");
    assert.equal(ap2?.breachDeltaUsd, 60);
    assert.equal(ap2?.recommendedVerdict, "courtesy-reset");

    assert.equal(ap3?.attribution, "clear_trader_breach");
    assert.equal(ap3?.recommendedVerdict, "uphold");
  });

  it("filters, sorts, validates reasons/notes, maps intervention phase, and exports CSV", () => {
    const report = enrichAppealsQueue({
      appeals: APPEALS,
      accounts: ACCOUNTS,
      overridesByAppealId: {},
      policy: DEFAULT_APPEAL_SLA_POLICY,
      referenceNowMs: NOW,
    });

    const overdueBridge = filterAndSortAppeals(report.records, {
      statusTab: "open",
      search: "xau",
      kind: "outage-claim",
      attribution: "likely_bridge_fault",
      slaOnlyOverdue: true,
      sortKey: "latency_desc",
    });
    assert.equal(overdueBridge.length, 1);
    assert.equal(overdueBridge[0].appeal.id, "AP-1");

    assert.ok(validateVerdictReason("short") !== null);
    assert.equal(validateVerdictReason("Verified LD4 latency spike"), null);
    assert.ok(validateInternalNote("hi") !== null);
    assert.equal(validateInternalNote("Checked LP quote feed"), null);

    assert.equal(mapAccountPhaseForIntervention("funded"), "Funded");
    assert.equal(mapAccountPhaseForIntervention("phase-2"), "Phase 2");
    assert.equal(mapAccountPhaseForIntervention("phase-1"), "Phase 1");

    const csv = buildAppealsCsvRows(overdueBridge);
    assert.equal(csv.length, 1);
    assert.equal(csv[0].Attribution, "likely_bridge_fault");
    assert.equal(csv[0].SlaStatus, "overdue");
  });
});
