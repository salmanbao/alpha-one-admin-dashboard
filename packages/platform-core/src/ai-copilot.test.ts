import test from "node:test";
import assert from "node:assert/strict";
import {
  COPILOT_USER_STORIES,
  getCopilotHistorySnapshot,
  getCopilotModesForRole,
  getQuickActionsForMode,
  getUserStoriesForRole,
  planCopilotPrompt,
  recordCopilotRun,
  resetCopilotHistoryStore,
  setCopilotRunFeedback,
  togglePinnedCopilotPrompt,
} from "./ai-copilot";

test("each dashboard role has comprehensive distinct user stories covering its domain", () => {
  const expectedCounts = {
    platform_admin: 8,
    prop_admin: 8,
    trader: 20,
  } as const;

  for (const role of ["platform_admin", "prop_admin", "trader"] as const) {
    const stories = getUserStoriesForRole(role);
    assert.equal(
      stories.length,
      expectedCounts[role],
      `Expected ${expectedCounts[role]} user stories for ${role}`,
    );
    const intents = new Set(stories.map((s) => s.intentId));
    assert.equal(intents.size, expectedCounts[role], `Expected unique intentIds for ${role}`);
    const slashes = new Set(stories.map((s) => s.slashCommand));
    assert.equal(slashes.size, expectedCounts[role], `Expected unique slashCommands for ${role}`);
    const modes = getCopilotModesForRole(role);
    assert.equal(modes.length, 4, `Expected 4 modes for ${role}`);
    for (const m of modes) {
      const quick = getQuickActionsForMode(role, m.id);
      assert.equal(quick.length, 4, `Expected 4 quick actions for ${role}/${m.id}`);
    }
  }
  assert.equal(COPILOT_USER_STORIES.length, 36);
});

test("platform_admin prompt extracts kill-switch and cross-challenge parameters cleanly", () => {
  const arenaPlan = planCopilotPrompt(
    "platform_admin",
    "Enable Cross-Challenge Battle Arena for Beta Trading with $750 max wager",
  );
  assert.equal(arenaPlan.matched, true);
  assert.equal(arenaPlan.intentId, "platform_configure_arena_tenant");
  assert.equal(
    arenaPlan.parameters.find((p) => p.key === "tenantId")?.value,
    "tenant-beta",
  );
  assert.equal(
    arenaPlan.parameters.find((p) => p.key === "allowCrossChallenge")?.value,
    true,
  );
  const maxStakeParam = arenaPlan.parameters.find((p) => p.key === "maxStakeUsd");
  assert.equal(maxStakeParam?.value, 750);
  assert.ok((maxStakeParam?.presets?.length ?? 0) >= 3);

  const killPlan = planCopilotPrompt(
    "platform_admin",
    "Engage fleet kill switch for payouts due to bank outage",
  );
  assert.equal(killPlan.matched, true);
  assert.equal(killPlan.intentId, "platform_toggle_kill_switch");
  assert.equal(killPlan.requiresConfirmation, true);
  assert.equal(killPlan.parameters.find((p) => p.key === "moduleId")?.value, "payouts");
  assert.equal(killPlan.parameters.find((p) => p.key === "action")?.value, "engage");
});

test("prop_admin slash command and natural language extract Battle Arena & checkout params", () => {
  const duelPlan = planCopilotPrompt(
    "prop_admin",
    "/sponsor-duel $250 same-challenge duel 24h",
    { tenantId: "tenant-alpha", tenantName: "Alpha Capital" },
  );
  assert.equal(duelPlan.matched, true);
  assert.equal(duelPlan.intentId, "prop_launch_sponsored_duel");
  const stakeParam = duelPlan.parameters.find((p) => p.key === "stakeUsd");
  assert.equal(stakeParam?.value, 250);
  assert.ok((stakeParam?.presets?.length ?? 0) >= 3);
  assert.equal(
    duelPlan.parameters.find((p) => p.key === "compatibilityMode")?.value,
    "same_challenge",
  );
  assert.equal(duelPlan.parameters.find((p) => p.key === "durationId")?.value, "24h");

  const checkoutPlan = planCopilotPrompt(
    "prop_admin",
    "Disable Crypto checkout payment method",
  );
  assert.equal(checkoutPlan.matched, true);
  assert.equal(checkoutPlan.intentId, "prop_toggle_checkout_method");
  assert.equal(checkoutPlan.parameters.find((p) => p.key === "methodId")?.value, "crypto");
  assert.equal(checkoutPlan.parameters.find((p) => p.key === "enabled")?.value, false);
});

