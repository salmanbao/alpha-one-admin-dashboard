/**
 * Pure domain logic for the Account Pause & Vacation-Mode Governance Desk
 * (`?view=account-pauses`).
 *
 * Zero React, DOM, or runtime store imports — directly testable via `bun test`.
 *
 * Models institutional prop-firm pause/freeze governance:
 * - Pause categories (`vacation`, `medical`, `family-emergency`,
 *   `travel-restricted`, `compliance-freeze`) with override eligibility
 * - Configurable firm-wide policy (`maxDaysPerPause`, annual quota,
 *   cumulative annual days, phase eligibility, flat-position requirement,
 *   broker read-only lock, deadline auto-extension, SLA hours)
 * - 6 guardrails (open positions, cap exceeded, quota exhausted, phase
 *   restriction, breached/blocked account, 24h SLA overdue)
 * - Effective lifecycle status (`pending`, `active_paused`, `expiring_soon`,
 *   `expired_awaiting_resume`, `resumed`, `rejected`)
 * - Strict input validators & rejection reason presets
 */

export type PauseCategory =
  | "vacation"
  | "medical"
  | "family-emergency"
  | "travel-restricted"
  | "compliance-freeze";

export const PAUSE_CATEGORY_META: Record<
  PauseCategory,
  {
    label: string;
    overrideEligible: boolean;
    description: string;
  }
> = {
  vacation: {
    label: "Vacation / Travel",
    overrideEligible: false,
    description: "Standard trader holiday freeze subject to firm cap.",
  },
  medical: {
    label: "Medical Leave",
    overrideEligible: true,
    description: "Verified health exemption; eligible for audited cap override.",
  },
  "family-emergency": {
    label: "Family Emergency",
    overrideEligible: true,
    description: "Urgent personal hardship; eligible for audited cap override.",
  },
  "travel-restricted": {
    label: "Restricted Jurisdiction Travel",
    overrideEligible: true,
    description: "Temporary travel into geo-blocked region; prevents IP violation.",
  },
  "compliance-freeze": {
    label: "Compliance Freeze",
    overrideEligible: true,
    description: "Operator-initiated temporary hold pending review.",
  },
};

export type PauseEffectiveStatus =
  | "pending"
  | "active_paused"
  | "expiring_soon"
  | "expired_awaiting_resume"
  | "resumed"
  | "rejected";

export interface AccountPausePolicy {
  maxDaysPerPause: number;
  maxPausesPerYear: number;
  maxCumulativeDaysPerYear: number;
  cooldownDaysBetweenPauses: number;
  requireFlatPositions: boolean;
  allowEvaluationPauses: boolean;
  allowFundedPauses: boolean;
  autoLockBrokerOnApproval: boolean;
  autoExtendDeadline: boolean;
  slaDecisionHours: number;
}

export const DEFAULT_PAUSE_POLICY: AccountPausePolicy = {
  maxDaysPerPause: 14,
  maxPausesPerYear: 2,
  maxCumulativeDaysPerYear: 30,
  cooldownDaysBetweenPauses: 30,
  requireFlatPositions: true,
  allowEvaluationPauses: true,
  allowFundedPauses: true,
  autoLockBrokerOnApproval: true,
  autoExtendDeadline: true,
  slaDecisionHours: 24,
};

export const REJECTION_REASON_PRESETS: readonly string[] = [
  "Open positions must be closed before a pause can be approved.",
  "Requested duration exceeds the maximum pause cap — resubmit within policy limit.",
  "Annual pause quota or cumulative paused-days allowance has been exhausted.",
  "Account is currently breached, blocked, or ineligible for vacation mode.",
];

export interface PauseGuardrail {
  code:
    | "open-positions"
    | "exceeds-duration-cap"
    | "quota-exhausted"
    | "phase-not-allowed"
    | "account-breached-or-blocked"
    | "sla-overdue";
  severity: "blocker" | "warning";
  label: string;
  detail: string;
  overridable?: boolean;
}

export interface PauseAuditEvent {
  id: string;
  at: string;
  actor: string;
  action: string;
  detail: string;
}

