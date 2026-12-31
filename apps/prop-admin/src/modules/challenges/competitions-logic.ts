/**
 * Competitions — Pure Domain Logic, Economics & Integrity Helpers
 *
 * SSR-safe, zero React or browser globals, zero `Math.random()`.
 * Powers structured rule parsing, tournament P&L / prize coverage economics,
 * qualification checks, clone drafts, portfolio KPIs, search/filtering,
 * and CSV exports for `?view=competitions`.
 */

import type {
  Competition,
  WarRoomEntrant,
} from "@/lib/competitions-operator-store";

/* ------------------------------------------------------------------ */
/* Structured Rule Parsing                                             */
/* ------------------------------------------------------------------ */

export interface ParsedStructuredRules {
  maxDailyLossPct: number | null;
  maxOverallDdPct: number | null;
  minTrades: number | null;
  minConsistencyScore: number | null;
  customRules: string[];
}

const RE_DAILY_DD = /max(?:imum)?\s+daily\s+(?:loss|drawdown)[^0-9]*(\d+(?:\.\d+)?)/i;
const RE_OVERALL_DD = /max(?:imum)?\s+(?:overall|total)?\s*(?:loss|drawdown)[^0-9]*(\d+(?:\.\d+)?)/i;
const RE_MIN_TRADES = /min(?:imum)?\s+(\d+)\s+trades|(\d+)\s+trades/i;
const RE_CONSISTENCY = /consistency[^0-9]*(\d+(?:\.\d+)?)/i;

export function parseStructuredRules(rules: string[]): ParsedStructuredRules {
  let maxDailyLossPct: number | null = null;
  let maxOverallDdPct: number | null = null;
  let minTrades: number | null = null;
  let minConsistencyScore: number | null = null;
  const customRules: string[] = [];

  for (const raw of rules) {
    const rule = raw.trim();
    if (!rule) continue;

    const dailyMatch = RE_DAILY_DD.exec(rule);
    if (dailyMatch && maxDailyLossPct === null) {
      maxDailyLossPct = Number(dailyMatch[1]);
      continue;
    }

    const overallMatch = !/daily/i.test(rule) ? RE_OVERALL_DD.exec(rule) : null;
    if (overallMatch && maxOverallDdPct === null) {
      maxOverallDdPct = Number(overallMatch[1]);
      continue;
    }

    const tradesMatch = RE_MIN_TRADES.exec(rule);
    if (tradesMatch && minTrades === null) {
      minTrades = Number(tradesMatch[1] ?? tradesMatch[2]);
      continue;
    }

    const consMatch = RE_CONSISTENCY.exec(rule);
    if (consMatch && minConsistencyScore === null) {
      minConsistencyScore = Number(consMatch[1]);
      continue;
    }

    customRules.push(rule);
  }

  return {
    maxDailyLossPct,
    maxOverallDdPct,
    minTrades,
    minConsistencyScore,
    customRules,
  };
}

/* ------------------------------------------------------------------ */
/* Tournament Economics & Seat Utilization                             */
/* ------------------------------------------------------------------ */

export interface CompetitionEconomics {
  entryFeeUsd: number;
  buyInRevenueUsd: number;
  estimatedResetsCount: number;
  resetRevenueUsd: number;
  grossRevenueUsd: number;
  cashPrizeLiabilityUsd: number;
  nonCashRewardValueUsd: number;
  totalPrizeLiabilityUsd: number;
  netMarginUsd: number;
  coverageRatioPct: number;
  breakEvenEntrants: number | null;
  seatUtilizationPct: number | null;
  remainingSeats: number | null;
}

