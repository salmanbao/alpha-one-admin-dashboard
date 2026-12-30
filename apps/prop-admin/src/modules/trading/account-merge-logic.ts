/**
 * Pure Account Merge & Split Policy, Risk & Governance Engine
 *
 * Zero React, DOM, or store imports so unit tests run cleanly under `bun test`
 * and `node:test`. Type-only import from `@pfaas/platform-core` erases at runtime.
 */

import type { MergeCandidateAccount } from "@pfaas/platform-core";

export type ProfitSplitMergeRule = "min" | "weighted" | "max";
export type TradingPlatformName =
  | "MT5"
  | "cTrader"
  | "TradeLocker"
  | "DXTrade"
  | "Match-Trader";

export interface MergeSplitPolicyConfig {
  maxAllocationCapUsd: number;
  minSplitTrancheUsd: number;
  requireZeroDrawdown: boolean;
  requireNoPendingOrders: boolean;
  requireSettledPayouts: boolean;
  resetPayoutClockOnMerge: boolean;
  profitSplitRule: ProfitSplitMergeRule;
  dualControlThresholdUsd: number;
  dailyLossPct: number;
  maxDrawdownPct: number;
}

export interface SourceAccountTelemetry {
  currentEquityUsd: number;
  pendingOrdersCount: number;
  unsettledProfitUsd: number;
  pendingPayoutCount: number;
  platform: TradingPlatformName;
  profitSplitPct: number;
  kycVerified: boolean;
  hasActiveRiskFlag: boolean;
}

export interface MergeCheckItem {
  code: string;
  label: string;
  passed: boolean;
  severity: "blocker" | "warning" | "pass";
  detail: string;
}

export interface CombinedAccountPreview {
  combinedCapitalUsd: number;
  combinedEquityUsd: number;
  netUnsettledProfitUsd: number;
  dailyLossLimitUsd: number;
  maxDrawdownLimitUsd: number;
  resultingProfitSplitPct: number;
  payoutClockBehavior: string;
  platforms: string[];
  crossPlatformRequired: boolean;
}

export interface DeepMergeAuditResult {
  eligible: boolean;
  blockers: MergeCheckItem[];
  warnings: MergeCheckItem[];
  checks: MergeCheckItem[];
  preview: CombinedAccountPreview;
  requiresDualControl: boolean;
}

export interface AccountSplitRequest {
  id: string;
  traderId: string;
  traderName: string;
  traderEmail: string;
  sourceAccountId: string;
  programName: string;
  platform: TradingPlatformName;
  sourceBalanceUsd: number;
  currentEquityUsd: number;
  openPositionCount: number;
  pendingOrdersCount: number;
  targetTranchesUsd: number[];
  requestedAt: string;
  status: "pending" | "split" | "rejected";
  provisionedAccountIds?: string[];
  decisionNote?: string;
  decidedBy?: string;
  secondApprover?: string;
}

export function createDefaultMergeSplitPolicy(): MergeSplitPolicyConfig {
  return {
    maxAllocationCapUsd: 400_000,
    minSplitTrancheUsd: 25_000,
    requireZeroDrawdown: true,
    requireNoPendingOrders: true,
    requireSettledPayouts: true,
    resetPayoutClockOnMerge: true,
    profitSplitRule: "min",
    dualControlThresholdUsd: 200_000,
    dailyLossPct: 5,
    maxDrawdownPct: 10,
  };
}

export function validateMergeSplitPolicy(policy: MergeSplitPolicyConfig): string | null {
  if (
    !Number.isFinite(policy.maxAllocationCapUsd) ||
    policy.maxAllocationCapUsd < 50_000 ||
    policy.maxAllocationCapUsd > 2_000_000
  ) {
    return "Max allocation cap must be between $50,000 and $2,000,000.";
  }
  if (
    !Number.isFinite(policy.minSplitTrancheUsd) ||
    policy.minSplitTrancheUsd < 5_000 ||
    policy.minSplitTrancheUsd > 200_000
  ) {
    return "Minimum split tranche must be between $5,000 and $200,000.";
  }
  if (
    !Number.isFinite(policy.dualControlThresholdUsd) ||
    policy.dualControlThresholdUsd < 25_000
  ) {
    return "Dual-control approval threshold must be at least $25,000.";
  }
  if (
    !Number.isFinite(policy.dailyLossPct) ||
    policy.dailyLossPct < 1 ||
    policy.dailyLossPct > 15
  ) {
    return "Daily loss percentage must be between 1% and 15%.";
  }
  if (
    !Number.isFinite(policy.maxDrawdownPct) ||
    policy.maxDrawdownPct < 2 ||
    policy.maxDrawdownPct > 25 ||
    policy.maxDrawdownPct <= policy.dailyLossPct
  ) {
    return "Max drawdown percentage must be between 2% and 25% and greater than daily loss %.";
  }
  return null;
}