export interface PauseRecordInput {
  id: string;
  accountId: string;
  accountLogin?: string;
  accountName?: string;
  traderName: string;
  days: number;
  until: string;
  status: "pending" | "approved" | "rejected";
  reason?: string;
  createdAt: string;
  decidedAt?: string;
  source?: string;
  category?: PauseCategory;
  ticketRef?: string;
  approvedDays?: number;
  extendedDays?: number;
  resumedAt?: string;
  overrideCapUsed?: boolean;
  overrideReason?: string;
  auditEvents?: PauseAuditEvent[];
}

export interface PauseOverrideRecord {
  status?: "pending" | "approved" | "rejected";
  approvedDays?: number;
  until?: string;
  extendedDays?: number;
  resumedAt?: string;
  reason?: string;
  decidedAt?: string;
  decidedBy?: string;
  overrideCapUsed?: boolean;
  overrideReason?: string;
  auditEvents?: PauseAuditEvent[];
}

export interface AccountLike {
  id: string;
  traderId: string;
  traderName: string;
  login: string;
  platform: string;
  phase: "phase-1" | "phase-2" | "funded";
  balance: number;
  equity: number;
  status: string;
}

export interface PositionLike {
  accountId: string;
  pnl: number;
}

export interface EnrichedPauseRow {
  id: string;
  accountId: string;
  accountLogin: string;
  accountName: string;
  traderId: string;
  traderName: string;
  platform: string;
  phase: "phase-1" | "phase-2" | "funded";
  accountStatus: string;
  balance: number;
  equity: number;
  category: PauseCategory;
  ticketRef: string | null;
  requestedDays: number;
  approvedDays: number | null;
  extendedDays: number;
  until: string;
  createdAt: string;
  decidedAt: string | null;
  resumedAt: string | null;
  reason: string | null;
  overrideCapUsed: boolean;
  overrideReason: string | null;
  source: string;
  rawStatus: "pending" | "approved" | "rejected";
  effectiveStatus: PauseEffectiveStatus;
  remainingHours: number;
  slaHoursElapsed: number;
  slaOverdue: boolean;
  openPositionCount: number;
  floatingPnlUsd: number;
  priorPausesUsed: number;
  priorPausedDaysUsed: number;
  guardrails: PauseGuardrail[];
  canApproveDirectly: boolean;
  canApproveWithOverride: boolean;
  auditEvents: PauseAuditEvent[];
}

