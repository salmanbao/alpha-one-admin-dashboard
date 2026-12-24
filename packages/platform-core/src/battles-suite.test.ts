import test from "node:test";
import assert from "node:assert/strict";
import {
  BATTLE_MARKET_QUOTES,
  activateStandbyBattleAccount,
  advanceWithdrawalStatus,
  buildOhlcFromCloses,
  computeEloDelta,
  computeReturnPct,
  computeSeasonPointsAward,
  computeSquadAggregateReturn,
  createOrMatchArenaRoom,
  decideBattlesSubModuleRequest,
  evaluateBattleIntegrity,
  fillArenaSquadRoster,
  finishAndSettleBattleAccount,
  getBattlesSuiteSnapshot,
  joinScheduledTournament,
  launchScheduledTournament,
  placeBattleTerminalOrder,
  rankBattleParticipants,
  resetBattlesSuiteStoreForTests,
  resolveEffectiveBattlesPolicy,
  setBattleWalletKycVerified,
  simulateBattleMarketTick,
  submitFirmBattlesRequest,
  triggerDrawdownBreachSimulation,
  updateFirmBattlesConfig,
  updatePlatformTenantBattlesProvisioning,
  validateBattleOrder,
  withdrawFromBattleWallet,
  ensureTenantBattlesConfig,
} from "./battles-suite";

test("3-tier sub-module gating: platform ceiling overrides firm toggles and approved requests unlock", () => {
  resetBattlesSuiteStoreForTests();

  // Tenant beta starts on 'growth' preset: squad_battles is NOT provisioned by platform admin
  const initial = getBattlesSuiteSnapshot();
  const betaCfg = ensureTenantBattlesConfig(initial, "tenant-beta", "Beta Trading");
  assert.equal(betaCfg.provisionedSubModules.squad_battles, false);

  // Attempting to enable squad_battles from prop firm admin must remain blocked
  updateFirmBattlesConfig("tenant-beta", "Beta Trading", {
    firmEnabledSubModules: {
      ...betaCfg.firmEnabledSubModules,
      squad_battles: true,
    },
  });
  const afterFirmAttempt = getBattlesSuiteSnapshot();
  const effectiveBlocked = resolveEffectiveBattlesPolicy(
    afterFirmAttempt.globalPolicy,
    ensureTenantBattlesConfig(afterFirmAttempt, "tenant-beta", "Beta Trading"),
  );
  assert.equal(effectiveBlocked.subModules.squad_battles, false);
  assert.equal(effectiveBlocked.enabledArenaModes["2v2_squad"], false);

  // Firm submits request -> Platform Admin approves -> squad_battles unlocks for firm & traders
  const req = submitFirmBattlesRequest({
    tenantId: "tenant-beta",
    tenantName: "Beta Trading",
    requestedBy: "Firm Ops",
    requestType: "enable_sub_module",
    subModuleId: "squad_battles",
    justification: "Launch weekend 2v2 squad tournaments.",
  });
  decideBattlesSubModuleRequest(req.id, "approved", "Super Admin", "Approved for Q1.");

  const afterApprove = getBattlesSuiteSnapshot();
  const effectiveUnlocked = resolveEffectiveBattlesPolicy(
    afterApprove.globalPolicy,
    ensureTenantBattlesConfig(afterApprove, "tenant-beta", "Beta Trading"),
  );
  assert.equal(effectiveUnlocked.subModules.squad_battles, true);
  assert.equal(effectiveUnlocked.enabledArenaModes["2v2_squad"], true);

  // Firm can still disable a provisioned sub-module for its own traders
  updateFirmBattlesConfig("tenant-beta", "Beta Trading", {
    firmEnabledSubModules: {
      ...ensureTenantBattlesConfig(afterApprove, "tenant-beta").firmEnabledSubModules,
      squad_battles: false,
    },
  });
  const afterFirmDisable = getBattlesSuiteSnapshot();
  const effectiveFirmDisabled = resolveEffectiveBattlesPolicy(
    afterFirmDisable.globalPolicy,
    ensureTenantBattlesConfig(afterFirmDisable, "tenant-beta"),
  );
  assert.equal(effectiveFirmDisabled.subModules.squad_battles, false);

  // Platform revoking module closes entire suite immediately
  updatePlatformTenantBattlesProvisioning("tenant-beta", "Beta Trading", {
    moduleProvisioned: false,
  });
  const afterRevoke = getBattlesSuiteSnapshot();
  const effectiveRevoked = resolveEffectiveBattlesPolicy(
    afterRevoke.globalPolicy,
    ensureTenantBattlesConfig(afterRevoke, "tenant-beta"),
  );
  assert.equal(effectiveRevoked.moduleEnabled, false);
});