export function evaluateDeepAccountMerge(input: {
  sources: readonly MergeCandidateAccount[];
  telemetryByAccountId: Record<string, SourceAccountTelemetry>;
  policy: MergeSplitPolicyConfig;
  requestCapUsd?: number;
  targetBridgeStatus?: "online" | "degraded" | "offline";
}): DeepMergeAuditResult {
  const { sources, telemetryByAccountId, policy } = input;
  const effectiveCap = Math.min(
    policy.maxAllocationCapUsd,
    input.requestCapUsd ?? policy.maxAllocationCapUsd,
  );
  const checks: MergeCheckItem[] = [];

  const add = (item: MergeCheckItem) => checks.push(item);

  // 1. At least 2 active funded accounts
  const nonFunded = sources.filter((s) => s.phase !== "funded" || s.status !== "active");
  add({
    code: "funded_active",
    label: "Active Funded Accounts",
    passed: sources.length >= 2 && nonFunded.length === 0,
    severity: sources.length >= 2 && nonFunded.length === 0 ? "pass" : "blocker",
    detail:
      sources.length < 2
        ? "Select at least 2 funded accounts to merge."
        : nonFunded.length > 0
        ? `Ineligible account(s): ${nonFunded.map((a) => a.id).join(", ")}.`
        : `${sources.length} active funded accounts verified.`,
  });

  // 2. Flat open positions
  const withOpenPos = sources.filter((s) => s.openPositionCount > 0);
  add({
    code: "flat_positions",
    label: "Flat Open Positions",
    passed: withOpenPos.length === 0,
    severity: withOpenPos.length === 0 ? "pass" : "blocker",
    detail:
      withOpenPos.length > 0
        ? `Open positions detected on ${withOpenPos.map((a) => `${a.id} (${a.openPositionCount})`).join(", ")}.`
        : "Zero open positions across all source logins.",
  });

  const getTelemetry = (src: MergeCandidateAccount): SourceAccountTelemetry =>
    telemetryByAccountId[src.id] ?? {
      currentEquityUsd: src.startingBalance,
      pendingOrdersCount: 0,
      unsettledProfitUsd: 0,
      pendingPayoutCount: 0,
      platform: "MT5",
      profitSplitPct: 80,
      kycVerified: true,
      hasActiveRiskFlag: false,
    };

  // 3. Pending limit/stop orders
  const withPendingOrders = sources.filter((s) => getTelemetry(s).pendingOrdersCount > 0);
  if (policy.requireNoPendingOrders) {
    add({
      code: "pending_orders",
      label: "Pending Limit/Stop Orders",
      passed: withPendingOrders.length === 0,
      severity: withPendingOrders.length === 0 ? "pass" : "blocker",
      detail:
        withPendingOrders.length > 0
          ? `Cancel pending orders on ${withPendingOrders.map((a) => `${a.id} (${getTelemetry(a).pendingOrdersCount})`).join(", ")}.`
          : "No pending limit/stop orders on source logins.",
    });
  }

  // 4. Same program family
  const programs = new Set(sources.map((s) => s.programName));
  add({
    code: "same_program",
    label: "Program Family Match",
    passed: programs.size <= 1,
    severity: programs.size <= 1 ? "pass" : "blocker",
    detail:
      programs.size > 1
        ? `Mismatched programs: ${[...programs].join(" vs ")}.`
        : `All sources share ${[...programs][0] ?? "same program"}.`,
  });

  // 5. Combined allocation cap
  const combinedCapitalUsd = sources.reduce((sum, s) => sum + s.startingBalance, 0);
  add({
    code: "allocation_cap",
    label: "Aggregate Allocation Cap",
    passed: combinedCapitalUsd <= effectiveCap,
    severity: combinedCapitalUsd <= effectiveCap ? "pass" : "blocker",
    detail:
      combinedCapitalUsd > effectiveCap
        ? `$${combinedCapitalUsd.toLocaleString()} exceeds max allocation cap ($${effectiveCap.toLocaleString()}).`
        : `$${combinedCapitalUsd.toLocaleString()} within $${effectiveCap.toLocaleString()} cap.`,
  });

  // 6. Zero underwater drawdown
  const underwater = sources.filter(
    (s) => getTelemetry(s).currentEquityUsd < s.startingBalance,
  );
  if (policy.requireZeroDrawdown) {
    add({
      code: "zero_drawdown",
      label: "Zero Underwater Drawdown",
      passed: underwater.length === 0,
      severity: underwater.length === 0 ? "pass" : "blocker",
      detail:
        underwater.length > 0
          ? `Underwater equity on ${underwater.map((a) => `${a.id} ($${getTelemetry(a).currentEquityUsd.toLocaleString()} < $${a.startingBalance.toLocaleString()})`).join(", ")}.`
          : "All source logins at or above starting balance.",
    });
  }

  // 7. Pending payouts & unsettled profit
  const pendingPayouts = sources.filter((s) => getTelemetry(s).pendingPayoutCount > 0);
  const netUnsettledProfitUsd = sources.reduce(
    (sum, s) => sum + Math.max(0, getTelemetry(s).unsettledProfitUsd),
    0,
  );
  if (policy.requireSettledPayouts) {
    add({
      code: "settled_payouts",
      label: "Pending Payout Lock",
      passed: pendingPayouts.length === 0,
      severity: pendingPayouts.length === 0 ? "pass" : "blocker",
      detail:
        pendingPayouts.length > 0
          ? `Active payout request on ${pendingPayouts.map((a) => a.id).join(", ")} must settle or cancel first.`
          : "No pending payout requests blocking merge.",
    });
  }
  if (netUnsettledProfitUsd > 0) {
    add({
      code: "unsettled_profit",
      label: "Unsettled Profit Carryover",
      passed: true,
      severity: "warning",
      detail: `$${netUnsettledProfitUsd.toLocaleString()} unsettled profit should be withdrawn or explicitly forfeited/carried before archive.`,
    });
  }

  // 8. KYC & risk flags
  const complianceIssues = sources.filter((s) => {
    const t = getTelemetry(s);
    return !t.kycVerified || t.hasActiveRiskFlag;
  });
  add({
    code: "kyc_and_risk",
    label: "KYC & Risk Clearance",
    passed: complianceIssues.length === 0,
    severity: complianceIssues.length === 0 ? "pass" : "blocker",
    detail:
      complianceIssues.length > 0
        ? `Compliance/risk hold on ${complianceIssues.map((a) => a.id).join(", ")}.`
        : "KYC verified and no active risk flags.",
  });

  // 9. Platform consistency
  const platforms = [...new Set(sources.map((s) => getTelemetry(s).platform))];
  const crossPlatformRequired = platforms.length > 1;
  if (crossPlatformRequired) {
    add({
      code: "cross_platform",
      label: "Platform Consistency",
      passed: true,
      severity: "warning",
      detail: `Cross-platform merge (${platforms.join(" + ")}) requires bridge re-provisioning on target server.`,
    });
  }

  // 10. Target bridge server health
  if (input.targetBridgeStatus === "offline") {
    add({
      code: "bridge_health",
      label: "Target Bridge Server",
      passed: false,
      severity: "blocker",
      detail: "Selected target bridge server is offline.",
    });
  } else if (input.targetBridgeStatus === "degraded") {
    add({
      code: "bridge_health",
      label: "Target Bridge Server",
      passed: true,
      severity: "warning",
      detail: "Selected target bridge server is degraded; provisioning latency may spike.",
    });
  }

  const combinedEquityUsd = sources.reduce(
    (sum, s) => sum + getTelemetry(s).currentEquityUsd,
    0,
  );
  const splits = sources.map((s) => getTelemetry(s).profitSplitPct);
  let resultingProfitSplitPct = 80;
  if (splits.length > 0) {
    if (policy.profitSplitRule === "min") {
      resultingProfitSplitPct = Math.min(...splits);
    } else if (policy.profitSplitRule === "max") {
      resultingProfitSplitPct = Math.max(...splits);
    } else {
      const denom = combinedCapitalUsd || 1;
      const weighted = sources.reduce(
        (sum, s) => sum + s.startingBalance * getTelemetry(s).profitSplitPct,
        0,
      );
      resultingProfitSplitPct = Math.round(weighted / denom);
    }
  }

  const blockers = checks.filter((c) => c.severity === "blocker");
  const warnings = checks.filter((c) => c.severity === "warning");

  return {
    eligible: blockers.length === 0,
    blockers,
    warnings,
    checks,
    requiresDualControl: combinedCapitalUsd >= policy.dualControlThresholdUsd,
    preview: {
      combinedCapitalUsd,
      combinedEquityUsd,
      netUnsettledProfitUsd,
      dailyLossLimitUsd: Math.round((combinedCapitalUsd * policy.dailyLossPct) / 100),
      maxDrawdownLimitUsd: Math.round((combinedCapitalUsd * policy.maxDrawdownPct) / 100),
      resultingProfitSplitPct,
      payoutClockBehavior: policy.resetPayoutClockOnMerge
        ? "Reset to Day 0 (new 14-day cycle)"
        : "Preserve earliest source payout date",
      platforms,
      crossPlatformRequired,
    },
  };
}

