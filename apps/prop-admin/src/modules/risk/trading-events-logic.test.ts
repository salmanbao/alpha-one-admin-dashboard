import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getTradingEventRules, type TradingAccount } from "../../lib/platform/mock-data";
import {
  buildRulesCsvRows,
  buildTenantViolations,
  buildViolationsCsvRows,
  computeTradingEventsSummary,
  hydrateBaseRules,
  mergeEventRules,
  simulateTradeAgainstRules,
  validateDispositionReason,
  validateEventRule,
} from "./trading-events-logic";

function makeAccount(id: string, traderId: string, phase: TradingAccount["phase"]): TradingAccount {
  return {
    id,
    tenantId: "tenant-alpha",
    traderId,
    traderName: `Trader ${id}`,
    login: `MT5-${id}`,
    platform: "MT5",
    type: phase === "funded" ? "funded" : "challenge",
    phase,
    balance: 100_000,
    equity: 100_000,
    leverage: "1:100",
    currency: "USD",
    status: "active",
    createdAt: "2026-10-01T00:00:00.000Z",
  };
}

describe("trading-events-logic", () => {
  it("hydrates all 5 categories including tick-scalping and merges overrides/custom/deletions", () => {
    const base = hydrateBaseRules(getTradingEventRules());
    assert.ok(base.some((r) => r.type === "tick-scalping"));
    assert.ok(base.some((r) => r.type === "news"));
    assert.ok(base.some((r) => r.type === "copy"));
    assert.ok(base.some((r) => r.type === "inverse"));
    assert.ok(base.some((r) => r.type === "weekend"));

    const merged = mergeEventRules(
      base,
      { "te-1": { active: false } },
      [
        {
          id: "custom-1",
          type: "tick-scalping",
          name: "Custom Scalp Rule",
          description: "Test",
          symbol: "XAUUSD",
          severity: "critical",
          enforcement: "hard_breach",
          phaseScope: "funded-only",
          strikeThreshold: 1,
          exemptAddonHolders: false,
          thresholdValue: 5,
          thresholdUnit: "sec-hold",
          active: true,
          isCustom: true,
        },
      ],
      ["te-2"],
    );

    assert.equal(merged.find((r) => r.id === "te-1")?.active, false);
    assert.equal(merged.find((r) => r.id === "te-2"), undefined);
    assert.ok(merged.some((r) => r.id === "custom-1" && r.isCustom));
  });

  it("simulates news deduction, add-on exemption, phase scoping, strike escalation, and tick-scalping", () => {
    const rules = hydrateBaseRules(getTradingEventRules());

    // 1. News window soft deduction on 1st offense (priorStrikes=0, strikeThreshold=2)
    const soft = simulateTradeAgainstRules(rules, {
      category: "news",
      symbol: "XAUUSD",
      phase: "funded",
      observedValue: 1,
      profitUsd: 1_500,
      priorStrikes: 0,
      hasAddonExemption: false,
    });
    assert.equal(soft.triggered, true);
    assert.equal(soft.verdict, "soft_deduct");
    assert.equal(soft.deductedUsd, 1_500);

    // 2. Add-on exemption bypasses news rule
    const exempt = simulateTradeAgainstRules(rules, {
      category: "news",
      symbol: "XAUUSD",
      phase: "funded",
      observedValue: 1,
      profitUsd: 1_500,
      priorStrikes: 0,
      hasAddonExemption: true,
    });
    assert.equal(exempt.triggered, false);
    assert.equal(exempt.verdict, "pass");

    // 3. Repeat strike escalates soft_deduct -> hard_breach
    const escalated = simulateTradeAgainstRules(rules, {
      category: "news",
      symbol: "XAUUSD",
      phase: "funded",
      observedValue: 1,
      profitUsd: 1_500,
      priorStrikes: 1,
      hasAddonExemption: false,
    });
    assert.equal(escalated.verdict, "hard_breach");
    assert.equal(escalated.deductedUsd, 0);

    // 4. Funded-only rule does not trigger on phase-1 account
    const evalPhase = simulateTradeAgainstRules(rules, {
      category: "news",
      symbol: "XAUUSD",
      phase: "phase-1",
      observedValue: 1,
      profitUsd: 500,
      priorStrikes: 0,
      hasAddonExemption: false,
    });
    assert.equal(evalPhase.verdict, "pass");

    // 5. Tick-scalping rule triggers when hold <= 3s
    const scalp = simulateTradeAgainstRules(rules, {
      category: "tick-scalping",
      symbol: "EURUSD",
      phase: "funded",
      observedValue: 1.5,
      profitUsd: 800,
      priorStrikes: 0,
      hasAddonExemption: false,
    });
    assert.equal(scalp.triggered, true);
    assert.equal(scalp.verdict, "soft_deduct");
  });

  it("binds violations to real tenant accounts, merges dispositions, summarizes, and validates", () => {
    const accounts = [
      makeAccount("101", "t-1", "funded"),
      makeAccount("102", "t-2", "funded"),
      makeAccount("103", "t-3", "phase-1"),
    ];
    const violations = buildTenantViolations(accounts, {
      "NV-401": {
        status: "profit_deducted",
        note: "Confirmed NFP execution inside window",
        actor: "sarah",
        atIso: "2026-12-20T00:00:00.000Z",
        escalatedCaseId: "RC-9001",
      },
    });
    assert.equal(violations.length, 6);
    assert.equal(violations[0].accountId, "101");
    assert.equal(violations[0].status, "profit_deducted");
    assert.equal(violations[0].escalatedCaseId, "RC-9001");

    const rules = hydrateBaseRules(getTradingEventRules());
    const summary = computeTradingEventsSummary(rules, violations);
    assert.equal(summary.totalDeductedUsd, 1_840);
    assert.equal(summary.pendingViolations, 5);

    assert.ok(validateEventRule({ name: "x", symbol: "All", thresholdValue: 1, strikeThreshold: 1 }) !== null);
    assert.equal(validateEventRule({ name: "Valid Rule", symbol: "All", thresholdValue: 2, strikeThreshold: 2 }), null);
    assert.ok(validateDispositionReason("no") !== null);
    assert.equal(validateDispositionReason("Verified tick logs inside window"), null);

    assert.equal(buildRulesCsvRows(rules).length, rules.length);
    assert.equal(buildViolationsCsvRows(violations).length, 6);
  });
});