test("4-step deterministic tie-breaker ranks min-trades, return %, lowest DD, win rate, and earlier HWM", () => {
  const ranked = rankBattleParticipants(
    [
      {
        id: "unqualified-high-return",
        returnPct: 12.0,
        maxIntradayDrawdownPct: 0.5,
        winRatePct: 100,
        tradesCount: 1, // Below minTradesRequired=3
        hwmTimestampMs: 100,
        status: "ACTIVE" as const,
      },
      {
        id: "tie-higher-dd",
        returnPct: 5.0,
        maxIntradayDrawdownPct: 2.4,
        winRatePct: 80,
        tradesCount: 5,
        hwmTimestampMs: 100,
        status: "ACTIVE" as const,
      },
      {
        id: "tie-lower-dd-later-hwm",
        returnPct: 5.0,
        maxIntradayDrawdownPct: 1.2,
        winRatePct: 75,
        tradesCount: 4,
        hwmTimestampMs: 500,
        status: "ACTIVE" as const,
      },
      {
        id: "tie-lower-dd-earlier-hwm",
        returnPct: 5.0,
        maxIntradayDrawdownPct: 1.2,
        winRatePct: 75,
        tradesCount: 4,
        hwmTimestampMs: 200,
        status: "ACTIVE" as const,
      },
    ],
    3,
  );

  assert.deepEqual(
    ranked.map((r) => r.id),
    [
      "tie-lower-dd-earlier-hwm",
      "tie-lower-dd-later-hwm",
      "tie-higher-dd",
      "unqualified-high-return",
    ],
  );
});

test("ELO rating delta and 2x Championship Season Points calculation", () => {
  const elo = computeEloDelta(1200, 1200, 32);
  assert.equal(elo.winnerDelta, 16);
  assert.equal(elo.loserDelta, -16);
  assert.equal(elo.winnerNew, 1216);

  const rookieFirst = computeSeasonPointsAward(1, "rookie_cup", 2);
  const champFirst = computeSeasonPointsAward(1, "monthly_championship", 2);
  assert.equal(rookieFirst, 125);
  assert.equal(champFirst, 500);
  assert.equal(computeReturnPct(10425, 10000), 4.25);
});

test("Battle Web Terminal blocks disallowed instruments in single-market Sprints and auto-flattens at settle", () => {
  resetBattlesSuiteStoreForTests();
  const xauQuote = BATTLE_MARKET_QUOTES.find((q) => q.symbol === "XAUUSD");
  const eurQuote = BATTLE_MARKET_QUOTES.find((q) => q.symbol === "EURUSD");

  const sprintAccount = {
    status: "ACTIVE" as const,
    allowedSymbols: ["XAUUSD"],
    equityUsd: 10000,
    leverage: 100,
    remainingSeconds: 1800,
  };

  // EURUSD must be blocked in an XAUUSD-only Sprint
  const blockedEur = validateBattleOrder(
    sprintAccount,
    { symbol: "EURUSD", side: "BUY", orderType: "MARKET", volumeLots: 0.5 },
    eurQuote,
  );
  assert.equal(blockedEur.valid, false);
  assert.match(blockedEur.reason ?? "", /blocked in this battle/i);

  // XAUUSD is allowed
  const allowedXau = validateBattleOrder(
    sprintAccount,
    { symbol: "XAUUSD", side: "BUY", orderType: "MARKET", volumeLots: 0.5 },
    xauQuote,
  );
  assert.equal(allowedXau.valid, true);

  // Place live order on seeded XAUUSD sprint account, then auto-flatten & settle
  const placed = placeBattleTerminalOrder("BTL-849201", {
    symbol: "XAUUSD",
    side: "BUY",
    orderType: "MARKET",
    volumeLots: 0.25,
  });
  assert.equal(placed.ok, true);

  const settled = finishAndSettleBattleAccount("BTL-849201");
  assert.ok(settled);
  assert.equal(settled.status, "SETTLED");
  assert.equal(settled.positions.length, 0);
  assert.ok((settled.settlementSummary?.autoFlattenedCount ?? 0) >= 1);
});

