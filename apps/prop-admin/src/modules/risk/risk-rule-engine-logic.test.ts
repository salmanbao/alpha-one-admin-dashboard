import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { TradingAccount } from "@/lib/platform/mock-data";
import type { RiskAlert, RiskRule } from "@/lib/risk-rules-store";
import {
  buildConsistencyQueue,
  buildRulesCsvRows,
  detectRuleConflicts,
  encodeRuleMeta,
  filterAlerts,
  filterRules,
  parseRuleMeta,
  runDryRunScenario,
  simulatePortfolioBlastRadius,
  validateRuleFormInput,
} from "./risk-rule-engine-logic";

const SAMPLE_RULES: RiskRule[] = [
  {
    id: "r1",
    name: "Daily Loss Warning",
    metric: "daily-loss",
    operator: ">=",
    threshold: 80,
    severity: "warn",
    action: "notify-trader",
    enabled: true,
    notes: encodeRuleMeta({
      scopeProgram: "All Programs",
      scopePhase: "All Phases",
      detectorProfile: "standard",
      cleanNotes: "Warn at 80% daily limit",
    }),
  },
  {
    id: "r2",
    name: "Daily Loss Hard Breach",
    metric: "daily-loss",
    operator: ">=",
    threshold: 75, // Intentionally inverted (< 80 warn!)
    severity: "hard-breach",
    action: "recommend-breach",
    enabled: true,
    notes: encodeRuleMeta({
      scopeProgram: "2-Step Standard",
      scopePhase: "Phase 1",
      detectorProfile: "standard",
      cleanNotes: "Bad threshold for test",
    }),
    ladder: {
      rungs: ["warn", "size-cap", "suspend", "breach"],
      resetAfterDays: 30,
    },
  },
  {
    id: "r3",
    name: "Funded Consistency Cap",
    metric: "consistency",
    operator: ">=",
    threshold: 35,
    severity: "soft-breach",
    action: "flag-account",
    enabled: true,
    notes: encodeRuleMeta({
      scopeProgram: "All Programs",
      scopePhase: "Funded",
      detectorProfile: "standard",
      cleanNotes: "Funded best-day limit",
    }),
  },
  {
    id: "r4",
    name: "Disabled News Rule",
    metric: "news-trading",
    operator: ">=",
    threshold: 1,
    severity: "warn",
    action: "notify-trader",
    enabled: false,
  },
];

const SAMPLE_ALERTS: RiskAlert[] = [
  {
    id: "a1",
    ruleId: "r4",
    ruleName: "Disabled News Rule",
    metric: "news-trading",
    operator: ">=",
    threshold: 1,
    value: 2,
    pct: 200,
    severity: "warn",
    action: "notify-trader",
    accountId: "acc-1",
    accountLogin: "MT5-1001",
    detail: "NFP news execution",
    at: "2026-05-10T12:30:00.000Z",
    status: "open",
  },
];

const SAMPLE_ACCOUNTS: TradingAccount[] = [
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
    equity: 96000,
    leverage: "1:100",
    currency: "USD",
    status: "active",
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "acc-2",
    tenantId: "t1",
    traderId: "tr-2",
    traderName: "Marcus Chen",
    login: "MT5-1002",
    platform: "MT5",
    type: "challenge",
    phase: "phase-1",
    balance: 50000,
    equity: 51500,
    leverage: "1:100",
    currency: "USD",
    status: "active",
    createdAt: "2026-01-05T00:00:00.000Z",
  },
];