export function computeCompetitionEconomics(
  c: Competition,
): CompetitionEconomics {
  const entryFeeUsd = Math.max(0, c.entryFeeUsd ?? 0);
  const buyInRevenueUsd = c.participants * entryFeeUsd;

  const estimatedResetsCount =
    c.allowResets && c.participants > 0
      ? Math.min(
          c.participants * Math.max(1, c.maxResetsPerEntrant ?? 1),
          Math.round(c.participants * 0.35),
        )
      : 0;
  const resetRevenueUsd = estimatedResetsCount * Math.max(0, c.resetFeeUsd ?? 0);
  const grossRevenueUsd = buyInRevenueUsd + resetRevenueUsd;

  let cashPrizeLiabilityUsd = 0;
  let nonCashRewardValueUsd = 0;

  if (c.prizeTiers && c.prizeTiers.length > 0) {
    for (const tier of c.prizeTiers) {
      const seats = Math.max(0, tier.rankTo - tier.rankFrom + 1);
      const val = Math.max(0, tier.valueUsd ?? 0) * seats;
      if (tier.kind === "cash") {
        cashPrizeLiabilityUsd += val;
      } else {
        nonCashRewardValueUsd += val;
      }
    }
  } else {
    cashPrizeLiabilityUsd = Math.max(0, c.prizePool);
  }

  const totalPrizeLiabilityUsd = cashPrizeLiabilityUsd + nonCashRewardValueUsd;
  const netMarginUsd = grossRevenueUsd - totalPrizeLiabilityUsd;
  const coverageRatioPct =
    totalPrizeLiabilityUsd > 0
      ? Math.round((grossRevenueUsd / totalPrizeLiabilityUsd) * 100)
      : 100;
  const breakEvenEntrants =
    entryFeeUsd > 0 ? Math.ceil(totalPrizeLiabilityUsd / entryFeeUsd) : null;

  const hasCap = typeof c.participantCap === "number" && c.participantCap > 0;
  const seatUtilizationPct = hasCap
    ? Math.min(100, Math.round((c.participants / c.participantCap!) * 100))
    : null;
  const remainingSeats = hasCap
    ? Math.max(0, c.participantCap! - c.participants)
    : null;

  return {
    entryFeeUsd,
    buyInRevenueUsd,
    estimatedResetsCount,
    resetRevenueUsd,
    grossRevenueUsd,
    cashPrizeLiabilityUsd,
    nonCashRewardValueUsd,
    totalPrizeLiabilityUsd,
    netMarginUsd,
    coverageRatioPct,
    breakEvenEntrants,
    seatUtilizationPct,
    remainingSeats,
  };
}

/* ------------------------------------------------------------------ */
/* Integrity & Qualification Checks                                    */
/* ------------------------------------------------------------------ */

export function countUnresolvedPayoutBandFlags(c: Competition): number {
  const entrants = c.warRoomEntrants ?? [];
  if (entrants.length === 0) return 0;
  const activeRanked = entrants
    .filter((e) => !e.disqualified)
    .sort((a, b) => b.returnPct - a.returnPct)
    .slice(0, Math.min(c.payoutPlaces, entrants.length));
  return activeRanked.filter((e) => e.suspiciousFlags.length > 0).length;
}

export function evaluateEntrantQualification(
  entrant: WarRoomEntrant,
  rules: string[],
): { qualified: boolean; reasons: string[] } {
  const parsed = parseStructuredRules(rules);
  const reasons: string[] = [];
  if (parsed.minTrades !== null && entrant.trades < parsed.minTrades) {
    reasons.push(`< min trades (${entrant.trades}/${parsed.minTrades})`);
  }
  if (
    parsed.maxOverallDdPct !== null &&
    entrant.drawdownPct > parsed.maxOverallDdPct
  ) {
    reasons.push(
      `DD > cap (${entrant.drawdownPct.toFixed(1)}%/${parsed.maxOverallDdPct}%)`,
    );
  }
  return {
    qualified: reasons.length === 0,
    reasons,
  };
}

/* ------------------------------------------------------------------ */
/* Portfolio KPIs & Filtering                                          */
/* ------------------------------------------------------------------ */

export interface PortfolioCompetitionKpis {
  total: number;
  active: number;
  upcoming: number;
  completed: number;
  totalParticipants: number;
  totalPrizePoolUsd: number;
  totalGrossRevenueUsd: number;
  pendingApprovalsCount: number;
  unresolvedIntegrityFlagsCount: number;
}

export function computePortfolioCompetitionKpis(
  list: Competition[],
): PortfolioCompetitionKpis {
  let active = 0;
  let upcoming = 0;
  let completed = 0;
  let totalParticipants = 0;
  let totalPrizePoolUsd = 0;
  let totalGrossRevenueUsd = 0;
  let pendingApprovalsCount = 0;
  let unresolvedIntegrityFlagsCount = 0;

  for (const c of list) {
    if (c.status === "active") active += 1;
    else if (c.status === "upcoming") upcoming += 1;
    else completed += 1;

    totalParticipants += c.participants;
    totalPrizePoolUsd += c.prizePool;
    totalGrossRevenueUsd += computeCompetitionEconomics(c).grossRevenueUsd;
    pendingApprovalsCount += c.entrants.filter(
      (e) => e.status === "pending",
    ).length;
    if (c.status !== "completed") {
      unresolvedIntegrityFlagsCount += countUnresolvedPayoutBandFlags(c);
    }
  }

  return {
    total: list.length,
    active,
    upcoming,
    completed,
    totalParticipants,
    totalPrizePoolUsd,
    totalGrossRevenueUsd,
    pendingApprovalsCount,
    unresolvedIntegrityFlagsCount,
  };
}

