export type SupportTicketStatus = "open" | "pending" | "closed";
export type SupportTicketPriority = "low" | "medium" | "high" | "urgent";

export interface SupportTicketSummaryInput {
  status: SupportTicketStatus;
  priority: SupportTicketPriority;
}

export interface SupportTicketStats {
  total: number;
  open: number;
  urgentHigh: number;
  pending: number;
  closed: number;
}

export function computeEvaluationProgressPct(
  profitPct: number,
  targetPct: number,
): number {
  if (!Number.isFinite(profitPct) || !Number.isFinite(targetPct)) {
    return 0;
  }
  if (targetPct <= 0) {
    return profitPct > 0 ? 100 : 0;
  }
  if (profitPct <= 0) {
    return 0;
  }
  return Math.max(0, Math.min(100, Math.round((profitPct / targetPct) * 100)));
}

export function computeSupportTicketStats(
  tickets: ReadonlyArray<SupportTicketSummaryInput>,
): SupportTicketStats {
  let open = 0;
  let urgentHigh = 0;
  let pending = 0;
  let closed = 0;

  for (const ticket of tickets) {
    if (ticket.status === "open") open += 1;
    else if (ticket.status === "pending") pending += 1;
    else if (ticket.status === "closed") closed += 1;

    if (
      ticket.status !== "closed" &&
      (ticket.priority === "urgent" || ticket.priority === "high")
    ) {
      urgentHigh += 1;
    }
  }

  return {
    total: tickets.length,
    open,
    urgentHigh,
    pending,
    closed,
  };
}

export type ChallengeStatusFilter = "all" | "in-progress" | "passed" | "failed";

export interface ChallengeFilterable {
  id?: string;
  traderName?: string;
  accountId?: string;
  planName?: string;
  phase?: string;
  status: string;
}

export function filterChallenges<T extends ChallengeFilterable>(
  challenges: ReadonlyArray<T>,
  query: string,
  statusFilter: ChallengeStatusFilter,
): T[] {
  const normalizedQuery = query.trim().toLowerCase();

  return challenges.filter((item) => {
    const normalizedStatus = item.status.toLowerCase();
    if (statusFilter === "in-progress") {
      if (normalizedStatus !== "in-progress" && normalizedStatus !== "active") {
        return false;
      }
    } else if (statusFilter === "passed") {
      if (normalizedStatus !== "passed" && normalizedStatus !== "funded") {
        return false;
      }
    } else if (statusFilter === "failed") {
      if (normalizedStatus !== "failed" && normalizedStatus !== "breached") {
        return false;
      }
    }

    if (!normalizedQuery) return true;

    const haystack = [
      item.id,
      item.traderName,
      item.accountId,
      item.planName,
      item.phase,
      item.status,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    return haystack.includes(normalizedQuery);
  });
}

export interface BreachSummaryInput {
  status: string;
  severity: string;
}

export interface BreachSummaryStats {
  total: number;
  open: number;
  criticalOpen: number;
  warningOpen: number;
  resolved: number;
}

export function computeBreachSummary(
  breaches: ReadonlyArray<BreachSummaryInput>,
): BreachSummaryStats {
  let open = 0;
  let criticalOpen = 0;
  let warningOpen = 0;
  let resolved = 0;

  for (const breach of breaches) {
    const status = breach.status.toLowerCase();
    const severity = breach.severity.toLowerCase();
    const isResolved =
      status === "resolved" || status === "dismissed" || status === "closed";

    if (isResolved) {
      resolved += 1;
    } else {
      open += 1;
      if (severity === "critical" || severity === "high") {
        criticalOpen += 1;
      } else {
        warningOpen += 1;
      }
    }
  }

  return {
    total: breaches.length,
    open,
    criticalOpen,
    warningOpen,
    resolved,
  };
}

export interface PendingQueueCardInput {
  title: string;
  subtitle?: string;
  count: number;
}

export function filterPendingQueueCards<T extends PendingQueueCardInput>(
  cards: ReadonlyArray<T>,
  onlyActionable: boolean,
  query: string,
): T[] {
  const normalizedQuery = query.trim().toLowerCase();

  return cards.filter((card) => {
    if (onlyActionable && card.count <= 0) {
      return false;
    }
    if (!normalizedQuery) return true;
    const text = `${card.title} ${card.subtitle ?? ""}`.toLowerCase();
    return text.includes(normalizedQuery);
  });
}
