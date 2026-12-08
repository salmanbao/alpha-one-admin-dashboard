export type LeaderboardTierFilter = "ALL" | "Funded Live" | "Evaluation" | "CONSISTENT";
export type LeaderboardRegionFilter = "ALL" | "US" | "UK" | "EU" | "APAC";
export type LeaderboardSortBy = "return_desc" | "pf_desc" | "consistency_asc" | "gain_desc";

export interface LeaderboardEntryRecord {
  rank: number;
  handle: string;
  country: string;
  tier: "Funded Live" | "Evaluation";
  returnPct: number;
  winRate: string;
  profitFactor: number;
  consistencyPct: number;
  payoutsCount: number;
  profitUsd: number;
  isSelf?: boolean;
}

export interface LeaderboardSummaryMetrics {
  leaderReturnPct: number;
  leaderHandle: string;
  medianProfitFactor: number;
  avgWinRatePct: number;
  consistentCount: number;
}

export interface LeaderboardGapMetrics {
  gapToLeaderPct: number;
  gapToPodiumPct: number;
  podiumThresholdPct: number;
  progressToLeaderPct: number;
}

const EU_COUNTRIES = new Set(["SE", "DE", "CH", "NL", "PL", "AT", "FR"]);
const APAC_ME_COUNTRIES = new Set(["JP", "AE", "SG", "AU"]);

export function matchesLeaderboardRegion(
  country: string,
  regionFilter: LeaderboardRegionFilter,
): boolean {
  if (regionFilter === "ALL") return true;
  const code = country.trim().toUpperCase();
  if (regionFilter === "US") return code === "US" || code === "CA";
  if (regionFilter === "UK") return code === "UK" || code === "GB";
  if (regionFilter === "EU") return EU_COUNTRIES.has(code);
  if (regionFilter === "APAC") return APAC_ME_COUNTRIES.has(code);
  return true;
}

export function filterAndSortLeaderboard<T extends LeaderboardEntryRecord>(
  entries: T[],
  options: {
    tierFilter: LeaderboardTierFilter;
    regionFilter?: LeaderboardRegionFilter;
    query?: string;
    sortBy?: LeaderboardSortBy;
  },
): T[] {
  const {
    tierFilter,
    regionFilter = "ALL",
    query = "",
    sortBy = "return_desc",
  } = options;
  const normalizedQuery = query.trim().toLowerCase();

  const filtered = entries.filter((entry) => {
    if (tierFilter === "Funded Live" && entry.tier !== "Funded Live") return false;
    if (tierFilter === "Evaluation" && entry.tier !== "Evaluation") return false;
    if (tierFilter === "CONSISTENT" && entry.consistencyPct > 33) return false;
    if (!matchesLeaderboardRegion(entry.country, regionFilter)) return false;
    if (
      normalizedQuery &&
      !`${entry.handle} ${entry.country} ${entry.tier} #${entry.rank}`
        .toLowerCase()
        .includes(normalizedQuery)
    ) {
      return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    if (sortBy === "pf_desc") {
      return b.profitFactor - a.profitFactor || b.returnPct - a.returnPct;
    }
    if (sortBy === "consistency_asc") {
      return a.consistencyPct - b.consistencyPct || b.returnPct - a.returnPct;
    }
    if (sortBy === "gain_desc") {
      return b.profitUsd - a.profitUsd || b.returnPct - a.returnPct;
    }
    return a.rank - b.rank || b.returnPct - a.returnPct;
  });
}

export function summarizeLeaderboardField(
  entries: LeaderboardEntryRecord[],
): LeaderboardSummaryMetrics {
  if (entries.length === 0) {
    return {
      leaderReturnPct: 0,
      leaderHandle: "—",
      medianProfitFactor: 0,
      avgWinRatePct: 0,
      consistentCount: 0,
    };
  }

  const byReturn = [...entries].sort((a, b) => b.returnPct - a.returnPct);
  const sortedPfs = [...entries].map((e) => e.profitFactor).sort((a, b) => a - b);
  const mid = Math.floor(sortedPfs.length / 2);
  const medianProfitFactor =
    sortedPfs.length % 2 === 0
      ? Number(((sortedPfs[mid - 1] + sortedPfs[mid]) / 2).toFixed(2))
      : Number(sortedPfs[mid].toFixed(2));

  const winRates = entries.map((e) => Number.parseFloat(e.winRate) || 0);
  const avgWinRatePct = Number(
    (winRates.reduce((sum, val) => sum + val, 0) / winRates.length).toFixed(1),
  );

  return {
    leaderReturnPct: byReturn[0].returnPct,
    leaderHandle: byReturn[0].handle,
    medianProfitFactor,
    avgWinRatePct,
    consistentCount: entries.filter((e) => e.consistencyPct <= 33).length,
  };
}

export function computeLeaderboardGap(
  selfEntry: LeaderboardEntryRecord,
  rankedBoard: LeaderboardEntryRecord[],
): LeaderboardGapMetrics {
  const sorted = [...rankedBoard].sort((a, b) => b.returnPct - a.returnPct);
  const leaderPct = sorted[0]?.returnPct ?? selfEntry.returnPct;
  const podiumPct = sorted[2]?.returnPct ?? sorted[sorted.length - 1]?.returnPct ?? selfEntry.returnPct;

  const gapToLeaderPct = Number(Math.max(0, leaderPct - selfEntry.returnPct).toFixed(1));
  const gapToPodiumPct = Number(Math.max(0, podiumPct - selfEntry.returnPct).toFixed(1));
  const progressToLeaderPct =
    leaderPct > 0
      ? Math.max(0, Math.min(100, Math.round((selfEntry.returnPct / leaderPct) * 100)))
      : 0;

  return {
    gapToLeaderPct,
    gapToPodiumPct,
    podiumThresholdPct: podiumPct,
    progressToLeaderPct,
  };
}
