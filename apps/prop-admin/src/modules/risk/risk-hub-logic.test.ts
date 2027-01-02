import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_RISK_HUB_EMERGENCY,
  buildRiskHubBriefCsvRows,
  computeRiskHubPosture,
  getRecommendedArchetypeViewIds,
  validateEmergencyRationale,
} from "./risk-hub-logic";
import type { FirmExposureStore } from "@/lib/exposure-store";
import type { Breach } from "@/lib/platform/mock-data";
import type { AmlAlert } from "./aml-store";
import type { RiskCase } from "./risk-case-store";

const EMPTY_EXPOSURE: FirmExposureStore = {
  positions: [],
  symbolExposures: [
    {
      symbol: "EURUSD",
      netNotional: 120000,
      grossNotional: 200000,
      positionCount: 4,
      longCount: 3,
      shortCount: 1,
      direction: "bullish",
      topAccounts: [],
    },
    {
      symbol: "XAUUSD",
      netNotional: -50000,
      grossNotional: 100000,
      positionCount: 2,
      longCount: 1,
      shortCount: 1,
      direction: "bearish",
      topAccounts: [],
    },
  ],
  hedgedPairs: [
    {
      accountAId: "acct-1",
      accountALogin: "TS-001",
      accountBId: "acct-2",
      accountBLogin: "TS-002",
      symbol: "EURUSD",
      sideA: "long",
      sideB: "short",
      sizeA: 5,
      sizeB: 5,
      tolerance: 0,
    },
  ],
  programLiabilities: [],
  totalGrossNotional: 300000,
  totalNetNotional: 70000,
  lastUpdated: 0,
  includesSimulatedAccounts: true,
};

const SAMPLE_BREACH: Breach = {
  id: "br-1",
  tenantId: "tenant-alpha",
  traderId: "tr-1",
  traderName: "Alice Trader",
  accountId: "acct-10",
  type: "daily-drawdown",
  rule: "Daily DD 5%",
  triggeredAt: "2027-01-01T10:00:00.000Z",
  severity: "critical",
  status: "open",
};

const SAMPLE_AML: AmlAlert = {
  id: "aml-1",
  traderId: "tr-2",
  traderName: "Bob Risk",
  email: "bob@example.com",
  typology: "Sanctions/PEP hit",
  amount: 15000,
  currency: "USD",
  risk: "critical",
  status: "escalated",
  openedAt: "2027-01-01T08:00:00.000Z",
  slaDue: "2027-01-02T08:00:00.000Z",
  payoutHold: true,
};

const SAMPLE_CASE: RiskCase = {
  id: "RC-1001",
  severity: "high",
  status: "open",
  traderId: "tr-3",
  traderName: "Carol Flow",
  accountIds: ["acct-3"],
  signal: "Copy-trading cluster",
  signalDetail: "Matched entries within 150ms",
  currentExposure: 50000,
  payoutHold: true,
  payoutHoldAmount: 4200,
  opened: "1h ago",
  age: "1h",
  assignedTo: "Unassigned",
  evidence: [],
  notes: [],
};

describe("risk-hub-logic", () => {
  it("reports normal posture when all queues are clear and no emergency overrides exist", () => {
    const posture = computeRiskHubPosture({
      openBreaches: [],
      riskCases: [],
      pendingAppealsCount: 0,
      openAmlAlerts: [],
      openClustersCount: 0,
      pendingPayoutsCount: 0,
      exposure: {
        ...EMPTY_EXPOSURE,
        hedgedPairs: [],
        symbolExposures: [],
        totalGrossNotional: 0,
        totalNetNotional: 0,
      },
      emergency: DEFAULT_RISK_HUB_EMERGENCY,
    });
    assert.equal(posture.score, 0);
    assert.equal(posture.level, "normal");
    assert.equal(posture.hasActiveEmergency, false);
    assert.equal(posture.urgentAlerts.length, 0);
    assert.equal(posture.payoutHoldExposureUsd, 0);
  });

  it("escalates posture score, desk badges, payout hold exposure, and urgent alert ranking", () => {
    const posture = computeRiskHubPosture({
      openBreaches: [SAMPLE_BREACH],
      riskCases: [SAMPLE_CASE],
      pendingAppealsCount: 2,
      openAmlAlerts: [SAMPLE_AML],
      openClustersCount: 1,
      pendingPayoutsCount: 6,
      exposure: EMPTY_EXPOSURE,
      emergency: {
        ...DEFAULT_RISK_HUB_EMERGENCY,
        dealingMode: "a_book_hedge",
        newsEmbargoLock: true,
        payoutAutoHold: true,
      },
    });
    assert.equal(posture.level, "critical");
    assert.ok(posture.score >= 65);
    assert.equal(posture.hasActiveEmergency, true);
    assert.equal(posture.payoutHoldExposureUsd, 19200);
    assert.equal(posture.hedgedPairsCount, 1);
    assert.equal(posture.topSymbol, "EURUSD");
    assert.equal(posture.topSymbolConcentrationPct, 66.7);
    assert.equal(posture.deskBadges["breaches"]?.count, 1);
    assert.equal(posture.deskBadges["aml-alerts"]?.tone, "danger");
    assert.equal(posture.deskBadges["inverse-trading-events"]?.count, 1);
    assert.equal(posture.deskBadges["news-embargo-control"]?.label, "Locked");
    assert.equal(posture.urgentAlerts[0]?.kind, "breach");
    assert.equal(posture.urgentAlerts[1]?.kind, "aml");
  });

  it("returns firm-type archetype recommendations", () => {
    assert.ok(getRecommendedArchetypeViewIds("futures").includes("futures-risk-flatten"));
    assert.ok(getRecommendedArchetypeViewIds("equities_options").includes("options-risk-guard"));
    assert.ok(getRecommendedArchetypeViewIds("crypto").includes("crypto-funding-wash-audit"));
    assert.ok(getRecommendedArchetypeViewIds("fx_cfd").includes("news-embargo-control"));
  });

  it("validates mandatory emergency override rationale", () => {
    assert.ok(validateEmergencyRationale(""));
    assert.ok(validateEmergencyRationale("short"));
    assert.equal(validateEmergencyRationale("NFP volatility spike hedge engaged"), null);
  });

  it("builds CSV brief rows containing posture, emergency controls, symbols, and urgent alerts", () => {
    const posture = computeRiskHubPosture({
      openBreaches: [SAMPLE_BREACH],
      riskCases: [SAMPLE_CASE],
      pendingAppealsCount: 0,
      openAmlAlerts: [SAMPLE_AML],
      openClustersCount: 0,
      pendingPayoutsCount: 0,
      exposure: EMPTY_EXPOSURE,
      emergency: DEFAULT_RISK_HUB_EMERGENCY,
    });
    const rows = buildRiskHubBriefCsvRows(posture, EMPTY_EXPOSURE, DEFAULT_RISK_HUB_EMERGENCY);
    const sections = new Set(rows.map((r) => r.section));
    assert.ok(sections.has("Posture Summary"));
    assert.ok(sections.has("Emergency Controls"));
    assert.ok(sections.has("Book Exposure"));
    assert.ok(sections.has("Symbol Exposure"));
    assert.ok(sections.has("Urgent Triage"));
  });
});
