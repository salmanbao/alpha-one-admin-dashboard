/**
 * Pure SSR-safe domain logic for the Breach Appeals Queue
 * (`?view=appeals-queue`).
 *
 * Adds SLA turnaround tracking, automated LP/Bridge-fault vs. micro-breach vs.
 * clear-trader-breach attribution, repeat-appellant & courtesy-reset history,
 * structured verdict templates, filtering/sorting, validation, and CSV export.
 */

import type { Appeal } from "@/lib/appeals-store";
import type { TradingAccount } from "@/lib/platform/mock-data";

export type ForensicAttribution =
  | "likely_bridge_fault"
  | "borderline_micro_breach"
  | "clear_trader_breach"
  | "insufficient_telemetry";

export type AppealSlaStatus = "on_track" | "due_soon" | "overdue" | "closed";

export type AppealSortKey =
  | "sla_oldest"
  | "newest"
  | "breach_delta_asc"
  | "latency_desc";

export interface AppealInternalNote {
  id: string;
  text: string;
  actor: string;
  atIso: string;
}

export interface AppealOpsOverride {
  underReview?: boolean;
  assignee?: string;
  infoRequestedAt?: string;
  infoRequestNote?: string;
  escalatedCaseId?: string;
  internalNotes?: AppealInternalNote[];
}

export interface AppealSlaPolicy {
  targetHours: number;
  highLatencyMs: number;
  highSlippagePips: number;
  microBreachUsd: number;
}

export const DEFAULT_APPEAL_SLA_POLICY: AppealSlaPolicy = {
  targetHours: 24,
  highLatencyMs: 200,
  highSlippagePips: 5,
  microBreachUsd: 100,
};

export interface EnrichedAppealRecord {
  appeal: Appeal;
  effectiveStatus: Appeal["status"];
  ageHours: number;
  slaStatus: AppealSlaStatus;
  breachDeltaUsd: number | null;
  attribution: ForensicAttribution;
  attributionReason: string;
  recommendedVerdict:
    | "reverse"
    | "courtesy-reset"
    | "uphold"
    | "manual_review";
  traderTotalAppealsCount: number;
  traderPriorCourtesyResetsCount: number;
  assignee: string | null;
  infoRequestedAt: string | null;
  infoRequestNote: string | null;
  escalatedCaseId: string | null;
  internalNotes: AppealInternalNote[];
  accountLogin: string;
  accountPhase: string;
}

export interface AppealsQueueReport {
  records: EnrichedAppealRecord[];
  totalAppeals: number;
  openCount: number;
  underReviewCount: number;
  overdueSlaCount: number;
  likelyBridgeFaultCount: number;
  reversedCount: number;
  upheldCount: number;
  reversalRatePct: number;
}

export const VERDICT_TEMPLATES: Record<
  "reverse" | "courtesy-reset" | "uphold",
  Array<{ label: string; text: string }>
> = {
  reverse: [
    {
      label: "Bridge Latency Spike",
      text: "Server-side bridge logs confirm abnormal execution latency exceeding SLA during the triggering tick. Breach reversed and account standing restored.",
    },
    {
      label: "Off-Market Bad Tick",
      text: "LP feed audit confirmed an isolated bad-tick spike not mirrored on primary reference feeds. Hard breach invalidated and reversed.",
    },
  ],
  "courtesy-reset": [
    {
      label: "First-Time Micro-Breach",
      text: "One-time goodwill courtesy reset approved due to minimal breach margin and clean prior compliance history. Future breaches will be enforced strictly.",
    },
    {
      label: "Rule Transition Grace",
      text: "Courtesy reset granted following recent rule-version clarification notice. Account restored to initial balance.",
    },
  ],
  uphold: [
    {
      label: "Normal Execution Telemetry",
      text: "Server-side LD4 bridge logs confirm normal latency and fill slippage within market standards. Drawdown breach stands upheld.",
    },
    {
      label: "Unhedged News/Volatility Risk",
      text: "Equity floor was breached due to position sizing during standard market volatility with no platform outage detected. Appeal rejected.",
    },
  ],
};

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function attributionLabel(a: ForensicAttribution): string {
  switch (a) {
    case "likely_bridge_fault":
      return "Bridge / LP Fault";
    case "borderline_micro_breach":
      return "Micro-Breach";
    case "clear_trader_breach":
      return "Trader Fault";
    case "insufficient_telemetry":
    default:
      return "No Telemetry";
  }
}

export function slaLabel(s: AppealSlaStatus): string {
  switch (s) {
    case "overdue":
      return "SLA Overdue";
    case "due_soon":
      return "Due Soon";
    case "closed":
      return "Closed";
    case "on_track":
    default:
      return "On Track";
  }
}

