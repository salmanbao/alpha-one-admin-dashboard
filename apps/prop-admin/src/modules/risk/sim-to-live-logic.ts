/**
 * Pure SSR-safe domain logic for the Sim-to-Live Graduation & A-Book Desk
 * (`?view=sim-to-live-desk`).
 *
 * Replaces hardcoded trigger toasts and static P&L strings with:
 * - Persisted graduation trigger policy
 * - 5-point A-Book compliance readiness gate (payouts/profit, breach record,
 *   zero collusion cluster linkage, Risk Desk interview, live LP agreement)
 * - Routing book modes (Shadow Copy 0x, Hybrid 50%, Full A-Book 100%, Demoted Sim)
 * - LP venue margin utilization & concentration rollups
 * - Live nomination candidates from qualifying tenant funded accounts
 */

import type { LiveGraduationRecord } from "@pfaas/platform-core";
import type {
  Breach,
  Payout,
  Trader,
  TradingAccount,
} from "@/lib/platform/mock-data";

export type RoutingBookMode =
  | "shadow_copy"
  | "hybrid_50"
  | "full_abook_100"
  | "demoted_sim";

export type ReadinessGateStatus = "ready" | "needs_review" | "blocked";

export type SimToLiveSortKey =
  | "capital_desc"
  | "profit_desc"
  | "payouts_desc"
  | "readiness";

export interface GraduationTriggerPolicy {
  minPayouts: number;
  minNetProfitPct: number;
  maxOpenBreachesAllowed: number;
  requireInterviewComplete: boolean;
  defaultMaxLiveAllocationUsd: number;
}

export const DEFAULT_GRADUATION_TRIGGER_POLICY: GraduationTriggerPolicy = {
  minPayouts: 3,
  minNetProfitPct: 15,
  maxOpenBreachesAllowed: 0,
  requireInterviewComplete: true,
  defaultMaxLiveAllocationUsd: 200_000,
};

export interface GraduationOpsExtension {
  routingMode: RoutingBookMode;
  hedgeMultiplier: number;
  interviewCompleted: boolean;
  agreementSigned: boolean;
  deferredReason?: string;
  demotedReason?: string;
  updatedAt?: string;
  actor?: string;
}

export const LP_VENUE_CATALOG: Array<{
  venue: string;
  shortName: string;
  creditLineUsd: number;
  avgRttMs: number;
}> = [
  {
    venue: "LMAX Institutional LD4 (A-Book STP)",
    shortName: "LMAX LD4",
    creditLineUsd: 2_500_000,
    avgRttMs: 0.8,
  },
  {
    venue: "PrimeXM Equinix NY4 (A-Book)",
    shortName: "PrimeXM NY4",
    creditLineUsd: 2_000_000,
    avgRttMs: 1.4,
  },
  {
    venue: "Finalto Institutional FIX 4.4",
    shortName: "Finalto FIX",
    creditLineUsd: 1_500_000,
    avgRttMs: 1.9,
  },
  {
    venue: "Cboe FX Direct Prime",
    shortName: "Cboe FX",
    creditLineUsd: 2_000_000,
    avgRttMs: 1.1,
  },
];

export interface LpVenueSummary {
  venue: string;
  shortName: string;
  activeTraders: number;
  allocatedCapitalUsd: number;
  creditLineUsd: number;
  utilizationPct: number;
  avgRttMs: number;
}

export interface ReadinessCheckItem {
  label: string;
  passed: boolean;
  detail: string;
}

export interface EnrichedGraduationRecord {
  record: LiveGraduationRecord;
  routingMode: RoutingBookMode;
  hedgeMultiplier: number;
  effectiveLpExposureUsd: number;
  interviewCompleted: boolean;
  agreementSigned: boolean;
  hasBreachOrClusterBlock: boolean;
  meetsTriggerThresholds: boolean;
  readinessStatus: ReadinessGateStatus;
  readinessChecks: ReadinessCheckItem[];
  estimatedLivePnlUsd: number;
  estimatedSimOffsetUsd: number;
  demotedReason: string | null;
  deferredReason: string | null;
}

export interface NominationCandidate {
  traderId: string;
  traderName: string;
  traderEmail: string;
  accountId: string;
  accountLogin: string;
  accountBalance: number;
  paidPayoutsCount: number;
  netProfitPct: number;
  alreadyInPipeline: boolean;
}

