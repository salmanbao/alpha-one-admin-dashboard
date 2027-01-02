/**
 * Pure SSR-safe domain logic for the Correlation Clusters collusion workbench
 * (`?view=correlation-clusters`).
 *
 * Enriches derived clusters from `src/lib/clusters-store.ts` with financial
 * exposure rollups (combined capital, pending & realized payouts), typology
 * classification, 0–99 collusion risk scoring, timing-overlap matrices,
 * tenant-safe ops overrides, unified filtering/sorting, validation, and CSV export.
 */

import type {
  ClusterCase,
  ClusterNote,
  ClusterSignal,
} from "@/lib/clusters-store";
import type {
  Payout,
  Position,
  Trader,
  TradingAccount,
} from "@/lib/platform/mock-data";

export type CollusionTypology =
  | "funded_hedging_ring"
  | "pass_farm_syndicate"
  | "payout_method_ring"
  | "coordinated_group"
  | "single_signal_watch";

export type ClusterEnforcementState =
  | "none"
  | "quarantined"
  | "banned_blacklisted";

export type ClusterRiskTier = "critical" | "high" | "medium" | "low";

export type ClusterSortKey =
  | "score_desc"
  | "exposure_desc"
  | "pending_payouts_desc"
  | "signals_desc"
  | "accounts_desc";

export interface CorrelationPolicy {
  minSignalsToEscalate: number;
  criticalScoreThreshold: number;
  highPendingPayoutUsd: number;
}

export const DEFAULT_CORRELATION_POLICY: CorrelationPolicy = {
  minSignalsToEscalate: 2,
  criticalScoreThreshold: 75,
  highPendingPayoutUsd: 5000,
};

export interface ClusterOpsOverride {
  statusOverride?: ClusterCase["status"];
  enforcement?: ClusterEnforcementState;
  escalatedCaseId?: string;
  extraNotes?: ClusterNote[];
  updatedAt?: string;
  actor?: string;
}

export interface ClusterTimingOverlapRow {
  accA: string;
  accB: string;
  sym: string;
  deltaMs: number;
  pattern: string;
  ratio: string;
}

export interface ClusterMemberDetail {
  accountId: string;
  login: string;
  traderId: string;
  traderName: string;
  email: string;
  phase: string;
  balance: number;
  pendingPayoutUsd: number;
}

export interface EnrichedClusterRecord {
  cluster: ClusterCase;
  effectiveStatus: ClusterCase["status"];
  enforcement: ClusterEnforcementState;
  typology: CollusionTypology;
  collusionScore: number;
  riskTier: ClusterRiskTier;
  distinctTradersCount: number;
  fundedAccountsCount: number;
  combinedBalanceUsd: number;
  pendingPayoutsUsd: number;
  realizedPayoutsUsd: number;
  allNotes: ClusterNote[];
  escalatedCaseId: string | null;
  hasFraudFlag: boolean;
  timingOverlapRows: ClusterTimingOverlapRow[];
  memberDetails: ClusterMemberDetail[];
}

export interface CorrelationClustersReport {
  records: EnrichedClusterRecord[];
  totalClusters: number;
  candidateCount: number;
  multiSignalCount: number;
  escalatedCount: number;
  dismissedCount: number;
  totalPendingPayoutsAtRiskUsd: number;
  totalCombinedCapitalUsd: number;
  quarantinedOrBannedCount: number;
}

