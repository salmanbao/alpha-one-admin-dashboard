import test from "node:test";
import assert from "node:assert/strict";
import {
  acceptBattleChallenge,
  computeBattleEscrowSettlement,
  computeNormalizedBattleScore,
  createBattleChallenge,
  decideArenaAccessRequest,
  flagBattleForReview,
  getBattleArenaSnapshot,
  resetBattleArenaStore,
  resolveBattleDispute,
  resolveEffectiveArenaPolicy,
  settleBattleMatch,
  simulateBattleSessionTick,
  submitArenaAccessRequest,
  updateFirmArenaSettings,
  updatePlatformArenaGlobalPolicy,
  updatePlatformTenantArenaConfig,
  validateBattleJoin,
} from "./battle-arena";

test("computeNormalizedBattleScore levels small and large accounts by ROI and drawdown discipline", () => {
  const smallAccountScore = computeNormalizedBattleScore({
    returnPct: 4.8,
    maxDrawdownUsedPct: 1.1,
    winRatePct: 68,
  });
  const largeAccountSloppyScore = computeNormalizedBattleScore({
    returnPct: 4.2,
    maxDrawdownUsedPct: 3.5,
    winRatePct: 55,
  });

  assert.ok(smallAccountScore > largeAccountSloppyScore);
});

test("computeBattleEscrowSettlement calculates pool, rake, winner payout, and platform rev-share", () => {
  const res = computeBattleEscrowSettlement({
    entryFeeUsd: 100,
    firmBonusUsd: 50,
    rakePct: 10,
    platformRevSharePct: 25,
    participantsCount: 2,
  });

  assert.equal(res.grossPoolUsd, 250);
  assert.equal(res.rakeUsd, 20);
  assert.equal(res.winnerPayoutUsd, 230);
  assert.equal(res.platformCutUsd, 5);
  assert.equal(res.firmNetRakeUsd, 15);
});