export function buildSeedPauseItems(
  tenantId: string,
  accounts: readonly AccountLike[],
  positions: readonly PositionLike[],
  nowMs = Date.now(),
): PauseRecordInput[] {
  if (accounts.length === 0) return [];

  const openAcctIds = new Set(positions.map((p) => p.accountId));
  const flatAccounts = accounts.filter((a) => !openAcctIds.has(a.id));
  const busyAccounts = accounts.filter((a) => openAcctIds.has(a.id));
  const fundedAccounts = accounts.filter((a) => a.phase === "funded");

  const used = new Set<string>();
  const pick = (...pools: Array<readonly AccountLike[]>): AccountLike => {
    for (const pool of pools) {
      const candidate = pool.find((a) => !used.has(a.id));
      if (candidate) {
        used.add(candidate.id);
        return candidate;
      }
    }
    return accounts[used.size % accounts.length]!;
  };

  const a1 = pick(flatAccounts, accounts);
  const a2 = pick(busyAccounts, accounts);
  const a3 = pick(fundedAccounts.filter((a) => !openAcctIds.has(a.id)), flatAccounts, accounts);
  const a4 = pick(flatAccounts, accounts);
  const a5 = pick(flatAccounts, accounts);
  const a6 = pick(flatAccounts, accounts);
  const a7 = pick(flatAccounts, accounts);

  const day = 86_400_000;
  const hr = 3_600_000;

  return [
    {
      id: `pause-seed-${tenantId}-1`,
      accountId: a1.id,
      accountLogin: a1.login,
      accountName: `${a1.platform} ${a1.phase}`,
      traderName: a1.traderName,
      days: 7,
      until: new Date(nowMs + 7 * day).toISOString(),
      status: "pending",
      category: "vacation",
      ticketRef: "ZD-51021",
      createdAt: new Date(nowMs - 3 * hr).toISOString(),
      source: "trader-portal",
    },
    {
      id: `pause-seed-${tenantId}-2`,
      accountId: a2.id,
      accountLogin: a2.login,
      accountName: `${a2.platform} ${a2.phase}`,
      traderName: a2.traderName,
      days: 10,
      until: new Date(nowMs + 10 * day).toISOString(),
      status: "pending",
      category: "vacation",
      ticketRef: "ZD-51018",
      createdAt: new Date(nowMs - 6 * hr).toISOString(),
      source: "trader-portal",
    },
    {
      id: `pause-seed-${tenantId}-3`,
      accountId: a3.id,
      accountLogin: a3.login,
      accountName: `${a3.platform} ${a3.phase}`,
      traderName: a3.traderName,
      days: 18,
      until: new Date(nowMs + 18 * day).toISOString(),
      status: "pending",
      category: "medical",
      ticketRef: "ZD-50994",
      reason: "Scheduled surgery & recovery documentation attached.",
      createdAt: new Date(nowMs - 14 * hr).toISOString(),
      source: "trader-portal",
    },
    {
      id: `pause-seed-${tenantId}-4`,
      accountId: a4.id,
      accountLogin: a4.login,
      accountName: `${a4.platform} ${a4.phase}`,
      traderName: a4.traderName,
      days: 12,
      until: new Date(nowMs + 12 * day).toISOString(),
      status: "pending",
      category: "travel-restricted",
      ticketRef: "ZD-50880",
      reason: "Work travel to restricted region — requesting proactive IP protection freeze.",
      createdAt: new Date(nowMs - 29 * hr).toISOString(),
      source: "trader-portal",
    },
    {
      id: `pause-seed-${tenantId}-5`,
      accountId: a5.id,
      accountLogin: a5.login,
      accountName: `${a5.platform} ${a5.phase}`,
      traderName: a5.traderName,
      days: 5,
      approvedDays: 5,
      until: new Date(nowMs + 4 * day).toISOString(),
      status: "approved",
      category: "vacation",
      createdAt: new Date(nowMs - 26 * hr).toISOString(),
      decidedAt: new Date(nowMs - 24 * hr).toISOString(),
      source: "trader-portal",
    },
    {
      id: `pause-seed-${tenantId}-6`,
      accountId: a6.id,
      accountLogin: a6.login,
      accountName: `${a6.platform} ${a6.phase}`,
      traderName: a6.traderName,
      days: 4,
      approvedDays: 4,
      until: new Date(nowMs - 6 * hr).toISOString(),
      status: "approved",
      category: "family-emergency",
      createdAt: new Date(nowMs - 5 * day).toISOString(),
      decidedAt: new Date(nowMs - 102 * hr).toISOString(),
      source: "trader-portal",
    },
    {
      id: `pause-seed-${tenantId}-7`,
      accountId: a7.id,
      accountLogin: a7.login,
      accountName: `${a7.platform} ${a7.phase}`,
      traderName: a7.traderName,
      days: 21,
      until: new Date(nowMs + 21 * day).toISOString(),
      status: "rejected",
      category: "vacation",
      reason: "Requested 21 days exceeds the 14-day maximum vacation cap.",
      createdAt: new Date(nowMs - 50 * hr).toISOString(),
      decidedAt: new Date(nowMs - 46 * hr).toISOString(),
      source: "trader-portal",
    },
  ];
}