export function mapAccountPhaseForIntervention(
  phase?: string,
): "Phase 1" | "Phase 2" | "Funded" {
  const lower = (phase ?? "").toLowerCase();
  if (lower.includes("funded")) return "Funded";
  if (lower.includes("2")) return "Phase 2";
  return "Phase 1";
}

export function enrichAppealsQueue(input: {
  appeals: Appeal[];
  accounts: TradingAccount[];
  overridesByAppealId: Record<string, AppealOpsOverride>;
  policy: AppealSlaPolicy;
  referenceNowMs?: number;
}): AppealsQueueReport {
  const {
    appeals,
    accounts,
    overridesByAppealId,
    policy,
    referenceNowMs = Date.now(),
  } = input;

  const accountById = new Map(accounts.map((a) => [a.id, a]));
  const accountByLogin = new Map(accounts.map((a) => [a.login, a]));

  // Precompute per-trader appeal counts & prior courtesy resets.
  const traderAppealCounts = new Map<string, number>();
  const traderCourtesyCounts = new Map<string, number>();
  for (const a of appeals) {
    traderAppealCounts.set(
      a.traderId,
      (traderAppealCounts.get(a.traderId) ?? 0) + 1,
    );
    if (a.verdictReason?.includes("[Courtesy Reset Granted]")) {
      traderCourtesyCounts.set(
        a.traderId,
        (traderCourtesyCounts.get(a.traderId) ?? 0) + 1,
      );
    }
  }

  let openCount = 0;
  let underReviewCount = 0;
  let overdueSlaCount = 0;
  let likelyBridgeFaultCount = 0;
  let reversedCount = 0;
  let upheldCount = 0;

  const records: EnrichedAppealRecord[] = appeals.map((appeal) => {
    const ov = overridesByAppealId[appeal.id];
    const effectiveStatus: Appeal["status"] =
      appeal.status === "open" && ov?.underReview ? "under-review" : appeal.status;

    const openedMs = Date.parse(appeal.openedAt);
    const ageHours = Number.isFinite(openedMs)
      ? round1(Math.max(0, (referenceNowMs - openedMs) / 3_600_000))
      : 0;

    const isClosed =
      effectiveStatus === "accepted" || effectiveStatus === "rejected";
    let slaStatus: AppealSlaStatus = "closed";
    if (!isClosed) {
      if (ageHours >= policy.targetHours) {
        slaStatus = "overdue";
      } else if (ageHours >= policy.targetHours * 0.7) {
        slaStatus = "due_soon";
      } else {
        slaStatus = "on_track";
      }
    }

    const snap = appeal.evidence.breachSnapshot;
    let breachDeltaUsd: number | null = null;
    let attribution: ForensicAttribution = "insufficient_telemetry";
    let attributionReason = "No automated tick/bridge telemetry attached.";
    let recommendedVerdict: EnrichedAppealRecord["recommendedVerdict"] =
      "manual_review";

    if (snap) {
      breachDeltaUsd = round2(snap.drawdownFloor - snap.equityAtBreach);
      if (
        snap.bridgeLatencyMs >= policy.highLatencyMs ||
        snap.slippagePips >= policy.highSlippagePips
      ) {
        attribution = "likely_bridge_fault";
        attributionReason = `Elevated execution anomaly: ${snap.bridgeLatencyMs}ms latency / ${snap.slippagePips} pips slippage.`;
        recommendedVerdict = "reverse";
      } else if (
        breachDeltaUsd >= 0 &&
        breachDeltaUsd <= policy.microBreachUsd
      ) {
        attribution = "borderline_micro_breach";
        attributionReason = `Equity missed floor by only $${breachDeltaUsd.toFixed(2)} (≤ $${policy.microBreachUsd} tolerance).`;
        recommendedVerdict = "courtesy-reset";
      } else {
        attribution = "clear_trader_breach";
        attributionReason = `Normal bridge execution (${snap.bridgeLatencyMs}ms, ${snap.slippagePips} pips); floor breached by $${Math.max(0, breachDeltaUsd).toFixed(2)}.`;
        recommendedVerdict = "uphold";
      }
    }

    if (effectiveStatus === "open" || effectiveStatus === "under-review") {
      openCount += 1;
      if (effectiveStatus === "under-review") underReviewCount += 1;
      if (slaStatus === "overdue") overdueSlaCount += 1;
      if (attribution === "likely_bridge_fault") likelyBridgeFaultCount += 1;
    } else if (effectiveStatus === "accepted") {
      reversedCount += 1;
    } else if (effectiveStatus === "rejected") {
      upheldCount += 1;
    }

    const matchedAccount =
      accountById.get(appeal.accountId) ?? accountByLogin.get(appeal.accountId);

    return {
      appeal,
      effectiveStatus,
      ageHours,
      slaStatus,
      breachDeltaUsd,
      attribution,
      attributionReason,
      recommendedVerdict,
      traderTotalAppealsCount: traderAppealCounts.get(appeal.traderId) ?? 1,
      traderPriorCourtesyResetsCount:
        traderCourtesyCounts.get(appeal.traderId) ?? 0,
      assignee: ov?.assignee ?? null,
      infoRequestedAt: ov?.infoRequestedAt ?? null,
      infoRequestNote: ov?.infoRequestNote ?? null,
      escalatedCaseId: ov?.escalatedCaseId ?? null,
      internalNotes: ov?.internalNotes ?? [],
      accountLogin: matchedAccount?.login ?? appeal.accountId,
      accountPhase: matchedAccount?.phase ?? "phase-1",
    };
  });

  const decidedTotal = reversedCount + upheldCount;
  const reversalRatePct =
    decidedTotal > 0 ? round1((reversedCount / decidedTotal) * 100) : 0;

  return {
    records,
    totalAppeals: appeals.length,
    openCount,
    underReviewCount,
    overdueSlaCount,
    likelyBridgeFaultCount,
    reversedCount,
    upheldCount,
    reversalRatePct,
  };
}

