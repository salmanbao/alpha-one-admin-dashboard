import test from "node:test";
import assert from "node:assert/strict";
import {
  COPILOT_USER_STORIES,
  applyMentionSelection,
  detectPromptCommandTrigger,
  filterMentionCommands,
  findMatchedMentionInPrompt,
  formatStoryMentionHandle,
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
    platform_admin: 31,
    prop_admin: 24,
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
  assert.equal(COPILOT_USER_STORIES.length, 75);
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

test("all 31 platform_admin task directory sample prompts and slash commands map without collisions", () => {
  const platformStories = getUserStoriesForRole("platform_admin");
  assert.equal(platformStories.length, 31);
  for (const story of platformStories) {
    const fromSample = planCopilotPrompt("platform_admin", story.samplePrompt);
    assert.equal(fromSample.matched, true, `Sample failed to match: ${story.id}`);
    assert.equal(
      fromSample.intentId,
      story.intentId,
      `Sample collided on ${story.id}: expected ${story.intentId}, got ${fromSample.intentId}`,
    );

    const fromSlash = planCopilotPrompt("platform_admin", story.slashCommand);
    assert.equal(fromSlash.matched, true, `Slash failed to match: ${story.slashCommand}`);
    assert.equal(fromSlash.intentId, story.intentId);
  }

  const incidentPlan = planCopilotPrompt(
    "platform_admin",
    "Acknowledge metaapi provider correlation and escalate INC-001",
  );
  assert.equal(incidentPlan.intentId, "platform_triage_incidents");
  assert.equal(incidentPlan.parameters.find((p) => p.key === "providerId")?.value, "metaapi");
  assert.equal(incidentPlan.parameters.find((p) => p.key === "incidentId")?.value, "INC-001");

  const jobsPlan = planCopilotPrompt("platform_admin", "/jobs retry sync-accounts");
  assert.equal(jobsPlan.intentId, "platform_manage_jobs");
  assert.equal(jobsPlan.parameters.find((p) => p.key === "action")?.value, "retry_failed");
  assert.equal(jobsPlan.parameters.find((p) => p.key === "jobId")?.value, "sync-accounts");

  const drPlan = planCopilotPrompt("platform_admin", "Start an isolated DR restore drill");
  assert.equal(drPlan.intentId, "platform_backups_dr");
  assert.equal(drPlan.requiresConfirmation, true);
  assert.equal(drPlan.parameters.find((p) => p.key === "action")?.value, "drill");

  const flagPlan = planCopilotPrompt(
    "platform_admin",
    "Advance ai-insights feature flag rollout to 100%",
  );
  assert.equal(flagPlan.intentId, "platform_manage_feature_flags");
  assert.equal(flagPlan.parameters.find((p) => p.key === "flagId")?.value, "ai-insights-beta");
  assert.equal(flagPlan.parameters.find((p) => p.key === "action")?.value, "advance_100");

  const fleetRiskPlan = planCopilotPrompt(
    "platform_admin",
    "Set Beta Trading risk tier to Conservative with 1:50 max leverage",
  );
  assert.equal(fleetRiskPlan.intentId, "platform_fleet_risk_exposure");
  assert.equal(fleetRiskPlan.parameters.find((p) => p.key === "action")?.value, "update_risk");
  assert.equal(fleetRiskPlan.parameters.find((p) => p.key === "tenantId")?.value, "tenant-beta");
  assert.equal(fleetRiskPlan.parameters.find((p) => p.key === "riskTier")?.value, "Conservative");
  assert.equal(fleetRiskPlan.parameters.find((p) => p.key === "maxLeverage")?.value, 50);

  const enginePlan = planCopilotPrompt(
    "platform_admin",
    "Tune risk engine thresholds to 75% near-miss and 88% critical",
  );
  assert.equal(enginePlan.intentId, "platform_manage_risk_engine");
  assert.equal(enginePlan.parameters.find((p) => p.key === "action")?.value, "tune_thresholds");
  assert.equal(enginePlan.parameters.find((p) => p.key === "nearMissPct")?.value, 75);
  assert.equal(enginePlan.parameters.find((p) => p.key === "criticalDdPct")?.value, 88);

  const payoutOpsPlan = planCopilotPrompt("platform_admin", "/payout-ops retry failed");
  assert.equal(payoutOpsPlan.intentId, "platform_intervene_payout");
  assert.equal(payoutOpsPlan.requiresConfirmation, true);
  assert.equal(payoutOpsPlan.parameters.find((p) => p.key === "action")?.value, "retry_failed");

  const billingPlan = planCopilotPrompt("platform_admin", "/billing escalate dunning Gamma Futures");
  assert.equal(billingPlan.intentId, "platform_billing_dunning");
  assert.equal(billingPlan.parameters.find((p) => p.key === "action")?.value, "escalate_dunning");
  assert.equal(billingPlan.parameters.find((p) => p.key === "tenantId")?.value, "tenant-gamma");

  const lifecyclePlan = planCopilotPrompt("platform_admin", "Suspend tenant Beta Trading");
  assert.equal(lifecyclePlan.intentId, "platform_tenant_lifecycle_action");
  assert.equal(lifecyclePlan.requiresConfirmation, true);
  assert.equal(lifecyclePlan.parameters.find((p) => p.key === "action")?.value, "suspend");
  assert.equal(lifecyclePlan.parameters.find((p) => p.key === "tenantId")?.value, "tenant-beta");

  const sagaPlan = planCopilotPrompt("platform_admin", "/provisioning resume blocked DNS step");
  assert.equal(sagaPlan.intentId, "platform_manage_provisioning_saga");
  assert.equal(sagaPlan.parameters.find((p) => p.key === "action")?.value, "resume_blocked");

  const secPlan = planCopilotPrompt(
    "platform_admin",
    "Start 15m read-only View-As session for Alpha Capital",
  );
  assert.equal(secPlan.intentId, "platform_security_sessions_impersonation");
  assert.equal(secPlan.requiresConfirmation, true);
  assert.equal(secPlan.parameters.find((p) => p.key === "action")?.value, "start_view_as");

  const approvePlan = planCopilotPrompt("platform_admin", "/approve reject next");
  assert.equal(approvePlan.intentId, "platform_decide_approval");
  assert.equal(approvePlan.requiresConfirmation, true);
  assert.equal(approvePlan.parameters.find((p) => p.key === "action")?.value, "reject");

  const webhookPlan = planCopilotPrompt("platform_admin", "/developer retry failing webhook wh-005");
  assert.equal(webhookPlan.intentId, "platform_manage_webhooks_apikeys");
  assert.equal(webhookPlan.parameters.find((p) => p.key === "action")?.value, "retry_failing");
  assert.equal(webhookPlan.parameters.find((p) => p.key === "webhookId")?.value, "wh-005");

  const announcePlan = planCopilotPrompt(
    "platform_admin",
    "Publish warning maintenance announcement to All tenants",
  );
  assert.equal(announcePlan.intentId, "platform_broadcast_announcement");
  assert.equal(announcePlan.parameters.find((p) => p.key === "action")?.value, "publish");
  assert.equal(announcePlan.parameters.find((p) => p.key === "severity")?.value, "warning");

  const quotaPlan = planCopilotPrompt(
    "platform_admin",
    "Generate GDPR compliance report for platform audit",
  );
  assert.equal(quotaPlan.intentId, "platform_ai_quota_compliance");
  assert.equal(quotaPlan.parameters.find((p) => p.key === "action")?.value, "generate_compliance_report");
  assert.equal(quotaPlan.parameters.find((p) => p.key === "reportType")?.value, "gdpr");

  const providerPlan = planCopilotPrompt(
    "platform_admin",
    "Release Gamma Futures from messaging provider pool quarantine",
  );
  assert.equal(providerPlan.intentId, "platform_manage_marketplace_providers");
  assert.equal(providerPlan.parameters.find((p) => p.key === "action")?.value, "release_quarantine");
  assert.equal(providerPlan.parameters.find((p) => p.key === "tenantId")?.value, "tenant-gamma");

  // External Integrations (290+ providers) Copilot tests
  const sendgridPlan = planCopilotPrompt(
    "platform_admin",
    "Configure SendGrid for Alpha Capital with sender noreply@alphacapital.io and api key SG.TestDemoKey9988ZZ42",
  );
  assert.equal(sendgridPlan.matched, true);
  assert.equal(sendgridPlan.intentId, "platform_configure_tenant_integration");
  assert.equal(sendgridPlan.parameters.find((p) => p.key === "providerId")?.value, "sendgrid");
  assert.equal(sendgridPlan.parameters.find((p) => p.key === "tenantId")?.value, "tenant-alpha");
  assert.equal(sendgridPlan.parameters.find((p) => p.key === "apiKey")?.type, "secret");
  assert.equal(sendgridPlan.parameters.find((p) => p.key === "apiKey")?.value, "SG.TestDemoKey9988ZZ42");
  assert.equal(
    sendgridPlan.parameters.find((p) => p.key === "primaryConfigValue")?.value,
    "noreply@alphacapital.io",
  );
  assert.equal(sendgridPlan.rawPrompt.includes("SG.TestDemoKey9988ZZ42"), false);
  assert.equal(sendgridPlan.rawPrompt.includes("ZZ42"), true);
  resetCopilotHistoryStore();
  const redactedRun = recordCopilotRun({
    role: "platform_admin",
    mode: "chat",
    prompt: "Configure SendGrid with api key SG.TestDemoKey9988ZZ42",
    intentId: "platform_configure_tenant_integration",
    title: "Configure External Integration for a Tenant",
    status: "completed",
    impact: "operational",
    resultHeadline: "Connected SendGrid",
    resultDetail: "Stored fingerprint only.",
  });
  assert.equal(redactedRun.prompt.includes("SG.TestDemoKey9988ZZ42"), false);
  assert.equal(redactedRun.prompt.includes("ZZ42"), true);
  resetCopilotHistoryStore();

  for (const [prompt, expectedId] of [
    ["Configure stripe for Alpha Capital", "stripe"],
    ["Configure onezero-ecosystem for Beta Trading", "onezero-ecosystem"],
    ["Configure openai-api for Alpha Capital", "openai-api"],
    ["Configure sumsub for Gamma Futures", "sumsub"],
  ] as const) {
    const p = planCopilotPrompt("platform_admin", prompt);
    assert.equal(p.intentId, "platform_configure_tenant_integration");
    assert.equal(p.parameters.find((x) => x.key === "providerId")?.value, expectedId);
  }

  assert.equal(planCopilotPrompt("platform_admin", "/byok-matrix").intentId, "platform_govern_byok_tier_matrix");
  const vaultPlan = planCopilotPrompt("platform_admin", "/vault-rotate stripe");
  assert.equal(vaultPlan.intentId, "platform_master_vault_rotation_breaker");
  assert.equal(vaultPlan.requiresConfirmation, true);
  assert.equal(planCopilotPrompt("platform_admin", "/failover-chain").intentId, "platform_manage_failover_chains");
  assert.equal(planCopilotPrompt("platform_admin", "/byok-dlq").intentId, "platform_triage_byok_fleet_dlq");
  assert.equal(planCopilotPrompt("platform_admin", "/pool-pricing").intentId, "platform_two_tier_pool_pricing");
  assert.equal(
    planCopilotPrompt("platform_admin", "@connect-provider SendGrid for Beta Trading").intentId,
    "platform_configure_tenant_integration",
  );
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

test("all 24 prop_admin task directory sample prompts and slash commands map without collisions", () => {
  const propStories = getUserStoriesForRole("prop_admin");
  assert.equal(propStories.length, 24);
  for (const story of propStories) {
    const fromSample = planCopilotPrompt("prop_admin", story.samplePrompt);
    assert.equal(fromSample.matched, true, `Sample failed to match: ${story.id}`);
    assert.equal(
      fromSample.intentId,
      story.intentId,
      `Sample collided on ${story.id}: expected ${story.intentId}, got ${fromSample.intentId}`,
    );

    const fromSlash = planCopilotPrompt("prop_admin", story.slashCommand);
    assert.equal(fromSlash.matched, true, `Slash failed to match: ${story.slashCommand}`);
    assert.equal(fromSlash.intentId, story.intentId);
  }

  const approvePayout = planCopilotPrompt(
    "prop_admin",
    "Approve oldest pending payout with verified transaction reference",
  );
  assert.equal(approvePayout.intentId, "prop_process_payout_decision");
  assert.equal(approvePayout.requiresConfirmation, true);
  assert.equal(approvePayout.parameters.find((p) => p.key === "decision")?.value, "approved");

  const rejectPayout = planCopilotPrompt("prop_admin", "/payout-decide reject PAY-1001");
  assert.equal(rejectPayout.intentId, "prop_process_payout_decision");
  assert.equal(rejectPayout.parameters.find((p) => p.key === "decision")?.value, "rejected");
  assert.equal(rejectPayout.parameters.find((p) => p.key === "reference")?.value, "PAY-1001");

  const couponPlan = planCopilotPrompt("prop_admin", "/coupons create SUMMER25 25%");
  assert.equal(couponPlan.intentId, "prop_manage_commercial_coupons");
  assert.equal(couponPlan.parameters.find((p) => p.key === "createCoupon")?.value, true);
  assert.equal(couponPlan.parameters.find((p) => p.key === "code")?.value, "SUMMER25");
  assert.equal(couponPlan.parameters.find((p) => p.key === "discountPct")?.value, 25);

  const appealPlan = planCopilotPrompt("prop_admin", "/appeals accept");
  assert.equal(appealPlan.intentId, "prop_resolve_trader_appeals");
  assert.equal(appealPlan.requiresConfirmation, true);
  assert.equal(appealPlan.parameters.find((p) => p.key === "action")?.value, "accepted");

  const clusterPlan = planCopilotPrompt("prop_admin", "Escalate IP-overlap collusion cluster");
  assert.equal(clusterPlan.intentId, "prop_triage_collusion_clusters");
  assert.equal(clusterPlan.parameters.find((p) => p.key === "action")?.value, "escalate");

  const restrictionPlan = planCopilotPrompt(
    "prop_admin",
    "Add high-impact news window on XAUUSD",
  );
  assert.equal(restrictionPlan.intentId, "prop_manage_pre_trade_guardrails");
  assert.equal(restrictionPlan.parameters.find((p) => p.key === "mode")?.value, "add_news");
  assert.equal(restrictionPlan.parameters.find((p) => p.key === "symbol")?.value, "XAUUSD");

  const splitHoldPlan = planCopilotPrompt("prop_admin", "/split-holds release ACC-10008");
  assert.equal(splitHoldPlan.intentId, "prop_manage_profit_split_holds");
  assert.equal(splitHoldPlan.parameters.find((p) => p.key === "releaseHold")?.value, true);
  assert.equal(splitHoldPlan.parameters.find((p) => p.key === "accountId")?.value, "ACC-10008");

  const createRolePlan = planCopilotPrompt(
    "prop_admin",
    'Create a "Risk Desk Sub-Admin" role with risk read/write access',
  );
  assert.equal(createRolePlan.intentId, "prop_manage_team_roles");
  assert.equal(createRolePlan.requiresConfirmation, true);
  assert.equal(createRolePlan.parameters.find((p) => p.key === "action")?.value, "create_role");
  assert.equal(createRolePlan.parameters.find((p) => p.key === "roleName")?.value, "Risk Desk Sub-Admin");
  assert.equal(createRolePlan.parameters.find((p) => p.key === "roleType")?.value, "risk-manager");

  const inviteStaffPlan = planCopilotPrompt(
    "prop_admin",
    "Invite staff operator maya@alphacapital.io as finance manager",
  );
  assert.equal(inviteStaffPlan.intentId, "prop_manage_team_roles");
  assert.equal(inviteStaffPlan.requiresConfirmation, true);
  assert.equal(inviteStaffPlan.parameters.find((p) => p.key === "action")?.value, "invite_staff");
  assert.equal(inviteStaffPlan.parameters.find((p) => p.key === "staffEmail")?.value, "maya@alphacapital.io");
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

test("@ mention autocomplete detects, filters, inserts, and plans commands across all 3 dashboard roles", () => {
  // 1. Trigger detection edge cases
  const rootTrigger = detectPromptCommandTrigger("@", 1);
  assert.deepEqual(rootTrigger, { trigger: "@", query: "", startIndex: 0, endIndex: 1 });

  const midSentence = detectPromptCommandTrigger("Please check @pay", 17);
  assert.deepEqual(midSentence, { trigger: "@", query: "pay", startIndex: 13, endIndex: 17 });

  const midToken = detectPromptCommandTrigger("run @kill-switch fast", 9);
  assert.deepEqual(midToken, { trigger: "@", query: "kill", startIndex: 4, endIndex: 16 });

  assert.equal(detectPromptCommandTrigger("alex@pfaas.io", 13), null);
  assert.equal(detectPromptCommandTrigger("@size ", 6), null);

  // 2. Filtering returns all role commands on `@` and narrows cleanly
  assert.equal(filterMentionCommands("platform_admin", "").length, 31);
  assert.equal(filterMentionCommands("prop_admin", "").length, 24);
  assert.equal(filterMentionCommands("trader", "").length, 20);

  const paFiltered = filterMentionCommands("platform_admin", "kill");
  assert.equal(paFiltered[0]?.slashCommand, "/kill-switch");

  const propFiltered = filterMentionCommands("prop_admin", "fraud");
  assert.equal(propFiltered[0]?.slashCommand, "/fraud-queue");

  const trFiltered = filterMentionCommands("trader", "size");
  assert.equal(trFiltered[0]?.slashCommand, "/size");

  // 3. Applying selection replaces the active @token cleanly
  const applied = applyMentionSelection("Please check @pay", midSentence!, {
    slashCommand: "/payout-ops",
  });
  assert.equal(applied.nextText, "Please check @payout-ops ");
  assert.equal(applied.nextCaret, "Please check @payout-ops ".length);

  // 4. Every @command across all 3 roles resolves deterministically in planCopilotPrompt
  for (const role of ["platform_admin", "prop_admin", "trader"] as const) {
    for (const story of getUserStoriesForRole(role)) {
      const handle = formatStoryMentionHandle(story);
      const plan = planCopilotPrompt(role, handle);
      assert.equal(plan.matched, true, `@mention failed for ${role}: ${handle}`);
      assert.equal(plan.intentId, story.intentId);
      assert.equal(plan.confidence, 98);
      assert.equal(findMatchedMentionInPrompt(role, `run ${handle} now`)?.intentId, story.intentId);
    }
  }

  // 5. @command mentions combined with natural-language arguments still extract parameters
  const paMentionPlan = planCopilotPrompt(
    "platform_admin",
    "Please run @payout-ops retry failed for Beta Trading",
  );
  assert.equal(paMentionPlan.intentId, "platform_intervene_payout");
  assert.equal(paMentionPlan.parameters.find((p) => p.key === "tenantId")?.value, "tenant-beta");
  assert.equal(paMentionPlan.parameters.find((p) => p.key === "action")?.value, "retry_failed");

  const propMentionPlan = planCopilotPrompt(
    "prop_admin",
    "Run @payout-queue over $3,000",
  );
  assert.equal(propMentionPlan.intentId, "prop_triage_pending_payouts");
  assert.equal(propMentionPlan.parameters.find((p) => p.key === "minAmountUsd")?.value, 3000);

  const trMentionPlan = planCopilotPrompt(
    "trader",
    "Use @size 100k account 0.5% risk EURUSD 25 pip SL",
  );
  assert.equal(trMentionPlan.intentId, "trader_calculate_lot_size");
  assert.equal(trMentionPlan.parameters.find((p) => p.key === "symbol")?.value, "EURUSD");
  assert.equal(trMentionPlan.parameters.find((p) => p.key === "riskPct")?.value, 0.5);
  assert.equal(trMentionPlan.parameters.find((p) => p.key === "stopLossPips")?.value, 25);
});

