/**
 * Pure SSR-safe domain logic for the Breaches Register & Adjudication Desk
 * (`?view=breaches`).
 *
 * Zero React imports, zero DOM access, and zero `Math.random()` so every join,
 * SLA classification, analytics rollup, and validation rule is deterministic.
 */

import type { Appeal } from "@/lib/appeals-store";
import type { Breach, TradingAccount } from "@/lib/platform/mock-data";
import type { RiskCase } from "./risk-case-store";

export type BreachDispositionCode =
  | "confirmed_breach"
  | "false_positive_reversed"
  | "grace_waiver"
  | "escalated_merged";

export const BREACH_DISPOSITION_META: Record<
  BreachDispositionCode,
  {
    label: string;
    shortLabel: string;
    tone: "danger" | "info" | "warning" | "muted";
    description: string;
  }
> = {
  confirmed_breach: {
    label: "Confirmed Breach (Enforced)",
    shortLabel: "Confirmed",
    tone: "danger",
    description: "Violation verified against tick/equity snapshot; account remains breached.",
  },
  false_positive_reversed: {
    label: "False Positive / Feed Error Reversed",
    shortLabel: "FP Reversed",
    tone: "info",
    description: "Triggered by bad tick, bridge lag, or spread spike; breach reversed.",
  },
  grace_waiver: {
    label: "Grace Waiver / One-Time Exception",
    shortLabel: "Waived",
    tone: "warning",
    description: "Approved exception granted under risk supervisor discretion.",
  },
  escalated_merged: {
    label: "Merged into Risk Case",
    shortLabel: "Merged",
    tone: "muted",
    description: "Closed at queue level because investigation continues in Risk Cases.",
  },
};

export interface BreachDispositionRecord {
  code: BreachDispositionCode;
  rationale: string;
  actor: string;
  atIso: string;
}

export type BreachSlaState = "fresh" | "aging" | "stale";

export interface EnrichedBreachRow {
  breach: Breach;
  accountPhase: "phase-1" | "phase-2" | "funded" | "unknown";
  accountEquityUsd: number;
  accountBalanceUsd: number;
  accountLogin: string;
  ageDays: number;
  slaState: BreachSlaState;
  escalatedCaseId: string | null;
  linkedAppealId: string | null;
  linkedAppealStatus: string | null;
  disposition: BreachDispositionRecord | null;
}

export interface BreachesAnalyticsSummary {
  total: number;
  open: number;
  criticalOpen: number;
  warningOpen: number;
  resolved: number;
  unescalatedCriticalCount: number;
  staleOpenCount: number;
  fundedOpenCount: number;
  evaluationOpenCount: number;
  linkedOpenAppealsCount: number;
  falsePositiveReversedCount: number;
  byType: Array<{
    type: Breach["type"];
    label: string;
    count: number;
    openCount: number;
  }>;
}

const TYPE_LABELS: Record<Breach["type"], string> = {
  "daily-drawdown": "Daily Drawdown",
  "max-drawdown": "Max Drawdown",
  "profit-target-miss": "Profit Target Miss",
  "time-limit": "Time Limit",
};

const OPEN_APPEAL_STATUSES = new Set(["open", "under-review"]);

export function enrichBreaches(input: {
  breaches: Breach[];
  accounts: TradingAccount[];
  riskCases: RiskCase[];
  appeals: Appeal[];
  dispositionsByBreachId: Record<string, BreachDispositionRecord>;
  staleDaysThreshold?: number;
  referenceNowMs?: number;
}): EnrichedBreachRow[] {
  const {
    breaches,
    accounts,
    riskCases,
    appeals,
    dispositionsByBreachId,
    staleDaysThreshold = 7,
  } = input;
  const nowMs = input.referenceNowMs ?? Date.now();

  const accountById = new Map<string, TradingAccount>();
  for (const acc of accounts) {
    accountById.set(acc.id, acc);
  }

  return breaches.map((breach) => {
    const acc = accountById.get(breach.accountId);
    const marker = `[${breach.id}]`;
    const matchedCase = riskCases.find(
      (rc) =>
        rc.status !== "dismissed" &&
        (rc.signalDetail.includes(marker) ||
          (rc.status === "escalated" && rc.accountIds.includes(breach.accountId))),
    );
    const matchedAppeal = appeals.find(
      (ap) =>
        ap.accountId === breach.accountId || ap.traderId === breach.traderId,
    );

    const triggeredMs = Date.parse(breach.triggeredAt);
    const ageDays = Number.isFinite(triggeredMs)
      ? Math.max(0, Number(((nowMs - triggeredMs) / 86_400_000).toFixed(1)))
      : 0;

    const slaState: BreachSlaState =
      breach.status === "open"
        ? ageDays >= staleDaysThreshold
          ? "stale"
          : ageDays >= 3
            ? "aging"
            : "fresh"
        : "fresh";

    return {
      breach,
      accountPhase: acc?.phase ?? "unknown",
      accountEquityUsd: acc ? Math.round(acc.equity) : 0,
      accountBalanceUsd: acc ? Math.round(acc.balance) : 0,
      accountLogin: acc?.login ?? breach.accountId,
      ageDays,
      slaState,
      escalatedCaseId: matchedCase?.id ?? null,
      linkedAppealId: matchedAppeal?.id ?? null,
      linkedAppealStatus: matchedAppeal?.status ?? null,
      disposition: dispositionsByBreachId[breach.id] ?? null,
    };
  });
}