test("Tournament join auto-provisions $10,000 BTL demo account & Host a Battle generates invite code", () => {
  resetBattlesSuiteStoreForTests();

  // Join free Rookie Cup
  const joinRes = joinScheduledTournament("tr-rookie-01");
  assert.equal(joinRes.ok, true);
  assert.ok(joinRes.account);
  assert.match(joinRes.account.accountCode, /^BTL-\d{6}$/);
  assert.equal(joinRes.account.startingBalanceUsd, 10000);
  assert.equal(joinRes.account.status, "ACTIVE");

  // Launch community hosted tournament with invite code
  const hosted = launchScheduledTournament({
    tenantId: "tenant-alpha",
    title: "Influencer Gold Clash",
    subtitle: "Private community showdown",
    tier: "sprint",
    status: "live",
    entryFeeUsd: 10,
    prizePoolUsd: 500,
    startingBalanceUsd: 10000,
    maxDrawdownPct: 6,
    leverage: 100,
    minTradesRequired: 3,
    allowedSymbols: ["XAUUSD"],
    durationLabel: "2 Hours",
    maxCapacity: 50,
    isCommunityHosted: true,
    hostHandle: "@alexrivera",
    isPrivate: true,
    prizeSplitPreset: "top3_60_30_10",
  });
  assert.ok(hosted.inviteCode);
  assert.equal(hosted.prizeBreakdown.length, 3);
  assert.equal(hosted.prizeBreakdown[0].pct, 60);

  // Anti-abuse rule evaluation catches hedging, sybil, tick-scalp, min trades, and unflattened expiry
  const integrity = evaluateBattleIntegrity(
    {
      oppositeCorrelationPct: 92,
      duplicateDeviceOrIp: true,
      minObservedHoldSeconds: 4,
      tradesCount: 1,
      openPositionsAtExpiry: 2,
    },
    ensureTenantBattlesConfig(getBattlesSuiteSnapshot(), "tenant-alpha").antiAbuse,
  );
  assert.equal(integrity.passed, false);
  assert.equal(integrity.flags.length, 5);
});