export function filterCompetitions(
  list: Competition[],
  status: Competition["status"] | "all",
  query: string,
): Competition[] {
  const byStatus =
    status === "all" ? list : list.filter((c) => c.status === status);
  const q = query.trim().toLowerCase();
  if (!q) return byStatus;
  return byStatus.filter((c) => {
    const syms = (c.allowedSymbols ?? []).join(" ").toLowerCase();
    return (
      c.name.toLowerCase().includes(q) ||
      c.id.toLowerCase().includes(q) ||
      c.tagline.toLowerCase().includes(q) ||
      syms.includes(q)
    );
  });
}

/* ------------------------------------------------------------------ */
/* Cloning & Date Shifting                                             */
/* ------------------------------------------------------------------ */

function shiftIsoDate(isoDate: string, days: number): string {
  const parsed = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) {
    const fallback = new Date();
    fallback.setUTCDate(fallback.getUTCDate() + days);
    return fallback.toISOString().slice(0, 10);
  }
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return parsed.toISOString().slice(0, 10);
}

export function buildCompetitionCloneDraft(
  source: Competition,
  nextId: string,
  shiftDays = 30,
): Competition {
  return {
    ...source,
    id: nextId,
    name: `${source.name} (Copy)`,
    status: "upcoming",
    participants: 0,
    registrationOpen: true,
    paused: false,
    winnersAnnounced: false,
    prizesDistributed: false,
    startDate: shiftIsoDate(source.startDate, shiftDays),
    endDate: shiftIsoDate(source.endDate, shiftDays),
    rules: [...source.rules],
    split: { ...source.split },
    allowedSymbols: source.allowedSymbols ? [...source.allowedSymbols] : undefined,
    prizeTiers: source.prizeTiers
      ? source.prizeTiers.map((t) => ({ ...t }))
      : undefined,
    entrants: [],
    leaderboard: [],
    winners: [],
    warRoomEntrants: undefined,
    prizeSettlement: undefined,
  };
}

/* ------------------------------------------------------------------ */
/* CSV Export Builders                                                 */
/* ------------------------------------------------------------------ */

export function buildStandingsCsvRows(
  c: Competition,
): Record<string, string | number>[] {
  if (c.warRoomEntrants && c.warRoomEntrants.length > 0) {
    const sorted = [...c.warRoomEntrants].sort((a, b) => {
      if (Boolean(a.disqualified) !== Boolean(b.disqualified)) {
        return a.disqualified ? 1 : -1;
      }
      return b.returnPct - a.returnPct;
    });
    let rankCounter = 0;
    return sorted.map((e) => {
      const qual = evaluateEntrantQualification(e, c.rules);
      const rank = e.disqualified ? "DQ" : ++rankCounter;
      return {
        Competition: c.id,
        Rank: rank,
        Trader: e.trader,
        Login: e.login,
        "Equity ($)": e.equity,
        "Return (%)": Number(e.returnPct.toFixed(2)),
        "Max DD (%)": Number(e.drawdownPct.toFixed(2)),
        Trades: e.trades,
        Qualified: e.disqualified ? "No (DQ)" : qual.qualified ? "Yes" : "No",
        "Integrity Flags":
          e.suspiciousFlags.join(", ") ||
          (e.disqualified
            ? `${e.disqualifyReasonCode ?? "Disqualified"}`
            : "Clean"),
      };
    });
  }

  return c.leaderboard.map((row) => ({
    Competition: c.id,
    Rank: row.rank,
    Trader: row.trader,
    "Return (%)": row.score,
    "Prize ($)": row.prizeAmount,
  }));
}

export function buildSettlementCsvRows(
  c: Competition,
): Record<string, string | number>[] {
  if (!c.prizeSettlement) return [];
  return c.prizeSettlement.allocations.map((a) => ({
    Competition: c.id,
    "Competition Name": c.name,
    "Settled At": c.prizeSettlement!.settledAt,
    "Settled By": c.prizeSettlement!.settledBy,
    Rank: a.rank,
    Trader: a.trader,
    "Reward Kind": a.kind,
    "Reward Label": a.rewardLabel,
    "Cash Paid ($)": a.cashUsd,
  }));
}