export function evaluatePauseGuardrails(
  item: {
    days: number;
    category: PauseCategory;
    status: "pending" | "approved" | "rejected";
    createdAt: string;
  },
  account: AccountLike | undefined,
  openPositionCount: number,
  priorPausesUsed: number,
  priorPausedDaysUsed: number,
  policy: AccountPausePolicy,
  nowMs = Date.now(),
): PauseGuardrail[] {
  const guardrails: PauseGuardrail[] = [];

  if (account && (account.status === "breached" || account.status === "blocked")) {
    guardrails.push({
      code: "account-breached-or-blocked",
      severity: "blocker",
      label: `Account ${account.status}`,
      detail: `Account is ${account.status}; vacation pauses cannot be approved on inactive/breached accounts.`,
    });
  }

  if (account) {
    const isFunded = account.phase === "funded";
    if (isFunded && !policy.allowFundedPauses) {
      guardrails.push({
        code: "phase-not-allowed",
        severity: "blocker",
        label: "Funded Pauses Disabled",
        detail: "Current firm policy disallows vacation pauses on funded live accounts.",
      });
    } else if (!isFunded && !policy.allowEvaluationPauses) {
      guardrails.push({
        code: "phase-not-allowed",
        severity: "blocker",
        label: "Evaluation Pauses Disabled",
        detail: "Current firm policy disallows vacation pauses on evaluation phases.",
      });
    }
  }

  if (policy.requireFlatPositions && openPositionCount > 0 && item.status === "pending") {
    guardrails.push({
      code: "open-positions",
      severity: "blocker",
      label: `${openPositionCount} Open Position(s)`,
      detail: "Account must be completely flat before approval to prevent unmonitored drawdown.",
    });
  }

  if (item.days > policy.maxDaysPerPause && item.status === "pending") {
    const overridable = PAUSE_CATEGORY_META[item.category].overrideEligible;
    guardrails.push({
      code: "exceeds-duration-cap",
      severity: overridable ? "warning" : "blocker",
      label: `Exceeds ${policy.maxDaysPerPause}d Cap`,
      detail: overridable
        ? `Requested ${item.days}d exceeds ${policy.maxDaysPerPause}d policy. Clamp to ${policy.maxDaysPerPause}d or use audited ${PAUSE_CATEGORY_META[item.category].label} override.`
        : `Requested ${item.days}d exceeds ${policy.maxDaysPerPause}d vacation limit. Clamp duration or reject.`,
      overridable,
    });
  }

  if (
    item.status === "pending" &&
    (priorPausesUsed >= policy.maxPausesPerYear ||
      priorPausedDaysUsed + item.days > policy.maxCumulativeDaysPerYear)
  ) {
    guardrails.push({
      code: "quota-exhausted",
      severity: "warning",
      label: "Annual Quota Warning",
      detail: `Prior usage: ${priorPausesUsed}/${policy.maxPausesPerYear} pauses (${priorPausedDaysUsed}/${policy.maxCumulativeDaysPerYear}d).`,
      overridable: true,
    });
  }

  const slaHoursElapsed = Math.max(0, (nowMs - Date.parse(item.createdAt)) / 3_600_000);
  if (item.status === "pending" && slaHoursElapsed > policy.slaDecisionHours) {
    guardrails.push({
      code: "sla-overdue",
      severity: "warning",
      label: `SLA Overdue (${Math.round(slaHoursElapsed)}h)`,
      detail: `Pending longer than the ${policy.slaDecisionHours}h operator decision SLA.`,
    });
  }

  return guardrails;
}

