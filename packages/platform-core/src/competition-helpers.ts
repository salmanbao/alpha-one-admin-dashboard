export type CompetitionStatus = "live" | "upcoming" | "completed";

export type CompetitionSortBy =
  | "recommended"
  | "prize_desc"
  | "entrants_desc"
  | "my_rank";

export interface CompetitionStandingRow {
  rank: number;
  handle: string;
  country: string;
  returnPct: number;
  equityUsd: number;
  maxDrawdownPct: number;
  winRatePct: number;
  profitFactor: number;
  tradesCount: number;
  isSelf?: boolean;
}

export interface CompetitionFilterable {
  id: string;
  title: string;
  subtitle?: string;
  monthLabel: string;
  prizePoolUsd: number;
  entrants: number;
  status: CompetitionStatus;
  joined: boolean;
  myRank?: number;
  myReturnPct?: number;
  rulesSummary: string;
  allowedInstruments?: string;
}

export interface CompetitionPercentileSummary {
  rank: number;
  entrants: number;
  topPct: number;
  tierLabel: string;
}

export function computeCompetitionPercentile(
  rank?: number,
  entrants?: number,
): CompetitionPercentileSummary {
  const safeEntrants = Math.max(1, Math.floor(entrants ?? 1));
  const safeRank = Math.min(safeEntrants, Math.max(1, Math.floor(rank ?? safeEntrants)));
  const rawPct = (safeRank / safeEntrants) * 100;
  const topPct = Number(Math.max(0.1, rawPct).toFixed(1));

  let tierLabel = "Main Field";
  if (safeRank <= 10) {
    tierLabel = "Prize Cutoff Zone";
  } else if (topPct <= 5) {
    tierLabel = "Top 5% Contender";
  } else if (topPct <= 15) {
    tierLabel = "Top 15% Finisher";
  } else if (topPct <= 35) {
    tierLabel = "Upper Bracket";
  }

  return {
    rank: safeRank,
    entrants: safeEntrants,
    topPct,
    tierLabel,
  };
}

export function filterAndSortCompetitions<T extends CompetitionFilterable>(
  items: readonly T[],
  options: {
    status?: "all" | CompetitionStatus;
    query?: string;
    joinedOnly?: boolean;
    sortBy?: CompetitionSortBy;
  } = {},
): T[] {
  const {
    status = "all",
    query = "",
    joinedOnly = false,
    sortBy = "recommended",
  } = options;

  const q = query.trim().toLowerCase();

  const filtered = items.filter((item) => {
    if (status !== "all" && item.status !== status) return false;
    if (joinedOnly && !item.joined) return false;
    if (q) {
      const haystack = `${item.title} ${item.subtitle ?? ""} ${item.rulesSummary} ${item.allowedInstruments ?? ""} ${item.monthLabel}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  const statusOrder: Record<CompetitionStatus, number> = {
    live: 0,
    upcoming: 1,
    completed: 2,
  };

  return [...filtered].sort((a, b) => {
    if (sortBy === "prize_desc") {
      return b.prizePoolUsd - a.prizePoolUsd;
    }
    if (sortBy === "entrants_desc") {
      return b.entrants - a.entrants;
    }
    if (sortBy === "my_rank") {
      const rankA = a.joined && a.myRank ? a.myRank : Number.MAX_SAFE_INTEGER;
      const rankB = b.joined && b.myRank ? b.myRank : Number.MAX_SAFE_INTEGER;
      if (rankA !== rankB) return rankA - rankB;
      return statusOrder[a.status] - statusOrder[b.status];
    }
    // recommended: live joined first, then live, upcoming, completed, then prize desc
    if (statusOrder[a.status] !== statusOrder[b.status]) {
      return statusOrder[a.status] - statusOrder[b.status];
    }
    if (a.joined !== b.joined) return a.joined ? -1 : 1;
    return b.prizePoolUsd - a.prizePoolUsd;
  });
}

export interface PrizeCutoffGapResult {
  inPrizeZone: boolean;
  cutoffRank: number;
  cutoffReturnPct: number;
  gapPct: number;
  rankGap: number;
}

export function computePrizeCutoffGap(
  myRank: number | undefined,
  myReturnPct: number | undefined,
  standings: readonly CompetitionStandingRow[],
  prizeSpotsPaid: number,
): PrizeCutoffGapResult {
  const safeCutoffRank = Math.max(1, Math.floor(prizeSpotsPaid));
  const sorted = [...standings].sort((a, b) => a.rank - b.rank);
  const cutoffRow =
    sorted.find((r) => r.rank >= safeCutoffRank) ??
    sorted[sorted.length - 1];

  const cutoffReturnPct = cutoffRow ? cutoffRow.returnPct : 0;
  const currentRank = myRank ?? Number.MAX_SAFE_INTEGER;
  const currentReturn = myReturnPct ?? 0;

  const inPrizeZone = currentRank <= safeCutoffRank;
  const gapPct = inPrizeZone
    ? Number(Math.max(0, currentReturn - cutoffReturnPct).toFixed(2))
    : Number(Math.max(0, cutoffReturnPct - currentReturn).toFixed(2));
  const rankGap = inPrizeZone ? 0 : Math.max(0, currentRank - safeCutoffRank);

  return {
    inPrizeZone,
    cutoffRank: safeCutoffRank,
    cutoffReturnPct,
    gapPct,
    rankGap,
  };
}

export function validateCompetitionAction(
  comp: { status: CompetitionStatus; joined: boolean },
  action: "join" | "withdraw",
): { ok: true } | { ok: false; reason: string } {
  if (action === "join") {
    if (comp.status === "completed") {
      return {
        ok: false,
        reason: "Registration is closed for completed tournaments.",
      };
    }
    if (comp.joined) {
      return {
        ok: false,
        reason: "You are already registered in this tournament.",
      };
    }
    return { ok: true };
  }

  if (comp.status === "completed") {
    return {
      ok: false,
      reason: "Completed tournament entries are permanently archived.",
    };
  }
  if (!comp.joined) {
    return {
      ok: false,
      reason: "You are not currently entered in this tournament.",
    };
  }
  return { ok: true };
}
