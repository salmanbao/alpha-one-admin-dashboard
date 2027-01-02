/**
 * Bynix Battles Studio — Pure Domain Logic, Overlay/Rake Economics & Gates
 *
 * SSR-safe, zero React or browser globals, zero `Math.random()`.
 * Powers tournament overlay & break-even math, Arena room rake/platform split
 * & ELO spread telemetry, withdrawal KYC compliance gating, launcher & integrity
 * adjudication validation, and CSV exports for `?view=battle-arena`.
 */

import type {
  ArenaRoom,
  BattleWalletState,
  ScheduledTournament,
} from "@pfaas/platform-core";

/* ------------------------------------------------------------------ */
/* Constants                                                           */
/* ------------------------------------------------------------------ */

export const INTEGRITY_REASON_PRESETS = [
  "Confirmed mirror hedging across linked IPs",
  "Verified sub-10s latency arb ticks",
  "False positive — independent manual entries verified",
  "Sybil multi-account device fingerprint match",
] as const;

function roundTo(val: number, decimals: number): number {
  const f = Math.pow(10, decimals);
  return Math.round(val * f) / f;
}

/* ------------------------------------------------------------------ */
/* Tournament Overlay & Fill Economics                                 */
/* ------------------------------------------------------------------ */

export interface TournamentOverlayEconomics {
  grossEntryRevenueUsd: number;
  overlayExposureUsd: number;
  coveragePct: number;
  breakEvenEntrants: number | null;
  fillPct: number;
  isOverlayRisk: boolean;
}

export function computeTournamentOverlayEconomics(t: {
  entryFeeUsd: number;
  prizePoolUsd: number;
  participantsCount: number;
  maxCapacity: number;
}): TournamentOverlayEconomics {
  const grossEntryRevenueUsd = roundTo(
    Math.max(0, t.entryFeeUsd) * Math.max(0, t.participantsCount),
    2,
  );
  const overlayExposureUsd = roundTo(t.prizePoolUsd - grossEntryRevenueUsd, 2);
  const coveragePct =
    t.prizePoolUsd > 0
      ? Math.round((grossEntryRevenueUsd / t.prizePoolUsd) * 100)
      : 100;
  const breakEvenEntrants =
    t.entryFeeUsd > 0 ? Math.ceil(t.prizePoolUsd / t.entryFeeUsd) : null;
  const fillPct =
    t.maxCapacity > 0
      ? Math.min(100, Math.round((t.participantsCount / t.maxCapacity) * 100))
      : 0;
  const isOverlayRisk = t.entryFeeUsd > 0 && grossEntryRevenueUsd < t.prizePoolUsd;

  return {
    grossEntryRevenueUsd,
    overlayExposureUsd,
    coveragePct,
    breakEvenEntrants,
    fillPct,
    isOverlayRisk,
  };
}

/* ------------------------------------------------------------------ */
/* Arena Room Rake, Split & ELO Spread                                 */
/* ------------------------------------------------------------------ */

export interface ArenaRoomEconomics {
  grossPotUsd: number;
  totalRakeUsd: number;
  netPayoutPoolUsd: number;
  platformCutUsd: number;
  firmNetRakeUsd: number;
  eloSpread: number;
}

export function computeArenaRoomEconomics(
  room: ArenaRoom,
  platformRevSharePct = 20,
): ArenaRoomEconomics {
  const grossPotUsd = Math.max(0, room.potUsd);
  const totalRakeUsd = roundTo((grossPotUsd * Math.max(0, room.rakePct)) / 100, 2);
  const netPayoutPoolUsd = roundTo(Math.max(0, grossPotUsd - totalRakeUsd), 2);
  const platformCutUsd = roundTo(
    (totalRakeUsd * Math.max(0, Math.min(100, platformRevSharePct))) / 100,
    2,
  );
  const firmNetRakeUsd = roundTo(Math.max(0, totalRakeUsd - platformCutUsd), 2);

  let eloSpread = 0;
  if (room.participants.length >= 2) {
    const ratings = room.participants.map((p) => p.eloRating);
    eloSpread = Math.max(...ratings) - Math.min(...ratings);
  }

  return {
    grossPotUsd,
    totalRakeUsd,
    netPayoutPoolUsd,
    platformCutUsd,
    firmNetRakeUsd,
    eloSpread,
  };
}

