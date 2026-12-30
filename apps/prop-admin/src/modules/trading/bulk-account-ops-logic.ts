/**
 * Pure Domain Logic for the Bulk Account Operations Studio
 * (`?view=bulk-account-operations`).
 *
 * Zero React, DOM, or runtime store imports — directly testable via `bun test`.
 *
 * Encodes institutional prop-firm batch account operations:
 * - 11 real operations across Access, Risk, Commercial/Lifecycle, and Broker
 * - Live candidate enrichment (effective status, phase, balance, open positions)
 * - Cohort filtering & CSV/newline login paste parser
 * - Pre-flight Dry-Run & Blast Radius engine (skips ineligible accounts, warns
 *   on open positions / funded exposure, calculates total USD delta, triggers
 *   typed confirmation on destructive/funded/large batches)
 * - CSV outcome report builder
 */

import type { Position, TradingAccount } from "@/lib/platform/mock-data";
import type { AccountOverrideState } from "@/lib/account-interventions-store";

export type BulkOperationId =
  | "block"
  | "unblock"
  | "close_only"
  | "extend_days"
  | "balance_adjust"
  | "group_swap"
  | "leverage_swap"
  | "dd_reset"
  | "reset"
  | "rotate_passwords"
  | "sync_bridge";

export type BulkOperationCategory =
  | "access"
  | "risk"
  | "commercial"
  | "broker";

export interface BulkOperationDefinition {
  id: BulkOperationId;
  label: string;
  shortLabel: string;
  category: BulkOperationCategory;
  riskLevel: "low" | "medium" | "high" | "critical";
  reversible: boolean;
  requiresTypedConfirm: boolean;
  description: string;
}

export const BULK_CATEGORY_LABELS: Record<BulkOperationCategory, string> = {
  access: "Access & Locks",
  risk: "Risk & Execution",
  commercial: "Commercial & Lifecycle",
  broker: "Broker & Credentials",
};

export const BULK_OPERATIONS: readonly BulkOperationDefinition[] = [
  {
    id: "block",
    label: "Block / Disable Accounts",
    shortLabel: "Block",
    category: "access",
    riskLevel: "high",
    reversible: true,
    requiresTypedConfirm: true,
    description: "Immediately revoke trading access across selected accounts. Reversible via rollback.",
  },
  {
    id: "unblock",
    label: "Unblock / Re-enable Accounts",
    shortLabel: "Unblock",
    category: "access",
    riskLevel: "medium",
    reversible: true,
    requiresTypedConfirm: false,
    description: "Restore trading access for blocked or disabled accounts.",
  },
  {
    id: "close_only",
    label: "Set / Lift Close-Only Mode",
    shortLabel: "Close-Only",
    category: "risk",
    riskLevel: "high",
    reversible: true,
    requiresTypedConfirm: false,
    description: "Block new entries while permitting exits (or restore two-way trading).",
  },
  {
    id: "dd_reset",
    label: "Reset Daily DD / High-Water Mark",
    shortLabel: "DD Reset",
    category: "risk",
    riskLevel: "medium",
    reversible: false,
    requiresTypedConfirm: false,
    description: "Clear intraday drawdown watermark after verified bridge/feed incidents.",
  },
  {
    id: "leverage_swap",
    label: "Change Account Leverage",
    shortLabel: "Leverage",
    category: "risk",
    riskLevel: "medium",
    reversible: false,
    requiresTypedConfirm: false,
    description: "Apply a new leverage ratio (1:10 to 1:200) across the cohort.",
  },
  {
    id: "extend_days",
    label: "Extend Evaluation Deadline",
    shortLabel: "Extend Days",
    category: "commercial",
    riskLevel: "low",
    reversible: false,
    requiresTypedConfirm: false,
    description: "Grant compensation or maintenance extension days to selected challenges.",
  },
  {
    id: "balance_adjust",
    label: "Balance Credit / Debit Adjustment",
    shortLabel: "Balance Adj",
    category: "commercial",
    riskLevel: "high",
    reversible: true,
    requiresTypedConfirm: true,
    description: "Apply a fixed USD adjustment (slippage refund, fee rebate, or correction). Reversible.",
  },
  {
    id: "reset",
    label: "Reset Evaluation Accounts",
    shortLabel: "Reset",
    category: "commercial",
    riskLevel: "critical",
    reversible: false,
    requiresTypedConfirm: true,
    description: "Restore accounts to Phase 1 active state and clear progress delta. Irreversible.",
  },
  {
    id: "rotate_passwords",
    label: "Rotate Master Passwords",
    shortLabel: "Rotate PWs",
    category: "broker",
    riskLevel: "high",
    reversible: false,
    requiresTypedConfirm: true,
    description: "Generate unique 14-char passwords, optionally kill active terminal sessions, and issue one-time links.",
  },
  {
    id: "group_swap",
    label: "Swap Broker Manager Group",
    shortLabel: "Group Swap",
    category: "broker",
    riskLevel: "medium",
    reversible: false,
    requiresTypedConfirm: false,
    description: "Migrate accounts onto a target MT5/DXTrade manager group.",
  },
  {
    id: "sync_bridge",
    label: "Force Bridge Reconciliation",
    shortLabel: "Bridge Sync",
    category: "broker",
    riskLevel: "low",
    reversible: false,
    requiresTypedConfirm: false,
    description: "Re-sync balances, equity, and open positions from the broker bridge.",
  },
];