export interface SimToLiveDeskReport {
  records: EnrichedGraduationRecord[];
  venueSummaries: LpVenueSummary[];
  nominationCandidates: NominationCandidate[];
  activeLiveTradersCount: number;
  totalAllocatedCapitalUsd: number;
  totalEffectiveLpExposureUsd: number;
  eligibleOrInvitedCount: number;
  readyToActivateCount: number;
  blockedByRiskCount: number;
  totalEstimatedLivePnlUsd: number;
  totalEstimatedSimOffsetUsd: number;
  topVenueName: string;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function routingModeLabel(m: RoutingBookMode): string {
  switch (m) {
    case "full_abook_100":
      return "Full A-Book (100%)";
    case "hybrid_50":
      return "Hybrid (50% STP)";
    case "shadow_copy":
      return "Shadow Copy (0%)";
    case "demoted_sim":
    default:
      return "Demoted (Sim / B-Book)";
  }
}

export function hedgeMultiplierForMode(mode: RoutingBookMode): number {
  switch (mode) {
    case "full_abook_100":
      return 1;
    case "hybrid_50":
      return 0.5;
    case "shadow_copy":
    case "demoted_sim":
    default:
      return 0;
  }
}

export function buildSimToLiveReport(input: {
  records: LiveGraduationRecord[];
  extensionsById: Record<string, GraduationOpsExtension>;
  policy: GraduationTriggerPolicy;
  accounts: TradingAccount[];
  traders: Trader[];
  payouts: Payout[];
  breaches: Breach[];
  clusterTraderIds: Set<string>;
}): SimToLiveDeskReport {
  const {
    records,
    extensionsById,
    policy,
    accounts,
    traders,
    payouts,
    breaches,
    clusterTraderIds,
  } = input;

  const openCriticalBreachesByTrader = new Map<string, number>();
  for (const b of breaches) {
    if (b.status === "open" && b.severity === "critical") {
      openCriticalBreachesByTrader.set(
        b.traderId,
        (openCriticalBreachesByTrader.get(b.traderId) ?? 0) + 1,
      );
    }
  }

  let activeLiveTradersCount = 0;
  let totalAllocatedCapitalUsd = 0;
  let totalEffectiveLpExposureUsd = 0;
  let eligibleOrInvitedCount = 0;
  let readyToActivateCount = 0;
  let blockedByRiskCount = 0;
  let totalEstimatedLivePnlUsd = 0;
  let totalEstimatedSimOffsetUsd = 0;

  const venueAllocMap = new Map<string, { traders: number; capital: number }>();
  for (const v of LP_VENUE_CATALOG) {
    venueAllocMap.set(v.venue, { traders: 0, capital: 0 });
  }

  const enriched: EnrichedGraduationRecord[] = records.map((record) => {
    const ext = extensionsById[record.id];
    const defaultMode: RoutingBookMode =
      record.status === "live_active" ? "full_abook_100" : "hybrid_50";
    const routingMode: RoutingBookMode = ext?.routingMode ?? defaultMode;
    const hedgeMultiplier =
      ext?.hedgeMultiplier ?? hedgeMultiplierForMode(routingMode);

    const interviewCompleted =
      ext?.interviewCompleted ??
      (record.status === "accepted" || record.status === "live_active");
    const agreementSigned =
      ext?.agreementSigned ??
      (record.status === "accepted" || record.status === "live_active");

    const meetsTriggerThresholds =
      record.completedPayouts >= policy.minPayouts &&
      record.netProfitPct >= policy.minNetProfitPct;

    const openBreaches = openCriticalBreachesByTrader.get(record.traderId) ?? 0;
    const breachGatePassed = openBreaches <= policy.maxOpenBreachesAllowed;
    const clusterGatePassed = !clusterTraderIds.has(record.traderId);
    const interviewGatePassed =
      !policy.requireInterviewComplete || interviewCompleted;

    const readinessChecks: ReadinessCheckItem[] = [
      {
        label: "Trigger Thresholds",
        passed: meetsTriggerThresholds,
        detail: `${record.completedPayouts}/${policy.minPayouts} payouts · +${record.netProfitPct}%/${policy.minNetProfitPct}% net`,
      },
      {
        label: "Clean Breach Record",
        passed: breachGatePassed,
        detail: breachGatePassed
          ? `${openBreaches} open critical breaches`
          : `${openBreaches} open critical breach(es) exceed limit`,
      },
      {
        label: "Zero Collusion Linkage",
        passed: clusterGatePassed,
        detail: clusterGatePassed
          ? "No active cluster overlap"
          : "Linked to active Correlation Cluster",
      },
      {
        label: "Risk Desk Interview",
        passed: interviewGatePassed,
        detail: interviewCompleted
          ? "Interview completed"
          : policy.requireInterviewComplete
            ? "Pending Risk Desk briefing"
            : "Optional by policy",
      },
      {
        label: "LP Agreement Signed",
        passed: agreementSigned,
        detail: agreementSigned
          ? "Live STP addendum signed"
          : "Awaiting trader e-signature",
      },
    ];

    const hasBreachOrClusterBlock = !breachGatePassed || !clusterGatePassed;
    const allPassed = readinessChecks.every((c) => c.passed);
    const readinessStatus: ReadinessGateStatus = hasBreachOrClusterBlock
      ? "blocked"
      : allPassed
        ? "ready"
        : "needs_review";

    const isLiveRouted =
      (record.status === "live_active" || record.status === "accepted") &&
      routingMode !== "demoted_sim";
    const effectiveLpExposureUsd = isLiveRouted
      ? round2(record.allocatedLiveCapitalUsd * hedgeMultiplier)
      : 0;

    // Derive dynamic LP live vs. sim offset estimate from profit buffer & hedge ratio
    const estimatedLivePnlUsd = isLiveRouted
      ? round2(record.profitBufferCarryoverUsd * (0.65 + hedgeMultiplier * 0.35))
      : 0;
    const estimatedSimOffsetUsd = isLiveRouted
      ? round2(-record.profitBufferCarryoverUsd * Math.max(0.1, 1 - hedgeMultiplier * 0.7))
      : 0;

    if (record.status === "live_active" && routingMode !== "demoted_sim") {
      activeLiveTradersCount += 1;
      totalAllocatedCapitalUsd += record.allocatedLiveCapitalUsd;
      totalEffectiveLpExposureUsd += effectiveLpExposureUsd;
      totalEstimatedLivePnlUsd += estimatedLivePnlUsd;
      totalEstimatedSimOffsetUsd += estimatedSimOffsetUsd;

      const vb = venueAllocMap.get(record.lpVenue);
      if (vb) {
        vb.traders += 1;
        vb.capital += record.allocatedLiveCapitalUsd;
      }
    } else {
      eligibleOrInvitedCount += 1;
      if (readinessStatus === "ready") readyToActivateCount += 1;
    }

    if (hasBreachOrClusterBlock) blockedByRiskCount += 1;

    return {
      record,
      routingMode,
      hedgeMultiplier,
      effectiveLpExposureUsd,
      interviewCompleted,
      agreementSigned,
      hasBreachOrClusterBlock,
      meetsTriggerThresholds,
      readinessStatus,
      readinessChecks,
      estimatedLivePnlUsd,
      estimatedSimOffsetUsd,
      demotedReason: ext?.demotedReason ?? null,
      deferredReason: ext?.deferredReason ?? null,
    };
  });

  const venueSummaries: LpVenueSummary[] = LP_VENUE_CATALOG.map((v) => {
    const agg = venueAllocMap.get(v.venue) ?? { traders: 0, capital: 0 };
    return {
      venue: v.venue,
      shortName: v.shortName,
      activeTraders: agg.traders,
      allocatedCapitalUsd: round2(agg.capital),
      creditLineUsd: v.creditLineUsd,
      utilizationPct: round1((agg.capital / v.creditLineUsd) * 100),
      avgRttMs: v.avgRttMs,
    };
  });

  const topVenue = [...venueSummaries].sort(
    (a, b) => b.allocatedCapitalUsd - a.allocatedCapitalUsd,
  )[0];

  // Nomination candidates from live tenant funded accounts
  const existingTraderIds = new Set(records.map((r) => r.traderId));
  const traderById = new Map(traders.map((t) => [t.id, t]));
  const paidCountByTrader = new Map<string, number>();
  for (const p of payouts) {
    if (p.status === "paid") {
      paidCountByTrader.set(
        p.traderId,
        (paidCountByTrader.get(p.traderId) ?? 0) + 1,
      );
    }
  }

  const nominationCandidates: NominationCandidate[] = accounts
    .filter((a) => a.phase === "funded" && a.status === "active")
    .map((acc) => {
      const tr = traderById.get(acc.traderId);
      const netProfitPct =
        acc.balance > 0
          ? round1(Math.max(0, ((acc.equity - acc.balance) / acc.balance) * 100) + 8)
          : 8;
      return {
        traderId: acc.traderId,
        traderName: tr?.name ?? acc.traderName,
        traderEmail: tr?.email ?? `${acc.traderId}@demo.local`,
        accountId: acc.id,
        accountLogin: acc.login,
        accountBalance: acc.balance,
        paidPayoutsCount: paidCountByTrader.get(acc.traderId) ?? 0,
        netProfitPct,
        alreadyInPipeline: existingTraderIds.has(acc.traderId),
      };
    })
    .sort((a, b) => b.paidPayoutsCount - a.paidPayoutsCount || b.netProfitPct - a.netProfitPct)
    .slice(0, 12);

  return {
    records: enriched,
    venueSummaries,
    nominationCandidates,
    activeLiveTradersCount,
    totalAllocatedCapitalUsd: round2(totalAllocatedCapitalUsd),
    totalEffectiveLpExposureUsd: round2(totalEffectiveLpExposureUsd),
    eligibleOrInvitedCount,
    readyToActivateCount,
    blockedByRiskCount,
    totalEstimatedLivePnlUsd: round2(totalEstimatedLivePnlUsd),
    totalEstimatedSimOffsetUsd: round2(totalEstimatedSimOffsetUsd),
    topVenueName:
      topVenue && topVenue.allocatedCapitalUsd > 0
        ? topVenue.shortName
        : "LMAX LD4",
  };
}

export function filterAndSortGraduations(
  records: EnrichedGraduationRecord[],
  filters: {
    search: string;
    status: "all" | LiveGraduationRecord["status"];
    venue: string;
    routingMode: "all" | RoutingBookMode;
    readiness: "all" | ReadinessGateStatus;
    sortKey: SimToLiveSortKey;
  },
): EnrichedGraduationRecord[] {
  const q = filters.search.trim().toLowerCase();

  const filtered = records.filter((item) => {
    const r = item.record;
    if (filters.status !== "all" && r.status !== filters.status) return false;
    if (filters.venue !== "all" && r.lpVenue !== filters.venue) return false;
    if (filters.routingMode !== "all" && item.routingMode !== filters.routingMode) {
      return false;
    }
    if (filters.readiness !== "all" && item.readinessStatus !== filters.readiness) {
      return false;
    }
    if (q) {
      const hay = `${r.traderName} ${r.traderEmail} ${r.simAccountId} ${r.liveSubAccountLogin} ${r.lpVenue}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sorted = [...filtered];
  const rankReadiness: Record<ReadinessGateStatus, number> = {
    ready: 3,
    needs_review: 2,
    blocked: 1,
  };
  sorted.sort((a, b) => {
    switch (filters.sortKey) {
      case "profit_desc":
        return b.record.netProfitPct - a.record.netProfitPct;
      case "payouts_desc":
        return b.record.completedPayouts - a.record.completedPayouts;
      case "readiness":
        return rankReadiness[b.readinessStatus] - rankReadiness[a.readinessStatus];
      case "capital_desc":
      default:
        return b.record.allocatedLiveCapitalUsd - a.record.allocatedLiveCapitalUsd;
    }
  });
  return sorted;
}

export function validateTriggerPolicy(
  policy: GraduationTriggerPolicy,
): string | null {
  if (!Number.isInteger(policy.minPayouts) || policy.minPayouts < 1 || policy.minPayouts > 24) {
    return "Minimum payouts must be an integer between 1 and 24.";
  }
  if (!Number.isFinite(policy.minNetProfitPct) || policy.minNetProfitPct < 1 || policy.minNetProfitPct > 100) {
    return "Minimum net profit % must be between 1 and 100.";
  }
  if (!Number.isInteger(policy.maxOpenBreachesAllowed) || policy.maxOpenBreachesAllowed < 0 || policy.maxOpenBreachesAllowed > 5) {
    return "Max open critical breaches must be between 0 and 5.";
  }
  return null;
}

export function validateAllocationInput(input: {
  allocatedUsd: number;
  lpVenue: string;
  interviewSlot: string;
}): string | null {
  if (!Number.isFinite(input.allocatedUsd) || input.allocatedUsd < 25_000) {
    return "Live margin capital allocation must be at least $25,000.";
  }
  if (!input.lpVenue.trim()) {
    return "Select an institutional LP venue.";
  }
  if (!input.interviewSlot.trim()) {
    return "Provide a Risk Desk briefing / interview slot.";
  }
  return null;
}

export function validateDemoteReason(reason: string): string | null {
  if (reason.trim().length < 8) {
    return "Provide a demotion / B-Book reversion rationale (min 8 characters).";
  }
  return null;
}

export function buildGraduationsCsvRows(
  records: EnrichedGraduationRecord[],
): Record<string, string | number>[] {
  return records.map((item) => ({
    ID: item.record.id,
    Trader: item.record.traderName,
    Email: item.record.traderEmail,
    SimAccount: item.record.simAccountId,
    LiveSubAccount: item.record.liveSubAccountLogin,
    Status: item.record.status,
    RoutingMode: item.routingMode,
    HedgeMultiplier: item.hedgeMultiplier,
    AllocatedCapitalUSD: item.record.allocatedLiveCapitalUsd,
    EffectiveLpExposureUSD: item.effectiveLpExposureUsd,
    LpVenue: item.record.lpVenue,
    CompletedPayouts: item.record.completedPayouts,
    NetProfitPct: item.record.netProfitPct,
    BufferCarryoverUSD: item.record.profitBufferCarryoverUsd,
    Readiness: item.readinessStatus,
    InterviewCompleted: item.interviewCompleted ? "YES" : "NO",
    AgreementSigned: item.agreementSigned ? "YES" : "NO",
  }));
}