/* ------------------------------------------------------------------ */
/* Suite-Wide Economics Rollup                                         */
/* ------------------------------------------------------------------ */

export interface BattlesSuiteEconomics {
  liveTournamentsCount: number;
  totalTournamentEntryRevUsd: number;
  totalGuaranteedPrizesUsd: number;
  totalOverlayDeficitUsd: number;
  activeEscrowPotUsd: number;
  projectedArenaFirmRakeUsd: number;
  pendingWithdrawalsCount: number;
  pendingWithdrawalsUsd: number;
  kycBlockedWithdrawalsCount: number;
}

export function computeBattlesSuiteEconomics(params: {
  tournaments: ScheduledTournament[];
  arenaRooms: ArenaRoom[];
  wallet: BattleWalletState;
  platformRevSharePct: number;
  withdrawalKycThresholdUsd: number;
}): BattlesSuiteEconomics {
  let liveTournamentsCount = 0;
  let totalTournamentEntryRevUsd = 0;
  let totalGuaranteedPrizesUsd = 0;
  let totalOverlayDeficitUsd = 0;

  for (const t of params.tournaments) {
    if (t.status === "live") liveTournamentsCount += 1;
    const econ = computeTournamentOverlayEconomics(t);
    totalTournamentEntryRevUsd += econ.grossEntryRevenueUsd;
    totalGuaranteedPrizesUsd += t.prizePoolUsd;
    if (econ.overlayExposureUsd > 0) {
      totalOverlayDeficitUsd += econ.overlayExposureUsd;
    }
  }

  let activeEscrowPotUsd = 0;
  let projectedArenaFirmRakeUsd = 0;
  for (const room of params.arenaRooms) {
    if (room.status !== "settled") {
      activeEscrowPotUsd += room.potUsd;
    }
    projectedArenaFirmRakeUsd += computeArenaRoomEconomics(
      room,
      params.platformRevSharePct,
    ).firmNetRakeUsd;
  }

  let pendingWithdrawalsCount = 0;
  let pendingWithdrawalsUsd = 0;
  let kycBlockedWithdrawalsCount = 0;
  for (const tx of params.wallet.transactions) {
    if (tx.type !== "withdrawal") continue;
    if (tx.status === "pending" || tx.status === "approved") {
      const amt = Math.abs(tx.amountUsd);
      pendingWithdrawalsCount += 1;
      pendingWithdrawalsUsd += amt;
      if (amt >= params.withdrawalKycThresholdUsd && !params.wallet.kycVerified) {
        kycBlockedWithdrawalsCount += 1;
      }
    }
  }

  return {
    liveTournamentsCount,
    totalTournamentEntryRevUsd: roundTo(totalTournamentEntryRevUsd, 2),
    totalGuaranteedPrizesUsd: roundTo(totalGuaranteedPrizesUsd, 2),
    totalOverlayDeficitUsd: roundTo(totalOverlayDeficitUsd, 2),
    activeEscrowPotUsd: roundTo(activeEscrowPotUsd, 2),
    projectedArenaFirmRakeUsd: roundTo(projectedArenaFirmRakeUsd, 2),
    pendingWithdrawalsCount,
    pendingWithdrawalsUsd: roundTo(pendingWithdrawalsUsd, 2),
    kycBlockedWithdrawalsCount,
  };
}

/* ------------------------------------------------------------------ */
/* Withdrawal Compliance Gate                                          */
/* ------------------------------------------------------------------ */

export interface WithdrawalGateResult {
  canApprove: boolean;
  blockers: string[];
  warnings: string[];
}

