import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildBreachesRegisterCsvRows,
  computeBreachesAnalytics,
  enrichBreaches,
  validateBreachDispositionRationale,
} from "./breaches-logic";
import type { Appeal } from "@/lib/appeals-store";
import type { Breach, TradingAccount } from "@/lib/platform/mock-data";
import type { RiskCase } from "./risk-case-store";

const REF_NOW = Date.parse("2026-12-20T12:00:00Z");

const ACCOUNTS: TradingAccount[] = [
  {
    id: "acc-1",
    tenantId: "t1",
    traderId: "tr-1",
    traderName: "Alice",
    login: "MT5-1001",
    platform: "MT5",
    type: "funded",
    phase: "funded",
    balance: 200_000,
    equity: 189_000,
    leverage: "1:100",
    currency: "USD",
    status: "breached",
    createdAt: "2026-10-01T00:00:00Z",
  },
  {
    id: "acc-2",
    tenantId: "t1",
    traderId: "tr-2",
    traderName: "Bob",
    login: "MT5-1002",
    platform: "MT5",
    type: "challenge",
    phase: "phase-1",
    balance: 100_000,
    equity: 95_000,
    leverage: "1:100",
    currency: "USD",
    status: "active",
    createdAt: "2026-11-01T00:00:00Z",
  },
];

const BREACHES: Breach[] = [
  {
    id: "br-1",
    tenantId: "t1",
    traderId: "tr-1",
    traderName: "Alice",
    accountId: "acc-1",
    type: "daily-drawdown",
    rule: "Daily DD 5%",
    triggeredAt: "2026-12-10T10:00:00Z", // 10d stale
    severity: "critical",
    status: "open",
  },
  {
    id: "br-2",
    tenantId: "t1",
    traderId: "tr-2",
    traderName: "Bob",
    accountId: "acc-2",
    type: "max-drawdown",
    rule: "Max DD 10%",
    triggeredAt: "2026-12-16T12:00:00Z", // 4d aging
    severity: "critical",
    status: "open",
  },
  {
    id: "br-3",
    tenantId: "t1",
    traderId: "tr-1",
    traderName: "Alice",
    accountId: "acc-1",
    type: "time-limit",
    rule: "30d window",
    triggeredAt: "2026-12-19T12:00:00Z", // fresh resolved
    severity: "warning",
    status: "resolved",
  },
];

const RISK_CASES: RiskCase[] = [
  {
    id: "RC-9001",
    severity: "critical",
    status: "escalated",
    traderId: "tr-1",
    traderName: "Alice",
    accountIds: ["acc-1"],
    signal: "daily-drawdown",
    signalDetail: "Daily DD 5% — escalated from breach [br-1]",
    currentExposure: 200_000,
    payoutHold: true,
    payoutHoldAmount: 5000,
    opened: "1d ago",
    age: "1d",
    assignedTo: "Sarah",
    evidence: [],
    notes: [],
  },
];

const APPEALS: Appeal[] = [
  {
    id: "AP-100",
    traderId: "tr-2",
    accountId: "acc-2",
    kind: "breach-dispute",
    status: "open",
    evidence: { tradeRefs: [] },
    openedAt: "2026-12-18T10:00:00Z",
  },
];

describe("breaches-logic", () => {
  it("enriches breaches with account phase, equity, risk case, appeal, SLA aging, and disposition", () => {
    const rows = enrichBreaches({
      breaches: BREACHES,
      accounts: ACCOUNTS,
      riskCases: RISK_CASES,
      appeals: APPEALS,
      dispositionsByBreachId: {
        "br-3": {
          code: "false_positive_reversed",
          rationale: "Verified bad LP tick on feed replay.",
          actor: "CRO",
          atIso: "2026-12-19T14:00:00Z",
        },
      },
      referenceNowMs: REF_NOW,
    });

    const b1 = rows.find((r) => r.breach.id === "br-1")!;
    assert.equal(b1.accountPhase, "funded");
    assert.equal(b1.accountLogin, "MT5-1001");
    assert.equal(b1.accountEquityUsd, 189_000);
    assert.equal(b1.slaState, "stale");
    assert.equal(b1.escalatedCaseId, "RC-9001");
    assert.equal(b1.linkedAppealId, null);

    const b2 = rows.find((r) => r.breach.id === "br-2")!;
    assert.equal(b2.accountPhase, "phase-1");
    assert.equal(b2.slaState, "aging");
    assert.equal(b2.escalatedCaseId, null);
    assert.equal(b2.linkedAppealId, "AP-100");
    assert.equal(b2.linkedAppealStatus, "open");

    const b3 = rows.find((r) => r.breach.id === "br-3")!;
    assert.equal(b3.disposition?.code, "false_positive_reversed");
  });

  it("computes breach analytics summary accurately", () => {
    const rows = enrichBreaches({
      breaches: BREACHES,
      accounts: ACCOUNTS,
      riskCases: RISK_CASES,
      appeals: APPEALS,
      dispositionsByBreachId: {
        "br-3": {
          code: "false_positive_reversed",
          rationale: "Bad tick reversed after replay.",
          actor: "CRO",
          atIso: "2026-12-19T14:00:00Z",
        },
      },
      referenceNowMs: REF_NOW,
    });
    const analytics = computeBreachesAnalytics(rows);

    assert.equal(analytics.total, 3);
    assert.equal(analytics.open, 2);
    assert.equal(analytics.criticalOpen, 2);
    assert.equal(analytics.unescalatedCriticalCount, 1);
    assert.equal(analytics.staleOpenCount, 1);
    assert.equal(analytics.fundedOpenCount, 1);
    assert.equal(analytics.evaluationOpenCount, 1);
    assert.equal(analytics.linkedOpenAppealsCount, 1);
    assert.equal(analytics.falsePositiveReversedCount, 1);
    assert.equal(analytics.byType.find((t) => t.type === "daily-drawdown")?.openCount, 1);
  });

  it("validates mandatory rationale and builds CSV export rows", () => {
    assert.ok(validateBreachDispositionRationale(""));
    assert.ok(validateBreachDispositionRationale("short"));
    assert.equal(
      validateBreachDispositionRationale("Confirmed breach against tick replay snapshot"),
      null,
    );

    const rows = enrichBreaches({
      breaches: BREACHES,
      accounts: ACCOUNTS,
      riskCases: RISK_CASES,
      appeals: APPEALS,
      dispositionsByBreachId: {},
      referenceNowMs: REF_NOW,
    });
    const csv = buildBreachesRegisterCsvRows(rows);
    assert.equal(csv.length, 3);
    assert.equal(csv[0].accountLogin, "MT5-1001");
    assert.equal(csv[0].escalatedCaseId, "RC-9001");
    assert.equal(csv[1].linkedAppealId, "AP-100");
  });
});