test("trader prompt parses lot sizing, battle duels, market analysis, news brief, and payout gating", () => {
  const sizePlan = planCopilotPrompt(
    "trader",
    "Calculate lot size for 1.5% risk on XAUUSD with 40 pip SL",
    { activeAccountId: "ACC-90210", activeAccountBalance: 200000 },
  );
  assert.equal(sizePlan.matched, true);
  assert.equal(sizePlan.intentId, "trader_calculate_lot_size");
  assert.equal(sizePlan.requiresConfirmation, false);
  assert.equal(sizePlan.parameters.find((p) => p.key === "symbol")?.value, "XAUUSD");
  const riskParam = sizePlan.parameters.find((p) => p.key === "riskPct");
  assert.equal(riskParam?.value, 1.5);
  assert.ok((riskParam?.presets?.length ?? 0) >= 3);
  assert.equal(sizePlan.parameters.find((p) => p.key === "stopLossPips")?.value, 40);
  assert.ok(sizePlan.sourcesChecked.length >= 2);
  assert.ok(sizePlan.followUpPrompts.length >= 2);

  const analyzePlan = planCopilotPrompt(
    "trader",
    "Analyze NAS100 1h setup and spread",
    { mode: "analyze", activeAccountId: "ACC-90210", selectedTimeframe: "1H" },
  );
  assert.equal(analyzePlan.matched, true);
  assert.equal(analyzePlan.intentId, "trader_market_analysis");
  assert.equal(analyzePlan.parameters.find((p) => p.key === "symbol")?.value, "NAS100");
  assert.equal(analyzePlan.parameters.find((p) => p.key === "timeframe")?.value, "1H");

  const newsPlan = planCopilotPrompt(
    "trader",
    "Check high-impact USD news windows",
    { mode: "briefing" },
  );
  assert.equal(newsPlan.matched, true);
  assert.equal(newsPlan.intentId, "trader_economic_calendar_brief");
  assert.equal(newsPlan.parameters.find((p) => p.key === "currency")?.value, "USD");

  const payoutPlan = planCopilotPrompt(
    "trader",
    "Withdraw $2,400 from my funded account",
  );
  assert.equal(payoutPlan.matched, true);
  assert.equal(payoutPlan.intentId, "trader_request_payout");
  assert.equal(payoutPlan.requiresConfirmation, true);
  assert.equal(payoutPlan.parameters.find((p) => p.key === "amountUsd")?.value, 2400);
});

test("all 20 trader task directory sample prompts and slash commands map without collisions", () => {
  const traderStories = getUserStoriesForRole("trader");
  assert.equal(traderStories.length, 20);
  for (const story of traderStories) {
    const fromSample = planCopilotPrompt("trader", story.samplePrompt);
    assert.equal(fromSample.matched, true, `Sample failed to match: ${story.id}`);
    assert.equal(
      fromSample.intentId,
      story.intentId,
      `Sample collided on ${story.id}: expected ${story.intentId}, got ${fromSample.intentId}`,
    );

    const fromSlash = planCopilotPrompt("trader", story.slashCommand);
    assert.equal(fromSlash.matched, true, `Slash failed to match: ${story.slashCommand}`);
    assert.equal(fromSlash.intentId, story.intentId);
  }

  const posPlan = planCopilotPrompt("trader", "Flatten and close all open positions now");
  assert.equal(posPlan.intentId, "trader_manage_open_positions");
  assert.equal(posPlan.parameters.find((p) => p.key === "action")?.value, "close_all");
  assert.equal(posPlan.requiresConfirmation, true);

  const simPlan = planCopilotPrompt("trader", "Simulate 60% win rate at 2.5R and 1.25% risk");
  assert.equal(simPlan.intentId, "trader_simulate_pass_odds");
  assert.equal(simPlan.parameters.find((p) => p.key === "winRatePct")?.value, 60);
  assert.equal(simPlan.parameters.find((p) => p.key === "rewardToRisk")?.value, 2.5);
  assert.equal(simPlan.parameters.find((p) => p.key === "riskPerTradePct")?.value, 1.25);

  const marketPlan = planCopilotPrompt("trader", "/marketplace $200K Prime on TradeLocker");
  assert.equal(marketPlan.intentId, "trader_marketplace_challenge");
  assert.equal(marketPlan.parameters.find((p) => p.key === "challengeId")?.value, "eval-2step-200k");
  assert.equal(marketPlan.parameters.find((p) => p.key === "platform")?.value, "TradeLocker");

  const secPlan = planCopilotPrompt("trader", "Create read-only API key for analytics and check KYC");
  assert.equal(secPlan.intentId, "trader_account_security_kyc");
  assert.equal(secPlan.parameters.find((p) => p.key === "action")?.value, "create_read_token");
});

test("ambiguous or empty prompts return disambiguation suggestions without failing", () => {
  const emptyPlan = planCopilotPrompt("trader", "   ");
  assert.equal(emptyPlan.matched, false);
  assert.equal(emptyPlan.intentId, "needs_clarification");
  assert.equal(emptyPlan.suggestions.length, 3);

  const vaguePlan = planCopilotPrompt("prop_admin", "foobar xyzzy qwerty");
  assert.equal(vaguePlan.matched, false);
  assert.equal(vaguePlan.suggestions.length, 3);
});

test("run history, pinned prompts, and feedback persist cleanly across mutations", () => {
  resetCopilotHistoryStore();
  const initialCount = getCopilotHistorySnapshot().runs.length;
  const run = recordCopilotRun({
    role: "trader",
    mode: "review",
    prompt: "Check drawdown headroom",
    intentId: "trader_diagnose_drawdown",
    title: "Diagnose Drawdown Headroom & Phase Target",
    status: "completed",
    impact: "read_only",
    resultHeadline: "$9,400 daily loss buffer remaining",
    resultDetail: "Account within safe risk band.",
  });
  assert.equal(getCopilotHistorySnapshot().runs.length, initialCount + 1);

  setCopilotRunFeedback(run.id, "up");
  const updated = getCopilotHistorySnapshot().runs.find((r) => r.id === run.id);
  assert.equal(updated?.feedback, "up");

  const firstPin = togglePinnedCopilotPrompt({
    role: "trader",
    label: "Daily Drawdown Check",
    prompt: "Check my remaining daily drawdown headroom and promotion progress",
  });
  assert.equal(firstPin.pinned, true);
  const secondPin = togglePinnedCopilotPrompt({
    role: "trader",
    label: "Daily Drawdown Check",
    prompt: "Check my remaining daily drawdown headroom and promotion progress",
  });
  assert.equal(secondPin.pinned, false);
});