export function filterAndSortAppeals(
  records: EnrichedAppealRecord[],
  filters: {
    statusTab: "all" | "open" | "decided";
    search: string;
    kind: "all" | Appeal["kind"];
    attribution: "all" | ForensicAttribution;
    slaOnlyOverdue: boolean;
    sortKey: AppealSortKey;
  },
): EnrichedAppealRecord[] {
  const q = filters.search.trim().toLowerCase();

  const filtered = records.filter((r) => {
    const isOpen =
      r.effectiveStatus === "open" || r.effectiveStatus === "under-review";
    if (filters.statusTab === "open" && !isOpen) return false;
    if (filters.statusTab === "decided" && isOpen) return false;
    if (filters.kind !== "all" && r.appeal.kind !== filters.kind) return false;
    if (
      filters.attribution !== "all" &&
      r.attribution !== filters.attribution
    ) {
      return false;
    }
    if (filters.slaOnlyOverdue && r.slaStatus !== "overdue") return false;
    if (q) {
      const hay = [
        r.appeal.id,
        r.appeal.traderId,
        r.appeal.accountId,
        r.accountLogin,
        r.appeal.evidence.ruleId ?? "",
        r.appeal.evidence.breachSnapshot?.symbol ?? "",
        r.appeal.notes ?? "",
        r.assignee ?? "",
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
      case "newest":
        return (
          Date.parse(b.appeal.openedAt) - Date.parse(a.appeal.openedAt)
        );
      case "breach_delta_asc":
        return (a.breachDeltaUsd ?? 9e9) - (b.breachDeltaUsd ?? 9e9);
      case "latency_desc":
        return (
          (b.appeal.evidence.breachSnapshot?.bridgeLatencyMs ?? -1) -
          (a.appeal.evidence.breachSnapshot?.bridgeLatencyMs ?? -1)
        );
      case "sla_oldest":
      default:
        return b.ageHours - a.ageHours;
    }
  });
  return sorted;
}

export function validateVerdictReason(reason: string): string | null {
  if (reason.trim().length < 8) {
    return "Provide a clear verdict rationale (min 8 characters) — the trader sees this.";
  }
  return null;
}

export function validateInternalNote(note: string): string | null {
  if (note.trim().length < 5) {
    return "Internal desk note must be at least 5 characters.";
  }
  return null;
}

export function buildAppealsCsvRows(
  records: EnrichedAppealRecord[],
): Record<string, string | number>[] {
  return records.map((r) => ({
    AppealID: r.appeal.id,
    Status: r.effectiveStatus,
    Kind: r.appeal.kind,
    TraderID: r.appeal.traderId,
    Account: r.accountLogin,
    AgeHours: r.ageHours,
    SlaStatus: r.slaStatus,
    Attribution: r.attribution,
    RecommendedVerdict: r.recommendedVerdict,
    BreachDeltaUSD: r.breachDeltaUsd ?? "",
    BridgeLatencyMs: r.appeal.evidence.breachSnapshot?.bridgeLatencyMs ?? "",
    SlippagePips: r.appeal.evidence.breachSnapshot?.slippagePips ?? "",
    Assignee: r.assignee ?? "",
    EscalatedCaseID: r.escalatedCaseId ?? "",
    TraderTotalAppeals: r.traderTotalAppealsCount,
    PriorCourtesyResets: r.traderPriorCourtesyResetsCount,
    OpenedAt: r.appeal.openedAt,
    DecidedAt: r.appeal.decidedAt ?? "",
    VerdictReason: r.appeal.verdictReason ?? "",
  }));
}