test("OHLC candlesticks, 2v2 Squad breached teammate carry, STANDBY->ACTIVE, Breach liquidation, and Withdrawal pipeline", () => {
  resetBattlesSuiteStoreForTests();

  // 1. OHLC candlestick builder
  const candles = buildOhlcFromCloses([2618, 2624, 2621, 2630], 0.1);
  assert.equal(candles.length, 4);
  for (const c of candles) {
    assert.ok(c.high >= Math.max(c.open, c.close));
    assert.ok(c.low <= Math.min(c.open, c.close));
  }

  // 2. Squad aggregate return with breached teammate at -5% floor carried by +6.4% partner
  const initial = getBattlesSuiteSnapshot();
  const squadAcc = initial.demoAccounts.find((a) => a.accountCode === "BTL-620411");
  assert.ok(squadAcc?.squadContext);
  const agg = computeSquadAggregateReturn(squadAcc.squadContext.members);
  assert.equal(agg.aggregateReturnPct, 0.7);
  assert.equal(agg.activeCount, 1);
  assert.equal(agg.breachedCount, 1);

  // 3. STANDBY -> ACTIVE transition on BTL-731804
  const standbyBefore = initial.demoAccounts.find((a) => a.accountCode === "BTL-731804");
  assert.equal(standbyBefore?.status, "STANDBY");
  const activated = activateStandbyBattleAccount("BTL-731804");
  assert.equal(activated?.status, "ACTIVE");

  // 4. Drawdown breach simulation liquidates open positions and locks account as BREACHED
  const breached = triggerDrawdownBreachSimulation("BTL-849201");
  assert.ok(breached);
  assert.equal(breached.status, "BREACHED");
  assert.equal(breached.positions.length, 0);
  assert.equal(breached.equityUsd, 9400);

  // 5. Withdrawal approval pipeline pending -> approved -> paid
  const pendingTx = getBattlesSuiteSnapshot().wallet.transactions.find((tx) => tx.id === "btx-06");
  assert.equal(pendingTx?.status, "pending");
  const afterApprove = advanceWithdrawalStatus("btx-06", "approved");
  assert.equal(afterApprove.transactions.find((tx) => tx.id === "btx-06")?.status, "approved");
  const afterPaid = advanceWithdrawalStatus("btx-06", "paid");
  assert.equal(afterPaid.transactions.find((tx) => tx.id === "btx-06")?.status, "paid");
});

test("Real-time tick syncs tournament leaderboard rank, squad roster fill locks seats, and KYC gate enforces threshold", () => {
  resetBattlesSuiteStoreForTests();

  // 1. Live tick updates tournament leaderboard entry for BTL-849201 and keeps squadContext in sync
  const ticked = simulateBattleMarketTick("BTL-849201", "favorable");
  assert.ok(ticked);
  const snapAfterTick = getBattlesSuiteSnapshot();
  const sprint = snapAfterTick.tournaments.find((t) => t.id === "tr-sprint-xau");
  const myRow = sprint?.leaderboard.find((r) => r.accountCode === "BTL-849201");
  assert.ok(myRow);
  assert.equal(myRow.currentEquity, ticked.equityUsd);

  const squadTick = simulateBattleMarketTick("BTL-620411", "favorable");
  assert.ok(squadTick?.squadContext);
  const myMember = squadTick.squadContext.members.find((m) => m.isCurrentUser);
  assert.equal(myMember?.equityUsd, squadTick.equityUsd);

  // 2. Squad lobby roster fill completes 4 seats for 2v2 squad and activates account
  const created = createOrMatchArenaRoom({
    tenantId: "tenant-alpha",
    mode: "2v2_squad",
    duration: "30m",
    entryFeeUsd: 25,
    allowedSymbols: "ALL",
    instantMatch: false,
  });
  assert.equal(created.ok, true);
  assert.ok(created.room);
  assert.equal(created.room.participants.length, 1);
  const filled = fillArenaSquadRoster(created.room.id);
  assert.equal(filled.ok, true);
  assert.equal(filled.room?.participants.length, 4);
  assert.equal(filled.room?.status, "live");
  assert.equal(filled.account?.status, "ACTIVE");
  assert.equal(filled.account?.squadContext?.members.length, 2);

  // 3. KYC verification gate on withdrawals >= tenant withdrawalKycThresholdUsd
  const kycThreshold = ensureTenantBattlesConfig(
    getBattlesSuiteSnapshot(),
    "tenant-alpha",
  ).withdrawalKycThresholdUsd;
  const testAmt = Math.max(kycThreshold, 500);
  setBattleWalletKycVerified(false);
  const blockedWd = withdrawFromBattleWallet(testAmt, "USDT_TRC20", "tenant-alpha");
  assert.equal(blockedWd.ok, false);
  assert.match(blockedWd.error ?? "", /KYC verification/i);

  setBattleWalletKycVerified(true);
  const allowedWd = withdrawFromBattleWallet(testAmt, "USDT_TRC20", "tenant-alpha");
  assert.equal(allowedWd.ok, true);
});