describe("risk-rule-engine-logic", () => {
  it("round-trips encoded rule metadata cleanly", () => {
    const encoded = encodeRuleMeta({
      scopeProgram: "1-Step Express",
      scopePhase: "Funded",
      detectorProfile: "hft-scalping",
      cleanNotes: "Disallow sub-2s ticks",
    });
    const parsed = parseRuleMeta(encoded);
    assert.equal(parsed.scopeProgram, "1-Step Express");
    assert.equal(parsed.scopePhase, "Funded");
    assert.equal(parsed.detectorProfile, "hft-scalping");
    assert.equal(parsed.cleanNotes, "Disallow sub-2s ticks");
  });

  it("detects severity inversions, duplicates, and disabled rules with open alerts", () => {
    const issues = detectRuleConflicts(SAMPLE_RULES, SAMPLE_ALERTS);
    assert.ok(issues.some((i) => i.kind === "severity_inversion"));
    assert.ok(issues.some((i) => i.kind === "disabled_with_open_alerts"));

    const withDup: RiskRule[] = [
      ...SAMPLE_RULES,
      {
        ...SAMPLE_RULES[0],
        id: "r1-dup",
        name: "Daily Loss Warning Clone",
      },
    ];
    const dupIssues = detectRuleConflicts(withDup, SAMPLE_ALERTS);
    assert.ok(dupIssues.some((i) => i.kind === "duplicate_threshold"));
  });

  it("evaluates dry-run scenarios honoring scope and disabled state", () => {
    const p1Hits = runDryRunScenario(SAMPLE_RULES, {
      program: "2-Step Standard",
      phase: "Phase 1",
      dailyLossUsedPct: 82,
      totalDdUsedPct: 40,
      bestDayProfitSharePct: 50,
      weekendHoldCount: 0,
      newsTradeCount: 3, // r4 disabled -> should not fire
    });
    assert.equal(p1Hits.length, 2);
    assert.equal(p1Hits[0].severity, "hard-breach");
    assert.equal(p1Hits[0].hasLadder, true);
    assert.equal(p1Hits[1].ruleId, "r1");

    const fundedHits = runDryRunScenario(SAMPLE_RULES, {
      program: "2-Step Standard",
      phase: "Funded",
      dailyLossUsedPct: 76,
      totalDdUsedPct: 20,
      bestDayProfitSharePct: 42,
      weekendHoldCount: 0,
      newsTradeCount: 0,
    });
    assert.equal(fundedHits.length, 1);
    assert.equal(fundedHits[0].ruleId, "r3");
  });

  it("simulates live portfolio blast radius and hydrates consistency queue", () => {
    const blast = simulatePortfolioBlastRadius(SAMPLE_RULES, SAMPLE_ACCOUNTS);
    assert.equal(blast.totalAccountsEvaluated, 2);
    assert.equal(blast.byPhase.funded.evaluated, 1);
    assert.equal(blast.byPhase["phase-1"].evaluated, 1);

    const queue = buildConsistencyQueue(SAMPLE_ACCOUNTS, {
      "CON-acc-1": {
        status: "overridden",
        note: "4-eyes approved swing trade",
        actor: "Head of Risk",
        updatedAt: "2026-05-12T00:00:00.000Z",
      },
    });
    assert.equal(queue.length, 2);
    assert.equal(queue[0].accountId, "acc-1");
    assert.equal(queue[0].status, "overridden");
    assert.equal(queue[1].status, "flagged");
  });

  it("filters rules/alerts, validates form inputs, and generates CSV rows", () => {
    assert.equal(
      filterRules(SAMPLE_RULES, {
        search: "funded",
        metric: "consistency",
        severity: "soft-breach",
        phase: "Funded",
        status: "enabled",
      }).length,
      1,
    );
    assert.equal(
      filterAlerts(SAMPLE_ALERTS, {
        search: "nfp",
        status: "open",
        severity: "warn",
        metric: "news-trading",
      }).length,
      1,
    );

    assert.ok(
      validateRuleFormInput({
        name: "",
        threshold: "80",
        ladderEnabled: false,
        resetAfterDays: "30",
      }) !== null,
    );
    assert.ok(
      validateRuleFormInput({
        name: "Test",
        threshold: "80",
        ladderEnabled: true,
        resetAfterDays: "0",
      }) !== null,
    );
    assert.equal(
      validateRuleFormInput({
        name: "Test Rule",
        threshold: "80",
        ladderEnabled: true,
        resetAfterDays: "30",
      }),
      null,
    );

    const csv = buildRulesCsvRows(SAMPLE_RULES);
    assert.equal(csv.length, 4);
    assert.equal(csv[1].LadderResetDays, 30);
    assert.equal(csv[3].Enabled, "NO");
  });
});