export function getBulkOperationDef(id: BulkOperationId): BulkOperationDefinition {
  return (
    BULK_OPERATIONS.find((o) => o.id === id) ?? BULK_OPERATIONS[0]!
  );
}

export interface BulkOperationParams {
  reason: string;
  schedule: "immediate" | "maintenance_window";
  notifyTraders: boolean;
  extendDays: number;
  balanceDeltaUsd: number;
  targetServerGroup: string;
  targetLeverage: number;
  revokeSessionsOnRotate: boolean;
  forceIncludeOpenPositions: boolean;
  closeOnlyTarget: boolean;
}

export interface AccountStateLite {
  status?: string;
}

export interface BulkCandidateAccount {
  id: string;
  login: string;
  traderId: string;
  traderName: string;
  platform: TradingAccount["platform"];
  phase: TradingAccount["phase"];
  effectivePhase: string;
  effectiveStatus: string;
  balance: number;
  effectiveBalance: number;
  effectiveEquity: number;
  leverage: string;
  openPositionsCount: number;
  openLotsTotal: number;
  closeOnlyActive: boolean;
}

export interface PreflightAccountVerdict {
  accountId: string;
  login: string;
  traderName: string;
  phase: string;
  effectiveStatus: string;
  equity: number;
  openPositionsCount: number;
  eligibility: "eligible" | "warning" | "skipped";
  note: string;
}

export interface BulkDryRunSummary {
  totalSelected: number;
  eligibleCount: number;
  warningCount: number;
  skippedCount: number;
  executableCount: number;
  fundedCount: number;
  openPositionsAffected: number;
  totalEquityImpactedUsd: number;
  totalFinancialDeltaUsd: number;
  requiresTypedConfirm: boolean;
  expectedConfirmPhrase: string;
  verdicts: PreflightAccountVerdict[];
}

export interface BulkRunItemOutcome {
  accountId: string;
  login: string;
  traderName: string;
  outcome: "succeeded" | "skipped" | "failed";
  detail: string;
}

export interface BulkOperationRunRecord {
  id: string;
  tenantId: string;
  opId: BulkOperationId;
  opLabel: string;
  executedAt: string;
  actor: string;
  reason: string;
  schedule: "immediate" | "maintenance_window";
  notifyTraders: boolean;
  reversible: boolean;
  rolledBackAt: string | null;
  totalTargeted: number;
  succeededCount: number;
  skippedCount: number;
  failedCount: number;
  status: "completed" | "partial" | "scheduled" | "rolled_back";
  paramsSnapshot: {
    extendDays?: number;
    balanceDeltaUsd?: number;
    targetServerGroup?: string;
    targetLeverage?: number;
    closeOnlyTarget?: boolean;
  };
  items: BulkRunItemOutcome[];
}

export function buildBulkCandidateAccounts(
  accounts: TradingAccount[],
  positions: Position[],
  overridesById: Record<string, AccountOverrideState | undefined>,
  accountStatesById: Record<string, AccountStateLite | undefined>,
): BulkCandidateAccount[] {
  const posByAccount = new Map<string, { count: number; lots: number }>();
  for (const p of positions) {
    const prev = posByAccount.get(p.accountId) ?? { count: 0, lots: 0 };
    posByAccount.set(p.accountId, {
      count: prev.count + 1,
      lots: prev.lots + p.volume,
    });
  }

  return accounts.map((acc) => {
    const ov = overridesById[acc.id];
    const st = accountStatesById[acc.id];
    const pos = posByAccount.get(acc.id) ?? { count: 0, lots: 0 };

    const basePhase =
      acc.phase === "phase-1"
        ? "Phase 1"
        : acc.phase === "phase-2"
          ? "Phase 2"
          : "Funded";
    const effectivePhase = ov?.phaseOverride ?? basePhase;
    const effectiveStatus = ov?.statusOverride ?? st?.status ?? acc.status;
    const delta = ov?.balanceDeltaUsd ?? 0;

    return {
      id: acc.id,
      login: acc.login,
      traderId: acc.traderId,
      traderName: acc.traderName,
      platform: acc.platform,
      phase: acc.phase,
      effectivePhase,
      effectiveStatus,
      balance: acc.balance,
      effectiveBalance: Number((acc.balance + delta).toFixed(2)),
      effectiveEquity: Number((acc.equity + delta).toFixed(2)),
      leverage: ov?.leverageOverride ? `1:${ov.leverageOverride}` : acc.leverage,
      openPositionsCount: pos.count,
      openLotsTotal: Math.round(pos.lots * 100) / 100,
      closeOnlyActive: ov?.closeOnlyOverride === true,
    };
  });
}