export function evaluateAccountSplit(
  req: AccountSplitRequest,
  policy: MergeSplitPolicyConfig,
  targetBridgeStatus?: "online" | "degraded" | "offline",
): {
  eligible: boolean;
  blockers: string[];
  warnings: string[];
  requiresDualControl: boolean;
  trancheDailyLossUsd: number[];
  trancheMaxDdUsd: number[];
} {
  const blockers: string[] = [];
  const warnings: string[] = [];

  if (req.targetTranchesUsd.length < 2 || req.targetTranchesUsd.length > 4) {
    blockers.push("Split must produce between 2 and 4 funded accounts.");
  }

  const tooSmall = req.targetTranchesUsd.filter((t) => t < policy.minSplitTrancheUsd);
  if (tooSmall.length > 0) {
    blockers.push(
      `Every split tranche must be at least $${policy.minSplitTrancheUsd.toLocaleString()}.`,
    );
  }

  const sum = req.targetTranchesUsd.reduce((s, t) => s + t, 0);
  if (Math.abs(sum - req.sourceBalanceUsd) > 0.01) {
    blockers.push(
      `Tranche sum ($${sum.toLocaleString()}) must equal source balance ($${req.sourceBalanceUsd.toLocaleString()}).`,
    );
  }

  if (req.openPositionCount > 0) {
    blockers.push(`Close ${req.openPositionCount} open position(s) on ${req.sourceAccountId} before splitting.`);
  }

  if (policy.requireNoPendingOrders && req.pendingOrdersCount > 0) {
    blockers.push(`Cancel ${req.pendingOrdersCount} pending order(s) on ${req.sourceAccountId} before splitting.`);
  }

  if (policy.requireZeroDrawdown && req.currentEquityUsd < req.sourceBalanceUsd) {
    blockers.push(
      `Source equity ($${req.currentEquityUsd.toLocaleString()}) is below starting balance ($${req.sourceBalanceUsd.toLocaleString()}).`,
    );
  }

  if (targetBridgeStatus === "offline") {
    blockers.push("Target bridge server is offline.");
  } else if (targetBridgeStatus === "degraded") {
    warnings.push("Target bridge server is degraded; split provisioning may be delayed.");
  }

  return {
    eligible: blockers.length === 0,
    blockers,
    warnings,
    requiresDualControl: req.sourceBalanceUsd >= policy.dualControlThresholdUsd,
    trancheDailyLossUsd: req.targetTranchesUsd.map((t) =>
      Math.round((t * policy.dailyLossPct) / 100),
    ),
    trancheMaxDdUsd: req.targetTranchesUsd.map((t) =>
      Math.round((t * policy.maxDrawdownPct) / 100),
    ),
  };
}