export function computeBreachesAnalytics(
  rows: EnrichedBreachRow[],
): BreachesAnalyticsSummary {
  const openRows = rows.filter((r) => r.breach.status === "open");
  const criticalOpenRows = openRows.filter(
    (r) => r.breach.severity === "critical",
  );
  const warningOpenRows = openRows.filter(
    (r) => r.breach.severity !== "critical",
  );
  const resolvedRows = rows.filter((r) => r.breach.status === "resolved");

  const unescalatedCriticalCount = criticalOpenRows.filter(
    (r) => !r.escalatedCaseId,
  ).length;
  const staleOpenCount = openRows.filter((r) => r.slaState === "stale").length;
  const fundedOpenCount = openRows.filter(
    (r) => r.accountPhase === "funded",
  ).length;
  const evaluationOpenCount = openRows.filter(
    (r) => r.accountPhase === "phase-1" || r.accountPhase === "phase-2",
  ).length;
  const linkedOpenAppealsCount = openRows.filter(
    (r) =>
      r.linkedAppealStatus !== null &&
      OPEN_APPEAL_STATUSES.has(r.linkedAppealStatus),
  ).length;
  const falsePositiveReversedCount = resolvedRows.filter(
    (r) => r.disposition?.code === "false_positive_reversed",
  ).length;

  const types: Breach["type"][] = [
    "daily-drawdown",
    "max-drawdown",
    "profit-target-miss",
    "time-limit",
  ];
  const byType = types.map((type) => ({
    type,
    label: TYPE_LABELS[type],
    count: rows.filter((r) => r.breach.type === type).length,
    openCount: openRows.filter((r) => r.breach.type === type).length,
  }));

  return {
    total: rows.length,
    open: openRows.length,
    criticalOpen: criticalOpenRows.length,
    warningOpen: warningOpenRows.length,
    resolved: resolvedRows.length,
    unescalatedCriticalCount,
    staleOpenCount,
    fundedOpenCount,
    evaluationOpenCount,
    linkedOpenAppealsCount,
    falsePositiveReversedCount,
    byType,
  };
}

export function validateBreachDispositionRationale(
  rationale: string,
): string | null {
  const trimmed = rationale.trim();
  if (trimmed.length === 0) {
    return "An audit rationale is required before updating breach status.";
  }
  if (trimmed.length < 8) {
    return "Audit rationale must be at least 8 characters.";
  }
  return null;
}

export function buildBreachesRegisterCsvRows(
  rows: EnrichedBreachRow[],
): Record<string, string | number>[] {
  return rows.map((r) => ({
    breachId: r.breach.id,
    traderId: r.breach.traderId,
    traderName: r.breach.traderName,
    accountId: r.breach.accountId,
    accountLogin: r.accountLogin,
    accountPhase: r.accountPhase,
    accountEquityUsd: r.accountEquityUsd,
    accountBalanceUsd: r.accountBalanceUsd,
    type: r.breach.type,
    rule: r.breach.rule,
    severity: r.breach.severity,
    status: r.breach.status,
    ageDays: r.ageDays,
    slaState: r.slaState,
    triggeredAt: r.breach.triggeredAt,
    escalatedCaseId: r.escalatedCaseId ?? "",
    linkedAppealId: r.linkedAppealId ?? "",
    linkedAppealStatus: r.linkedAppealStatus ?? "",
    dispositionCode: r.disposition?.code ?? "",
    dispositionRationale: r.disposition?.rationale ?? "",
    dispositionActor: r.disposition?.actor ?? "",
  }));
}