function hashStr(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function typologyLabel(t: CollusionTypology): string {
  switch (t) {
    case "funded_hedging_ring":
      return "Funded Hedging Ring";
    case "pass_farm_syndicate":
      return "Pass-Farm Syndicate";
    case "payout_method_ring":
      return "Payout Method Ring";
    case "coordinated_group":
      return "Coordinated Group";
    case "single_signal_watch":
    default:
      return "Single-Signal Watch";
  }
}

export function enforcementLabel(e: ClusterEnforcementState): string {
  switch (e) {
    case "banned_blacklisted":
      return "Banned & Blacklisted";
    case "quarantined":
      return "Quarantined";
    case "none":
    default:
      return "None";
  }
}

export function buildCorrelationClustersReport(input: {
  clusters: ClusterCase[];
  accounts: TradingAccount[];
  traders: Trader[];
  payouts: Payout[];
  positions: Position[];
  overridesByClusterId: Record<string, ClusterOpsOverride>;
  fraudFlaggedIds: Set<string>;
  policy: CorrelationPolicy;
}): CorrelationClustersReport {
  const {
    clusters,
    accounts,
    traders,
    payouts,
    positions,
    overridesByClusterId,
    fraudFlaggedIds,
    policy,
  } = input;

  const accountById = new Map(accounts.map((a) => [a.id, a]));
  const accountByLogin = new Map(accounts.map((a) => [a.login, a]));
  const traderById = new Map(traders.map((t) => [t.id, t]));

  // Aggregate payouts by traderId and accountId
  const pendingByTrader = new Map<string, number>();
  const paidByTrader = new Map<string, number>();
  for (const p of payouts) {
    if (
      p.status === "pending" ||
      p.status === "approved" ||
      p.status === "processing"
    ) {
      pendingByTrader.set(
        p.traderId,
        (pendingByTrader.get(p.traderId) ?? 0) + p.amount,
      );
    } else if (p.status === "paid") {
      paidByTrader.set(
        p.traderId,
        (paidByTrader.get(p.traderId) ?? 0) + p.amount,
      );
    }
  }

  let candidateCount = 0;
  let multiSignalCount = 0;
  let escalatedCount = 0;
  let dismissedCount = 0;
  let totalPendingPayoutsAtRiskUsd = 0;
  let totalCombinedCapitalUsd = 0;
  let quarantinedOrBannedCount = 0;

  const records: EnrichedClusterRecord[] = clusters.map((cluster) => {
    const ov = overridesByClusterId[cluster.id];
    const effectiveStatus: ClusterCase["status"] =
      ov?.statusOverride ?? cluster.status;
    const enforcement: ClusterEnforcementState = ov?.enforcement ?? "none";

    const memberDetails: ClusterMemberDetail[] = cluster.accountLogins.map(
      (login, idx) => {
        const rawId = cluster.accountIds[idx] ?? login;
        const acc = accountById.get(rawId) ?? accountByLogin.get(login);
        const traderId =
          acc?.traderId ?? cluster.traderIds[idx] ?? rawId;
        const trader = traderById.get(traderId);
        const traderName =
          trader?.name ?? acc?.traderName ?? cluster.traderNames[idx] ?? login;
        const email =
          trader?.email ??
          `${traderName.toLowerCase().replace(/[^a-z0-9]+/g, ".")}@unmatched-trader.local`;
        return {
          accountId: acc?.id ?? rawId,
          login: acc?.login ?? login,
          traderId,
          traderName,
          email,
          phase: acc?.phase ?? "phase-1",
          balance: acc?.balance ?? 0,
          pendingPayoutUsd: round2(pendingByTrader.get(traderId) ?? 0),
        };
      },
    );

    const uniqueTraders = new Set(memberDetails.map((m) => m.traderId));
    const distinctTradersCount = uniqueTraders.size;
    const fundedAccountsCount = memberDetails.filter(
      (m) => m.phase === "funded",
    ).length;
    const combinedBalanceUsd = round2(
      memberDetails.reduce((s, m) => s + m.balance, 0),
    );

    let pendingPayoutsUsd = 0;
    let realizedPayoutsUsd = 0;
    for (const tid of uniqueTraders) {
      pendingPayoutsUsd += pendingByTrader.get(tid) ?? 0;
      realizedPayoutsUsd += paidByTrader.get(tid) ?? 0;
    }
    pendingPayoutsUsd = round2(pendingPayoutsUsd);
    realizedPayoutsUsd = round2(realizedPayoutsUsd);

    const signals = cluster.signals;
    let typology: CollusionTypology;
    if (signals.length < policy.minSignalsToEscalate) {
      typology = "single_signal_watch";
    } else if (signals.includes("mirrored-fills") && fundedAccountsCount > 0) {
      typology = "funded_hedging_ring";
    } else if (signals.includes("method-reuse")) {
      typology = "payout_method_ring";
    } else if (
      signals.includes("ip-overlap") &&
      (signals.includes("shared-referral") ||
        signals.includes("mirrored-fills"))
    ) {
      typology = "pass_farm_syndicate";
    } else {
      typology = "coordinated_group";
    }

    let rawScore = signals.length * 22;
    if (signals.includes("mirrored-fills")) rawScore += 18;
    if (signals.includes("method-reuse")) rawScore += 15;
    if (fundedAccountsCount > 0) rawScore += 12;
    if (pendingPayoutsUsd >= policy.highPendingPayoutUsd) rawScore += 10;
    const collusionScore = Math.max(10, Math.min(99, rawScore));

    let riskTier: ClusterRiskTier = "low";
    if (collusionScore >= policy.criticalScoreThreshold) {
      riskTier = "critical";
    } else if (collusionScore >= 55) {
      riskTier = "high";
    } else if (collusionScore >= 35) {
      riskTier = "medium";
    }

    // Timing overlap matrix for mirrored-fill clusters
    const timingOverlapRows: ClusterTimingOverlapRow[] = [];
    if (
      signals.includes("mirrored-fills") &&
      cluster.accountLogins.length >= 2
    ) {
      const accA = cluster.accountLogins[0];
      const accB = cluster.accountLogins[1];
      const accIdSet = new Set(cluster.accountIds);
      const linkedPos = positions.filter((p) => accIdSet.has(p.accountId));
      const evidenceSymbols = Array.from(
        new Set(
          cluster.evidence
            .join(" ")
            .match(
              /\b(EURUSD|GBPUSD|USDJPY|XAUUSD|NAS100|US30|BTCUSD|ETHUSD)\b/g,
            ) ?? [],
        ),
      );
      const symbols = Array.from(
        new Set([
          ...linkedPos.map((p) => p.symbol),
          ...evidenceSymbols,
          ...(evidenceSymbols.length === 0 && linkedPos.length === 0
            ? ["EURUSD"]
            : []),
        ]),
      ).slice(0, 4);

      symbols.forEach((sym, idx) => {
        const seed = hashStr(`${cluster.id}:${sym}:${idx}`);
        const deltaMs = 65 + (seed % 380);
        const lotA = (0.5 + (seed % 5) * 0.5).toFixed(2);
        const isOpposing = seed % 3 !== 0;
        timingOverlapRows.push({
          accA,
          accB,
          sym,
          deltaMs,
          pattern: isOpposing
            ? "BUY vs SELL (Opposing Hedge)"
            : "BUY vs BUY (Mirrored Copy)",
          ratio: `${lotA} : ${lotA}`,
        });
      });
    }

    // Merge base notes + extra tenant-safe ops notes
    const seenNoteIds = new Set(cluster.notes.map((n) => n.id));
    const allNotes = [
      ...cluster.notes,
      ...(ov?.extraNotes ?? []).filter((n) => !seenNoteIds.has(n.id)),
    ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));

    if (effectiveStatus === "candidate") {
      candidateCount += 1;
      if (signals.length >= policy.minSignalsToEscalate) {
        multiSignalCount += 1;
      }
      totalPendingPayoutsAtRiskUsd += pendingPayoutsUsd;
    } else if (effectiveStatus === "escalated") {
      escalatedCount += 1;
      totalPendingPayoutsAtRiskUsd += pendingPayoutsUsd;
    } else if (effectiveStatus === "dismissed") {
      dismissedCount += 1;
    }
    if (enforcement !== "none") quarantinedOrBannedCount += 1;
    totalCombinedCapitalUsd += combinedBalanceUsd;

    return {
      cluster,
      effectiveStatus,
      enforcement,
      typology,
      collusionScore,
      riskTier,
      distinctTradersCount,
      fundedAccountsCount,
      combinedBalanceUsd,
      pendingPayoutsUsd,
      realizedPayoutsUsd,
      allNotes,
      escalatedCaseId: ov?.escalatedCaseId ?? null,
      hasFraudFlag: fraudFlaggedIds.has(cluster.id),
      timingOverlapRows,
      memberDetails,
    };
  });

  records.sort((a, b) => b.collusionScore - a.collusionScore);

  return {
    records,
    totalClusters: records.length,
    candidateCount,
    multiSignalCount,
    escalatedCount,
    dismissedCount,
    totalPendingPayoutsAtRiskUsd: round2(totalPendingPayoutsAtRiskUsd),
    totalCombinedCapitalUsd: round2(totalCombinedCapitalUsd),
    quarantinedOrBannedCount,
  };
}