export function validateMergeOrSplitApproval(input: {
  requestId: string;
  actionType: "MERGE" | "SPLIT";
  requiresDualControl: boolean;
  currentOperator: string;
  secondApprover: string;
  typedPhrase: string;
  targetBridgeId: string;
}): { expectedPhrase: string; valid: boolean; error: string | null } {
  const expectedPhrase = `${input.actionType} ${input.requestId.toUpperCase()}`;

  if (!input.targetBridgeId.trim()) {
    return {
      expectedPhrase,
      valid: false,
      error: "Select a target bridge server before provisioning.",
    };
  }

  if (input.requiresDualControl) {
    const second = input.secondApprover.trim();
    const cur = input.currentOperator.trim();
    if (second.length < 3 || second.toLowerCase() === cur.toLowerCase()) {
      return {
        expectedPhrase,
        valid: false,
        error: "Dual-control requires a distinct second approver (min 3 characters).",
      };
    }
    if (input.typedPhrase.trim().toUpperCase() !== expectedPhrase) {
      return {
        expectedPhrase,
        valid: false,
        error: `Type "${expectedPhrase}" to confirm live provisioning.`,
      };
    }
  }

  return { expectedPhrase, valid: true, error: null };
}

export function validateRejectionReason(reason: string): string | null {
  if (reason.trim().length < 10) {
    return "Enter a clear remediation reason (minimum 10 characters).";
  }
  return null;
}