export function evaluateWithdrawalComplianceGate(
  tx: { amountUsd: number; status: string },
  params: {
    kycVerified: boolean;
    kycThresholdUsd: number;
    openIntegrityFlagsCount: number;
  },
): WithdrawalGateResult {
  const blockers: string[] = [];
  const warnings: string[] = [];
  const amt = Math.abs(tx.amountUsd);

  if (amt >= params.kycThresholdUsd && !params.kycVerified) {
    blockers.push(
      `KYC required for withdrawals >= $${params.kycThresholdUsd.toLocaleString()}.`,
    );
  }
  if (params.openIntegrityFlagsCount > 0) {
    warnings.push(
      `${params.openIntegrityFlagsCount} open fair-play flag(s) pending review.`,
    );
  }

  return {
    canApprove: blockers.length === 0,
    blockers,
    warnings,
  };
}

/* ------------------------------------------------------------------ */
/* Validation & CSV Export                                             */
/* ------------------------------------------------------------------ */

export function validateTournamentLauncher(input: {
  title: string;
  entryFeeUsd: number;
  maxEntryCapUsd: number;
  prizePoolUsd: number;
  capacity: number;
  maxCapacityCap: number;
  dailyDdPct: number;
  overallDdPct: number;
}): string[] {
  const errors: string[] = [];
  if (!input.title.trim()) errors.push("Tournament title is required.");
  if (!Number.isFinite(input.entryFeeUsd) || input.entryFeeUsd < 0) {
    errors.push("Entry fee cannot be negative.");
  }
  if (input.entryFeeUsd > input.maxEntryCapUsd) {
    errors.push(
      `Entry fee ($${input.entryFeeUsd}) exceeds platform cap ($${input.maxEntryCapUsd}).`,
    );
  }
  if (!Number.isFinite(input.prizePoolUsd) || input.prizePoolUsd < 100) {
    errors.push("Prize pool must be at least $100.");
  }
  if (!Number.isFinite(input.capacity) || input.capacity < 10) {
    errors.push("Capacity must be at least 10 seats.");
  }
  if (input.capacity > input.maxCapacityCap) {
    errors.push(
      `Capacity (${input.capacity}) exceeds platform cap (${input.maxCapacityCap}).`,
    );
  }
  if (input.dailyDdPct < 1) errors.push("Daily drawdown must be at least 1%.");
  if (input.overallDdPct < input.dailyDdPct) {
    errors.push("Overall drawdown must be >= daily drawdown.");
  }
  return errors;
}

export function validateIntegrityNote(note: string): string | null {
  if (note.trim().length < 8) {
    return "Provide a compliance adjudication note of at least 8 characters.";
  }
  return null;
}

export function buildBattlesOperationsCsvRows(
  tournaments: ScheduledTournament[],
  arenaRooms: ArenaRoom[],
  platformRevSharePct = 20,
): Record<string, string | number>[] {
  const rows: Record<string, string | number>[] = tournaments.map((t) => {
    const econ = computeTournamentOverlayEconomics(t);
    return {
      Type: "Tournament",
      ID: t.id,
      Title: t.title,
      Format: t.tier,
      Status: t.status,
      "Entry ($)": t.entryFeeUsd,
      "Seats / Pot": `${t.participantsCount}/${t.maxCapacity}`,
      "Gross Rev / Pot ($)": econ.grossEntryRevenueUsd,
      "Prize / Rake ($)": t.prizePoolUsd,
      "Overlay / Net ($)": econ.overlayExposureUsd,
      "ELO Spread": "—",
    };
  });

  for (const room of arenaRooms) {
    const econ = computeArenaRoomEconomics(room, platformRevSharePct);
    rows.push({
      Type: "Arena Room",
      ID: room.id,
      Title: room.title,
      Format: room.mode,
      Status: room.status,
      "Entry ($)": room.entryFeeUsd,
      "Seats / Pot": `${room.participants.length} players`,
      "Gross Rev / Pot ($)": econ.grossPotUsd,
      "Prize / Rake ($)": econ.totalRakeUsd,
      "Overlay / Net ($)": econ.firmNetRakeUsd,
      "ELO Spread": econ.eloSpread,
    });
  }

  return rows;
}