export function filterAndSortClusters(
  records: EnrichedClusterRecord[],
  filters: {
    search: string;
    status: "all" | ClusterCase["status"];
    signal: "all" | ClusterSignal;
    typology: "all" | CollusionTypology;
    multiSignalOnly: boolean;
    sortKey: ClusterSortKey;
  },
): EnrichedClusterRecord[] {
  const q = filters.search.trim().toLowerCase();

  const filtered = records.filter((r) => {
    if (filters.status !== "all" && r.effectiveStatus !== filters.status) {
      return false;
    }
    if (filters.signal !== "all" && !r.cluster.signals.includes(filters.signal)) {
      return false;
    }
    if (filters.typology !== "all" && r.typology !== filters.typology) {
      return false;
    }
    if (filters.multiSignalOnly && r.cluster.signals.length < 2) return false;
    if (q) {
      const hay = [
        r.cluster.id,
        r.cluster.accountLogins.join(" "),
        r.cluster.traderNames.join(" "),
        r.cluster.evidence.join(" "),
        r.typology,
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    switch (filters.sortKey) {
      case "exposure_desc":
        return b.combinedBalanceUsd - a.combinedBalanceUsd;
      case "pending_payouts_desc":
        return b.pendingPayoutsUsd - a.pendingPayoutsUsd;
      case "signals_desc":
        return b.cluster.signals.length - a.cluster.signals.length;
      case "accounts_desc":
        return b.cluster.accountLogins.length - a.cluster.accountLogins.length;
      case "score_desc":
      default:
        return b.collusionScore - a.collusionScore;
    }
  });
  return sorted;
}

export function validateClusterReason(reason: string): string | null {
  if (reason.trim().length < 8) {
    return "Provide a compliance rationale of at least 8 characters.";
  }
  return null;
}

export function validateCorrelationPolicy(
  policy: CorrelationPolicy,
): string | null {
  if (
    !Number.isInteger(policy.minSignalsToEscalate) ||
    policy.minSignalsToEscalate < 1 ||
    policy.minSignalsToEscalate > 4
  ) {
    return "Minimum signals to escalate must be between 1 and 4.";
  }
  if (
    !Number.isInteger(policy.criticalScoreThreshold) ||
    policy.criticalScoreThreshold < 40 ||
    policy.criticalScoreThreshold > 99
  ) {
    return "Critical score threshold must be between 40 and 99.";
  }
  if (
    !Number.isFinite(policy.highPendingPayoutUsd) ||
    policy.highPendingPayoutUsd < 0
  ) {
    return "High pending payout threshold must be >= 0.";
  }
  return null;
}

export function buildClustersCsvRows(
  records: EnrichedClusterRecord[],
): Record<string, string | number>[] {
  return records.map((r) => ({
    ClusterID: r.cluster.id,
    Status: r.effectiveStatus,
    Enforcement: r.enforcement,
    Typology: r.typology,
    CollusionScore: r.collusionScore,
    RiskTier: r.riskTier,
    Signals: r.cluster.signals.join("; "),
    Accounts: r.cluster.accountLogins.join("; "),
    DistinctTraders: r.distinctTradersCount,
    FundedAccounts: r.fundedAccountsCount,
    CombinedBalanceUSD: r.combinedBalanceUsd,
    PendingPayoutsUSD: r.pendingPayoutsUsd,
    RealizedPayoutsUSD: r.realizedPayoutsUsd,
    InFraudQueue: r.hasFraudFlag ? "YES" : "NO",
    EscalatedCaseID: r.escalatedCaseId ?? "",
    EvidenceCount: r.cluster.evidence.length,
  }));
}