export function computeMergeSplitMetrics(
  merges: readonly { status: string; sources: readonly MergeCandidateAccount[] }[],
  splits: readonly AccountSplitRequest[],
): {
  pendingMerges: number;
  completedMerges: number;
  pendingSplits: number;
  completedSplits: number;
  pendingCapitalUsd: number;
  totalCompleted: number;
} {
  const pendingMerges = merges.filter((m) => m.status === "pending").length;
  const completedMerges = merges.filter((m) => m.status === "merged").length;
  const pendingSplits = splits.filter((s) => s.status === "pending").length;
  const completedSplits = splits.filter((s) => s.status === "split").length;

  const mergePendingVol = merges
    .filter((m) => m.status === "pending")
    .reduce((sum, m) => sum + m.sources.reduce((a, x) => a + x.startingBalance, 0), 0);
  const splitPendingVol = splits
    .filter((s) => s.status === "pending")
    .reduce((sum, s) => sum + s.sourceBalanceUsd, 0);

  return {
    pendingMerges,
    completedMerges,
    pendingSplits,
    completedSplits,
    pendingCapitalUsd: mergePendingVol + splitPendingVol,
    totalCompleted: completedMerges + completedSplits,
  };
}

export function buildMergeSplitAuditCsvRows(
  merges: readonly {
    id: string;
    traderName: string;
    traderEmail: string;
    status: string;
    sources: readonly MergeCandidateAccount[];
    mergedAccountId?: string;
    decisionNote?: string;
    requestedAt: string;
  }[],
  splits: readonly AccountSplitRequest[],
): Record<string, string | number>[] {
  const rows: Record<string, string | number>[] = [];

  for (const m of merges) {
    rows.push({
      type: "MERGE",
      request_id: m.id,
      trader: m.traderName,
      email: m.traderEmail,
      source_accounts: m.sources.map((s) => s.id).join(" + "),
      target_accounts: m.mergedAccountId ?? "",
      capital_usd: m.sources.reduce((sum, s) => sum + s.startingBalance, 0),
      status: m.status,
      requested_at: m.requestedAt,
      decision_note: m.decisionNote ?? "",
    });
  }

  for (const s of splits) {
    rows.push({
      type: "SPLIT",
      request_id: s.id,
      trader: s.traderName,
      email: s.traderEmail,
      source_accounts: s.sourceAccountId,
      target_accounts: (s.provisionedAccountIds ?? []).join(" + "),
      capital_usd: s.sourceBalanceUsd,
      status: s.status,
      requested_at: s.requestedAt,
      decision_note: s.decisionNote ?? "",
    });
  }

  return rows;
}