export function filterBulkCandidates(
  candidates: BulkCandidateAccount[],
  filters: {
    search: string;
    platform: "all" | "MT5" | "MT4" | "DXTrade";
    phase: "all" | "phase-1" | "phase-2" | "funded";
    status: "all" | "active" | "blocked" | "passed" | "breached" | "pending";
  },
): BulkCandidateAccount[] {
  const q = filters.search.trim().toLowerCase();
  return candidates.filter((c) => {
    if (filters.platform !== "all" && c.platform !== filters.platform) return false;
    if (filters.phase !== "all" && c.phase !== filters.phase) return false;
    if (filters.status !== "all") {
      if (filters.status === "blocked") {
        if (c.effectiveStatus !== "blocked" && c.effectiveStatus !== "disabled") {
          return false;
        }
      } else if (c.effectiveStatus !== filters.status) {
        return false;
      }
    }
    if (q) {
      return `${c.login} ${c.traderName} ${c.id} ${c.platform} ${c.effectivePhase}`
        .toLowerCase()
        .includes(q);
    }
    return true;
  });
}

export function parseBulkLoginPaste(
  rawText: string,
  candidates: BulkCandidateAccount[],
): { matchedIds: string[]; unmatchedTokens: string[] } {
  const tokens = rawText
    .split(/[\s,;]+/)
    .map((t) => t.trim().replace(/^#/, ""))
    .filter(Boolean);

  const uniqueTokens = Array.from(new Set(tokens));
  const byLogin = new Map<string, string>();
  const byId = new Map<string, string>();
  for (const c of candidates) {
    byLogin.set(c.login.toLowerCase(), c.id);
    byId.set(c.id.toLowerCase(), c.id);
  }

  const matched = new Set<string>();
  const unmatchedTokens: string[] = [];
  for (const tok of uniqueTokens) {
    const key = tok.toLowerCase();
    const hit = byLogin.get(key) ?? byId.get(key);
    if (hit) matched.add(hit);
    else unmatchedTokens.push(tok);
  }
  return { matchedIds: Array.from(matched), unmatchedTokens };
}

export function validateBulkOperationParams(
  opId: BulkOperationId,
  params: BulkOperationParams,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (params.reason.trim().length < 5) {
    errors.push("Provide a mandatory audit reason (minimum 5 characters).");
  }
  if (opId === "extend_days") {
    if (
      !Number.isFinite(params.extendDays) ||
      params.extendDays < 1 ||
      params.extendDays > 180
    ) {
      errors.push("Extension days must be between 1 and 180.");
    }
  }
  if (opId === "balance_adjust") {
    if (!Number.isFinite(params.balanceDeltaUsd) || params.balanceDeltaUsd === 0) {
      errors.push("Balance adjustment amount must be a non-zero number.");
    }
  }
  if (opId === "group_swap") {
    if (params.targetServerGroup.trim().length < 2) {
      errors.push("Target broker manager group is required.");
    }
  }
  if (opId === "leverage_swap") {
    if (
      !Number.isFinite(params.targetLeverage) ||
      params.targetLeverage < 1 ||
      params.targetLeverage > 500
    ) {
      errors.push("Target leverage must be between 1 and 500.");
    }
  }
  return { valid: errors.length === 0, errors };
}

export function evaluateBulkDryRun(
  opId: BulkOperationId,
  selected: BulkCandidateAccount[],
  params: BulkOperationParams,
): BulkDryRunSummary {
  const def = getBulkOperationDef(opId);
  const verdicts: PreflightAccountVerdict[] = [];

  let eligibleCount = 0;
  let warningCount = 0;
  let skippedCount = 0;
  let fundedCount = 0;
  let openPositionsAffected = 0;
  let totalEquityImpactedUsd = 0;

  for (const acc of selected) {
    const isBlocked =
      acc.effectiveStatus === "blocked" || acc.effectiveStatus === "disabled";
    const isFunded = acc.effectivePhase === "Funded" || acc.phase === "funded";

    let eligibility: PreflightAccountVerdict["eligibility"] = "eligible";
    let note = "Ready to execute.";

    if (opId === "block") {
      if (isBlocked) {
        eligibility = "skipped";
        note = "Already blocked or disabled.";
      } else if (acc.openPositionsCount > 0) {
        eligibility = "warning";
        note = `Has ${acc.openPositionsCount} open position(s) — verify exposure.`;
      } else if (isFunded) {
        eligibility = "warning";
        note = "Funded live-payout account.";
      }
    } else if (opId === "unblock") {
      if (!isBlocked) {
        eligibility = "skipped";
        note = `Account is ${acc.effectiveStatus} (not blocked).`;
      } else {
        note = "Trading access will be restored.";
      }
    } else if (opId === "close_only") {
      if (acc.closeOnlyActive === params.closeOnlyTarget) {
        eligibility = "skipped";
        note = params.closeOnlyTarget
          ? "Already in Close-Only mode."
          : "Close-Only mode is not active.";
      } else if (params.closeOnlyTarget && isFunded) {
        eligibility = "warning";
        note = "Funded account restricted to exits only.";
      }
    } else if (opId === "reset") {
      if (acc.openPositionsCount > 0 && !params.forceIncludeOpenPositions) {
        eligibility = "skipped";
        note = `Skipped: ${acc.openPositionsCount} open position(s) (enable override to force).`;
      } else if (isFunded) {
        eligibility = "warning";
        note = "Irreversible reset on a Funded account.";
      } else if (acc.openPositionsCount > 0) {
        eligibility = "warning";
        note = `Force-resetting with ${acc.openPositionsCount} open position(s).`;
      }
    } else if (opId === "balance_adjust") {
      if (params.balanceDeltaUsd < 0) {
        eligibility = "warning";
        note = `Debit of $${Math.abs(params.balanceDeltaUsd).toLocaleString()}.`;
      } else if (Math.abs(params.balanceDeltaUsd) >= 5_000) {
        eligibility = "warning";
        note = "High-value adjustment (≥$5,000).";
      }
    } else if (opId === "group_swap" || opId === "leverage_swap") {
      if (acc.openPositionsCount > 0) {
        eligibility = "warning";
        note = `${acc.openPositionsCount} open position(s) — margin recalc will occur.`;
      }
    } else if (opId === "rotate_passwords") {
      if (params.revokeSessionsOnRotate) {
        eligibility = "warning";
        note = "Password rotated & active terminal sessions revoked.";
      }
    }

    if (eligibility === "eligible") eligibleCount += 1;
    else if (eligibility === "warning") warningCount += 1;
    else skippedCount += 1;

    if (eligibility !== "skipped") {
      if (isFunded) fundedCount += 1;
      openPositionsAffected += acc.openPositionsCount;
      totalEquityImpactedUsd += acc.effectiveEquity;
    }

    verdicts.push({
      accountId: acc.id,
      login: acc.login,
      traderName: acc.traderName,
      phase: acc.effectivePhase,
      effectiveStatus: acc.effectiveStatus,
      equity: acc.effectiveEquity,
      openPositionsCount: acc.openPositionsCount,
      eligibility,
      note,
    });
  }

  const executableCount = eligibleCount + warningCount;
  const totalFinancialDeltaUsd =
    opId === "balance_adjust"
      ? Number((executableCount * params.balanceDeltaUsd).toFixed(2))
      : 0;

  const requiresTypedConfirm =
    def.requiresTypedConfirm || fundedCount > 0 || executableCount >= 10;
  const expectedConfirmPhrase = `EXECUTE ${executableCount}`;

  return {
    totalSelected: selected.length,
    eligibleCount,
    warningCount,
    skippedCount,
    executableCount,
    fundedCount,
    openPositionsAffected,
    totalEquityImpactedUsd: Math.round(totalEquityImpactedUsd),
    totalFinancialDeltaUsd,
    requiresTypedConfirm,
    expectedConfirmPhrase,
    verdicts,
  };
}

export interface BulkRunCsvRow {
  runId: string;
  operation: string;
  executedAt: string;
  actor: string;
  accountId: string;
  login: string;
  traderName: string;
  outcome: string;
  detail: string;
  reason: string;
}

export function buildBulkRunCsvRows(run: BulkOperationRunRecord): BulkRunCsvRow[] {
  return run.items.map((item) => ({
    runId: run.id,
    operation: run.opLabel,
    executedAt: run.executedAt,
    actor: run.actor,
    accountId: item.accountId,
    login: item.login,
    traderName: item.traderName,
    outcome: item.outcome,
    detail: item.detail,
    reason: run.reason,
  }));
}