test("validateBattleJoin enforces same-challenge parity while allowing cross-challenge open battles", () => {
  const snap = resetBattleArenaStore();
  const cfg = snap.tenantConfigs["tenant-alpha"];
  const policy = resolveEffectiveArenaPolicy(snap.globalPolicy, cfg);

  // BTL-4825 is Same-Challenge $100K 2-Step Evaluation
  const sameTierMatch = snap.matches.find((m) => m.id === "BTL-4825")!;
  const blocked = validateBattleJoin({
    match: sameTierMatch,
    policy,
    joinerTraderId: "TRD-40821",
    joinerAccount: {
      id: "ACC-90210",
      status: "active",
      programName: "$200K Prime Funded",
      startingBalance: 200000,
      phase: "funded",
    },
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.compatibilityTag, "Blocked");

  const allowedSame = validateBattleJoin({
    match: sameTierMatch,
    policy,
    joinerTraderId: "TRD-40821",
    joinerAccount: {
      id: "ACC-88412",
      status: "active",
      programName: "$100K 2-Step Evaluation",
      startingBalance: 100000,
      phase: "phase_2",
    },
  });
  assert.equal(allowedSame.ok, true);
  assert.equal(allowedSame.compatibilityTag, "Same-Tier Match");

  // BTL-4831 is Cross-Challenge Open ($25K challenger) -> $200K Funded can battle it!
  const crossMatch = snap.matches.find((m) => m.id === "BTL-4831")!;
  const allowedCross = validateBattleJoin({
    match: crossMatch,
    policy,
    joinerTraderId: "TRD-40821",
    joinerAccount: {
      id: "ACC-90210",
      status: "active",
      programName: "$200K Prime Funded",
      startingBalance: 200000,
      phase: "funded",
    },
  });
  assert.equal(allowedCross.ok, true);
  assert.equal(allowedCross.compatibilityTag, "Cross-Challenge Normalized");
});

test("platform kill-switch and lock policies strictly override prop-firm settings", () => {
  resetBattleArenaStore();
  updatePlatformArenaGlobalPolicy({ globalKillSwitch: true });
  let snap = getBattleArenaSnapshot();
  let effective = resolveEffectiveArenaPolicy(snap.globalPolicy, snap.tenantConfigs["tenant-alpha"]);
  assert.equal(effective.arenaAvailable, false);

  updatePlatformArenaGlobalPolicy({ globalKillSwitch: false });
  updatePlatformTenantArenaConfig("tenant-alpha", {
    allowCrossChallengeByPlatform: false,
    maxEntryFeeUsdCap: 150,
  });

  // Prop firm trying to enable cross-challenge or exceed cap is clamped/ignored
  updateFirmArenaSettings("tenant-alpha", {
    allowCrossChallenge: true,
    maxEntryFeeUsd: 400,
  });
  snap = getBattleArenaSnapshot();
  effective = resolveEffectiveArenaPolicy(snap.globalPolicy, snap.tenantConfigs["tenant-alpha"]);
  assert.equal(effective.crossChallengeEnabled, false);
  assert.equal(effective.effectiveMaxEntryFeeUsd, 150);
});

test("end-to-end duel creation, acceptance, session tick, dispute void, and access request approval", () => {
  resetBattleArenaStore();

  // 1. Trader creates Cross-Challenge Open Battle
  const created = createBattleChallenge({
    tenantId: "tenant-alpha",
    title: "Evening Gold Cross-Tier Duel",
    compatibilityMode: "cross_challenge",
    durationId: "24h_blitz",
    stakeMode: "cash_escrow",
    scoringMetric: "normalized_score",
    entryFeeUsd: 80,
    challenger: {
      traderId: "TRD-40821",
      traderName: "Alex Rivera",
      handle: "@arivera_fx",
      eloRating: 1742,
      accountId: "ACC-77105",
      challengeTierLabel: "$50K 1-Step Express",
      accountSizeUsd: 50000,
      accountPhase: "phase_1",
    },
  });
  assert.equal(created.ok, true);
  assert.ok(created.match);

  // 2. Opponent on $200K Funded accepts the $50K Express challenger's duel
  const accepted = acceptBattleChallenge({
    battleId: created.match.id,
    joiner: {
      traderId: "TRD-6190",
      traderName: "Soren Lindqvist",
      handle: "@nordic_flow",
      eloRating: 1810,
      accountId: "ACC-90455",
      challengeTierLabel: "$200K Prime Funded",
      accountSizeUsd: 200000,
      accountPhase: "funded",
      accountStatus: "active",
    },
  });
  assert.equal(accepted.ok, true);
  assert.equal(accepted.match?.status, "live");

  // 3. Simulate session tick and settle
  const ticked = simulateBattleSessionTick(created.match.id, 1.5, 0.2);
  assert.ok(ticked && ticked.challenger.returnPct > ticked.opponent!.returnPct);
  const settled = settleBattleMatch(created.match.id);
  assert.equal(settled?.status, "settled");
  assert.equal(settled?.winnerTraderId, "TRD-40821");

  // 4. Flag and void a duel refunds escrow
  const flagged = flagBattleForReview("BTL-4820", "Suspicious hedge");
  assert.equal(flagged?.status, "flagged");
  const voided = resolveBattleDispute("BTL-4820", "void_refund", "Refunded");
  assert.equal(voided?.status, "voided");

  // 5. Firm submits access request and Platform Admin approves
  const req = submitArenaAccessRequest({
    tenantId: "tenant-gamma",
    tenantName: "Gamma Futures",
    requestedCapability: "unlock_cross_challenge",
    requestedCapUsd: 350,
    justification: "Compliance audit completed and approved.",
    requestedBy: "Gamma Ops",
  });
  const approved = decideArenaAccessRequest(req.id, "approved", "Platform Super Admin");
  assert.equal(approved?.status, "approved");
  const postSnap = getBattleArenaSnapshot();
  assert.equal(postSnap.tenantConfigs["tenant-gamma"].allowCrossChallengeByPlatform, true);
  assert.equal(postSnap.tenantConfigs["tenant-gamma"].maxEntryFeeUsdCap, 350);
});
