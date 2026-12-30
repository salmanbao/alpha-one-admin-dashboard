import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_CAPITAL_ALLOCATION_USD,
  buildCredentialsHandoffText,
  buildProgramPresets,
  computeTraderActiveAllocation,
  evaluateProvisioningGuardrails,
  generateProvisionedCredentials,
  getBrokerServersForArchetype,
  getManagerGroupsForServer,
  mapToCoreTradingPlatform,
  validateManualAccountStep,
  type GuardrailContext,
  type ManualAccountDraft,
  type PublishedTemplateLike,
} from "./manual-account-logic";

function baseDraft(overrides: Partial<ManualAccountDraft> = {}): ManualAccountDraft {
  return {
    traderMode: "existing",
    selectedTraderId: "trd-1",
    newTraderName: "",
    newTraderEmail: "",
    newTraderCountry: "United Kingdom",
    origin: "paid-otc",
    ticketRef: "ZD-1001",
    rationale: "Confirmed incoming wire payment for 100K evaluation.",
    selectedPresetId: "bi-2step-100k",
    challengeName: "2-Phase $100K Standard",
    modelType: "2-step",
    phase: "phase-1",
    initialBalance: 100000,
    profitTargetPct: 8,
    dailyDrawdownPct: 5,
    maxDrawdownPct: 10,
    drawdownModel: "static",
    minTradingDays: 4,
    consistencyRulePct: 0,
    maxLotSize: 50,
    leverage: "1:100",
    allowWeekendHolding: true,
    allowNewsTrading: true,
    allowEaCopy: true,
    swapFree: false,
    selectedAddOnIds: [],
    provisioningMode: "auto-provision",
    existingLogin: "",
    brokerPlatform: "MT5",
    brokerServer: "Terra-LD4-01",
    managerGroup: "demo\\eval-phase-1-mt5-raw",
    executionBook: "B-Book (Simulated)",
    accountCurrency: "USD",
    traderSplitPct: 80,
    payoutFrequency: "Bi-Weekly",
    firstPayoutDelayDays: 14,
    startDate: "2026-12-30",
    expiryDate: "",
    billingMode: "create-manual-order",
    feeUsd: 549,
    billingMethod: "Bank Wire",
    paymentReference: "WIRE-2026-9901",
    linkedOrderId: "",
    kycGate: "pre-verified",
    docType: "Passport",
    docFileName: null,
    sendWelcomeEmail: true,
    forcePasswordChange: true,
    generateInvestorPassword: true,
    acknowledgeAllocationOverride: false,
    acknowledgeFundedKycOverride: false,
    ...overrides,
  };
}

function baseCtx(overrides: Partial<GuardrailContext> = {}): GuardrailContext {
  return {
    blacklistResult: { matched: false },
    existingTraderStatus: "active",
    existingTraderKycVerified: true,
    existingActiveAllocationUsd: 100000,
    existingLogins: ["MT5-100001", "DX-200002"],
    selectedServer: getBrokerServersForArchetype("fx_cfd")[0],
    maxAllocationCapUsd: MAX_CAPITAL_ALLOCATION_USD,
    ...overrides,
  };
}

test("archetype-aware broker servers, manager groups, and published template presets work cleanly", () => {
  assert.ok(getBrokerServersForArchetype("fx_cfd").some((s) => s.platform === "MT5"));
  assert.ok(getBrokerServersForArchetype("futures").some((s) => s.platform === "Rithmic"));
  assert.ok(getBrokerServersForArchetype("crypto").some((s) => s.platform.includes("Bybit")));
  assert.ok(getBrokerServersForArchetype("equities_options").some((s) => s.platform.includes("DAS")));

  const swapGroups = getManagerGroupsForServer("MT5", "phase-1", true);
  assert.ok(swapGroups[0]!.includes("swapfree"));
  const fundedGroups = getManagerGroupsForServer("MT5", "funded", false);
  assert.ok(fundedGroups[0]!.startsWith("real\\funded"));

  const published: PublishedTemplateLike[] = [
    {
      id: "alpha-pro",
      name: "Alpha Pro 200K",
      description: "Custom firm template",
      type: "2-step",
      drawdownModel: "eod_trailing",
      sizes: [{ id: "sz-1", size: 200000, price: 899, split: 90 }],
      phases: [{ id: "ph-1", label: "Phase 1", target: 9, daily: 4, overall: 8, minDays: 3, timeLimited: false }],
      fundedStage: {
        profitSplitPct: 90,
        payoutFrequency: "Weekly",
        leverage: "1:50",
        allowWeekendHolding: true,
        allowNewsTrading: false,
        allowEaCopy: true,
      },
    },
  ];
  const presets = buildProgramPresets(published, "fx_cfd");
  assert.equal(presets[0]!.source, "published-template");
  assert.equal(presets[0]!.name, "Alpha Pro 200K");
  assert.equal(presets[0]!.initialBalance, 200000);
});