export function buildEnrichedPauseRows(
  records: readonly PauseRecordInput[],
  accounts: readonly AccountLike[],
  positions: readonly PositionLike[],
  policy: AccountPausePolicy = DEFAULT_PAUSE_POLICY,
  overrides: Record<string, PauseOverrideRecord> = {},
  nowMs = Date.now(),
): EnrichedPauseRow[] {
  const accountById = new Map(accounts.map((a) => [a.id, a]));
  const openPosByAcct = new Map<string, { count: number; pnl: number }>();
  for (const p of positions) {
    const cur = openPosByAcct.get(p.accountId) ?? { count: 0, pnl: 0 };
    cur.count += 1;
    cur.pnl += p.pnl;
    openPosByAcct.set(p.accountId, cur);
  }

  // Track approved pause quota usage per account
  const approvedCountByAcct = new Map<string, number>();
  const approvedDaysByAcct = new Map<string, number>();
  for (const rec of records) {
    const ov = overrides[rec.id];
    const st = ov?.status ?? rec.status;
    if (st === "approved") {
      approvedCountByAcct.set(rec.accountId, (approvedCountByAcct.get(rec.accountId) ?? 0) + 1);
      approvedDaysByAcct.set(
        rec.accountId,
        (approvedDaysByAcct.get(rec.accountId) ?? 0) + (ov?.approvedDays ?? rec.approvedDays ?? rec.days),
      );
    }
  }

  return records
    .map((rec): EnrichedPauseRow => {
      const ov = overrides[rec.id];
      const acct = accountById.get(rec.accountId);
      const rawStatus = ov?.status ?? rec.status;
      const category: PauseCategory = rec.category ?? "vacation";
      const until = ov?.until ?? rec.until;
      const resumedAt = ov?.resumedAt ?? rec.resumedAt ?? null;
      const extendedDays = ov?.extendedDays ?? rec.extendedDays ?? 0;
      const approvedDays =
        ov?.approvedDays ?? rec.approvedDays ?? (rawStatus === "approved" ? rec.days : null);
      const reason = ov?.reason ?? rec.reason ?? null;
      const decidedAt = ov?.decidedAt ?? rec.decidedAt ?? null;

      const openStats = openPosByAcct.get(rec.accountId) ?? { count: 0, pnl: 0 };
      const remainingHours = Math.round((Date.parse(until) - nowMs) / 3_600_000);
      const slaHoursElapsed = Math.max(0, Math.round((nowMs - Date.parse(rec.createdAt)) / 3_600_000));

      let effectiveStatus: PauseEffectiveStatus = "pending";
      if (rawStatus === "rejected") {
        effectiveStatus = "rejected";
      } else if (rawStatus === "approved") {
        if (resumedAt) {
          effectiveStatus = "resumed";
        } else if (remainingHours <= 0) {
          effectiveStatus = "expired_awaiting_resume";
        } else if (remainingHours <= 24) {
          effectiveStatus = "expiring_soon";
        } else {
          effectiveStatus = "active_paused";
        }
      }

      const priorPausesUsed =
        (approvedCountByAcct.get(rec.accountId) ?? 0) - (rawStatus === "approved" ? 1 : 0);
      const priorPausedDaysUsed =
        (approvedDaysByAcct.get(rec.accountId) ?? 0) -
        (rawStatus === "approved" ? (approvedDays ?? rec.days) : 0);

      const guardrails = evaluatePauseGuardrails(
        {
          days: rec.days,
          category,
          status: rawStatus,
          createdAt: rec.createdAt,
        },
        acct,
        openStats.count,
        Math.max(0, priorPausesUsed),
        Math.max(0, priorPausedDaysUsed),
        policy,
        nowMs,
      );

      const hardBlockers = guardrails.filter((g) => g.severity === "blocker" && !g.overridable);
      const capBlocker = guardrails.some((g) => g.code === "exceeds-duration-cap");
      const canApproveDirectly = rawStatus === "pending" && guardrails.every((g) => g.severity !== "blocker");
      const canApproveWithOverride =
        rawStatus === "pending" &&
        hardBlockers.length === 0 &&
        (!capBlocker || PAUSE_CATEGORY_META[category].overrideEligible);

      const seedEvent: PauseAuditEvent = {
        id: `${rec.id}-evt-init`,
        at: rec.createdAt,
        actor: rec.source === "operator-intake" ? "Operations Desk" : "Trader Portal",
        action: "pause.requested",
        detail: `Requested ${rec.days}d ${PAUSE_CATEGORY_META[category].label} pause${rec.ticketRef ? ` (${rec.ticketRef})` : ""}.`,
      };

      const auditEvents = [...(ov?.auditEvents ?? []), ...(rec.auditEvents ?? []), seedEvent];

      return {
        id: rec.id,
        accountId: rec.accountId,
        accountLogin: rec.accountLogin ?? acct?.login ?? rec.accountId,
        accountName: rec.accountName ?? (acct ? `${acct.platform} ${acct.phase}` : rec.traderName),
        traderId: acct?.traderId ?? rec.accountId,
        traderName: rec.traderName,
        platform: acct?.platform ?? "MT5",
        phase: acct?.phase ?? "phase-1",
        accountStatus: acct?.status ?? "active",
        balance: acct?.balance ?? 0,
        equity: acct?.equity ?? 0,
        category,
        ticketRef: rec.ticketRef ?? null,
        requestedDays: rec.days,
        approvedDays,
        extendedDays,
        until,
        createdAt: rec.createdAt,
        decidedAt,
        resumedAt,
        reason,
        overrideCapUsed: Boolean(ov?.overrideCapUsed ?? rec.overrideCapUsed),
        overrideReason: ov?.overrideReason ?? rec.overrideReason ?? null,
        source: rec.source ?? "trader-portal",
        rawStatus,
        effectiveStatus,
        remainingHours,
        slaHoursElapsed,
        slaOverdue: rawStatus === "pending" && slaHoursElapsed > policy.slaDecisionHours,
        openPositionCount: openStats.count,
        floatingPnlUsd: Number(openStats.pnl.toFixed(2)),
        priorPausesUsed: Math.max(0, priorPausesUsed),
        priorPausedDaysUsed: Math.max(0, priorPausedDaysUsed),
        guardrails,
        canApproveDirectly,
        canApproveWithOverride,
        auditEvents,
      };
    })
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export interface PauseDeskMetrics {
  total: number;
  pending: number;
  activePaused: number;
  expiringSoon: number;
  expiredAwaitingResume: number;
  resumed: number;
  rejected: number;
  guardrailBlocked: number;
  slaOverdue: number;
  totalActiveFrozenCapitalUsd: number;
}

export function computePauseDeskMetrics(rows: readonly EnrichedPauseRow[]): PauseDeskMetrics {
  let pending = 0;
  let activePaused = 0;
  let expiringSoon = 0;
  let expiredAwaitingResume = 0;
  let resumed = 0;
  let rejected = 0;
  let guardrailBlocked = 0;
  let slaOverdue = 0;
  let totalActiveFrozenCapitalUsd = 0;

  for (const r of rows) {
    if (r.effectiveStatus === "pending") {
      pending += 1;
      if (r.guardrails.some((g) => g.severity === "blocker")) guardrailBlocked += 1;
      if (r.slaOverdue) slaOverdue += 1;
    } else if (r.effectiveStatus === "active_paused") {
      activePaused += 1;
      totalActiveFrozenCapitalUsd += r.balance;
    } else if (r.effectiveStatus === "expiring_soon") {
      activePaused += 1;
      expiringSoon += 1;
      totalActiveFrozenCapitalUsd += r.balance;
    } else if (r.effectiveStatus === "expired_awaiting_resume") {
      expiredAwaitingResume += 1;
      totalActiveFrozenCapitalUsd += r.balance;
    } else if (r.effectiveStatus === "resumed") {
      resumed += 1;
    } else if (r.effectiveStatus === "rejected") {
      rejected += 1;
    }
  }

  return {
    total: rows.length,
    pending,
    activePaused,
    expiringSoon,
    expiredAwaitingResume,
    resumed,
    rejected,
    guardrailBlocked,
    slaOverdue,
    totalActiveFrozenCapitalUsd,
  };
}

export type PauseQueueTab =
  | "all"
  | "pending"
  | "active"
  | "blocked"
  | "resumed"
  | "rejected";

export type PauseSortKey = "urgency" | "newest" | "remaining-asc" | "balance-desc";

export interface PauseFilterState {
  tab: PauseQueueTab;
  phase: "all" | "phase-1" | "phase-2" | "funded";
  category: "all" | PauseCategory;
  query: string;
  sortBy: PauseSortKey;
}

export function filterAndSortPauseRows(
  rows: readonly EnrichedPauseRow[],
  filter: PauseFilterState,
): EnrichedPauseRow[] {
  const q = filter.query.trim().toLowerCase();

  const filtered = rows.filter((r) => {
    if (filter.tab === "pending" && r.effectiveStatus !== "pending") return false;
    if (
      filter.tab === "active" &&
      r.effectiveStatus !== "active_paused" &&
      r.effectiveStatus !== "expiring_soon" &&
      r.effectiveStatus !== "expired_awaiting_resume"
    ) {
      return false;
    }
    if (
      filter.tab === "blocked" &&
      !(r.effectiveStatus === "pending" && r.guardrails.some((g) => g.severity === "blocker"))
    ) {
      return false;
    }
    if (filter.tab === "resumed" && r.effectiveStatus !== "resumed") return false;
    if (filter.tab === "rejected" && r.effectiveStatus !== "rejected") return false;

    if (filter.phase !== "all" && r.phase !== filter.phase) return false;
    if (filter.category !== "all" && r.category !== filter.category) return false;

    if (q) {
      const hay = [
        r.traderName,
        r.accountLogin,
        r.accountId,
        r.ticketRef ?? "",
        PAUSE_CATEGORY_META[r.category].label,
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }

    return true;
  });

  const urgencyRank = (r: EnrichedPauseRow): number => {
    if (r.effectiveStatus === "expired_awaiting_resume") return 5;
    if (r.effectiveStatus === "pending" && r.slaOverdue) return 4;
    if (r.effectiveStatus === "pending") return 3;
    if (r.effectiveStatus === "expiring_soon") return 2;
    if (r.effectiveStatus === "active_paused") return 1;
    return 0;
  };

  return [...filtered].sort((a, b) => {
    if (filter.sortBy === "newest") return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    if (filter.sortBy === "remaining-asc") return a.remainingHours - b.remainingHours;
    if (filter.sortBy === "balance-desc") return b.balance - a.balance;
    const diff = urgencyRank(b) - urgencyRank(a);
    if (diff !== 0) return diff;
    return Date.parse(b.createdAt) - Date.parse(a.createdAt);
  });
}

/* -------------------------------------------------------------------------- */
/* Strict Input Validators                                                    */
/* -------------------------------------------------------------------------- */

export function validatePauseCreationInput(input: {
  accountId: string;
  days: number;
  category: PauseCategory;
  note: string;
}): string | null {
  if (!input.accountId.trim()) return "Select a trading account.";
  if (!Number.isFinite(input.days) || input.days < 1 || input.days > 30) {
    return "Enter a pause duration between 1 and 30 days.";
  }
  if (!PAUSE_CATEGORY_META[input.category]) return "Select a valid pause category.";
  return null;
}

export function validatePauseApprovalInput(input: {
  row: EnrichedPauseRow;
  approvedDays: number;
  policy: AccountPausePolicy;
  allowCapOverride: boolean;
  overrideReason: string;
}): string | null {
  if (input.row.openPositionCount > 0 && input.policy.requireFlatPositions) {
    return `Account has ${input.row.openPositionCount} open position(s) — must be flat before approval.`;
  }
  if (input.row.accountStatus === "breached" || input.row.accountStatus === "blocked") {
    return `Account is ${input.row.accountStatus} and cannot be paused.`;
  }
  if (!Number.isFinite(input.approvedDays) || input.approvedDays < 1 || input.approvedDays > 30) {
    return "Approved duration must be between 1 and 30 days.";
  }
  if (input.approvedDays > input.policy.maxDaysPerPause) {
    if (!PAUSE_CATEGORY_META[input.row.category].overrideEligible) {
      return `Cannot exceed ${input.policy.maxDaysPerPause}d for ${PAUSE_CATEGORY_META[input.row.category].label}. Clamp duration to ≤${input.policy.maxDaysPerPause} days.`;
    }
    if (!input.allowCapOverride) {
      return `Confirm the ${PAUSE_CATEGORY_META[input.row.category].label} policy override checkbox to approve >${input.policy.maxDaysPerPause} days.`;
    }
    if (input.overrideReason.trim().length < 5) {
      return "Provide an audit rationale for exceeding the firm pause cap (min 5 chars).";
    }
  }
  return null;
}

export function validatePauseExtensionInput(input: {
  extraDays: number;
  reason: string;
}): string | null {
  if (!Number.isFinite(input.extraDays) || input.extraDays < 1 || input.extraDays > 14) {
    return "Extension must be between 1 and 14 days.";
  }
  if (input.reason.trim().length < 5) {
    return "Provide a rationale for extending this pause (min 5 chars).";
  }
  return null;
}

export function validatePauseRejectionInput(reason: string): string | null {
  if (reason.trim().length < 5) {
    return "Provide a rejection reason (at least 5 characters).";
  }
  return null;
}