test("evaluateProvisioningGuardrails enforces blockers and warning overrides", () => {
  const blockedSanctions = evaluateProvisioningGuardrails(
    baseDraft(),
    baseCtx({
      blacklistResult: { matched: true, source: "global-sanctions", reason: "OFAC country" },
    }),
  );
  assert.ok(blockedSanctions.some((g) => g.code === "blacklist-match" && g.severity === "blocker"));

  const suspended = evaluateProvisioningGuardrails(
    baseDraft(),
    baseCtx({ existingTraderStatus: "suspended" }),
  );
  assert.ok(suspended.some((g) => g.code === "trader-suspended" && g.severity === "blocker"));

  const dupLogin = evaluateProvisioningGuardrails(
    baseDraft({ provisioningMode: "link-existing", existingLogin: "MT5-100001" }),
    baseCtx(),
  );
  assert.ok(dupLogin.some((g) => g.code === "duplicate-login" && g.severity === "blocker"));

  const overCap = evaluateProvisioningGuardrails(
    baseDraft({ initialBalance: 200000 }),
    baseCtx({ existingActiveAllocationUsd: 250000 }),
  );
  assert.ok(overCap.some((g) => g.code === "allocation-cap" && g.requiresAck === "allocation"));

  const fundedNoKyc = evaluateProvisioningGuardrails(
    baseDraft({ phase: "funded", kycGate: "pending-verification" }),
    baseCtx({ existingTraderKycVerified: false }),
  );
  assert.ok(fundedNoKyc.some((g) => g.code === "funded-without-kyc" && g.requiresAck === "funded-kyc"));

  const degradedServer = getBrokerServersForArchetype("fx_cfd").find((s) => s.status === "degraded")!;
  const degradedWarn = evaluateProvisioningGuardrails(
    baseDraft({ brokerServer: degradedServer.name }),
    baseCtx({ selectedServer: degradedServer }),
  );
  assert.ok(degradedWarn.some((g) => g.code === "server-degraded-or-near-cap"));
});

test("validateManualAccountStep validates trader identity, drawdown math, link login, billing, and overrides", () => {
  const ctx = {
    ...baseCtx(),
    existingEmails: ["existing@desk.io"],
  };

  assert.equal(validateManualAccountStep(0, baseDraft(), ctx).length, 0);
  assert.ok(
    validateManualAccountStep(
      0,
      baseDraft({ traderMode: "new", newTraderName: "A", newTraderEmail: "bad", rationale: "no" }),
      ctx,
    ).length >= 3,
  );
  assert.ok(
    validateManualAccountStep(
      0,
      baseDraft({ traderMode: "new", newTraderName: "Sam Lee", newTraderEmail: "existing@desk.io" }),
      ctx,
    ).some((e) => e.includes("already exists")),
  );

  assert.ok(
    validateManualAccountStep(1, baseDraft({ dailyDrawdownPct: 12, maxDrawdownPct: 8 }), ctx).some(
      (e) => e.includes("cannot be lower than daily drawdown"),
    ),
  );

  assert.ok(
    validateManualAccountStep(2, baseDraft({ provisioningMode: "link-existing", existingLogin: "12" }), ctx).some(
      (e) => e.includes("existing broker login"),
    ),
  );
  assert.ok(
    validateManualAccountStep(2, baseDraft({ billingMode: "create-manual-order", paymentReference: "" }), ctx).some(
      (e) => e.includes("payment reference"),
    ),
  );

  const overCapDraft = baseDraft({ initialBalance: 350000 });
  assert.ok(
    validateManualAccountStep(3, overCapDraft, ctx).some((e) => e.includes("allocation cap")),
  );
  assert.equal(
    validateManualAccountStep(3, { ...overCapDraft, acknowledgeAllocationOverride: true }, ctx).length,
    0,
  );
});

test("allocation calculation, platform mapping, credential generation, and handoff receipt work end-to-end", () => {
  const alloc = computeTraderActiveAllocation("trd-1", [
    { traderId: "trd-1", status: "active", balance: 100000 },
    { traderId: "trd-1", status: "passed", balance: 50000 },
    { traderId: "trd-1", status: "breached", balance: 200000 },
    { traderId: "trd-2", status: "active", balance: 100000 },
  ]);
  assert.equal(alloc, 150000);

  assert.equal(mapToCoreTradingPlatform("MT4"), "MT4");
  assert.equal(mapToCoreTradingPlatform("DXTrade"), "DXTrade");
  assert.equal(mapToCoreTradingPlatform("Bybit Institutional"), "DXTrade");
  assert.equal(mapToCoreTradingPlatform("cTrader"), "MT5");

  const creds = generateProvisionedCredentials({
    accountId: "acc-man-TEST1",
    platform: "MT5",
    server: "Terra-LD4-01",
    managerGroup: "demo\\eval-phase-1-mt5-raw",
    generateInvestorPassword: true,
    nowIso: "2026-12-30T10:00:00.000Z",
  });
  assert.ok(creds.login.startsWith("MT5-"));
  assert.ok(creds.masterPassword.startsWith("Trd!"));
  assert.ok(creds.investorPassword?.startsWith("Inv!"));
  assert.ok(creds.bridgeDispatchId.startsWith("BRG-"));

  const receipt = buildCredentialsHandoffText({
    account: {
      id: "acc-man-TEST1",
      traderName: "Elena Vance",
      login: creds.login,
      balance: 100000,
      currency: "USD",
      phase: "phase-1",
      leverage: "1:100",
    },
    traderEmail: "elena@desk.io",
    brokerPlatform: "MT5",
    brokerServer: "Terra-LD4-01",
    managerGroup: "demo\\eval-phase-1-mt5-raw",
    executionBook: "B-Book (Simulated)",
    origin: "paid-otc",
    challengeName: "2-Phase $100K Standard",
    profitTargetPct: 8,
    dailyDrawdownPct: 5,
    maxDrawdownPct: 10,
    traderSplitPct: 80,
    payoutFrequency: "Bi-Weekly",
    linkedOrderId: "ORD-MAN-1001",
    credentials: creds,
    createdBy: "Billing Desk",
    createdAt: "2026-12-30T10:00:00.000Z",
  });
  assert.ok(receipt.includes("TRADING ACCOUNT CREDENTIALS & RISK PARAMETERS"));
  assert.ok(receipt.includes(creds.login));
  assert.ok(receipt.includes(creds.masterPassword));
  assert.ok(receipt.includes("ORD-MAN-1001"));
});
