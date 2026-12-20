/**
 * Pure sidebar pending-badge & Pending Tasks count calculator (zero React/DOM).
 *
 * Keeps the sidebar's live queue badges (`pending-tasks`, `evaluation-queue`,
 * `payouts-pending`, `kyc-reviews`, `risk-cases`, `breaches`, `support-tickets`)
 * 100% consistent with the active firm/tenant, operator permissions, and what
 * each queue page displays.
 */

export interface PendingQueueCountInput {
  pendingEvaluations: number;
  openBreaches: number;
  phase1Passed: number;
  phase2Passed: number;
  kycReviews: number;
  pendingWithdrawals: number;
  affiliatePayouts: number;
  purchaseCount: number;
  provisioningCount: number;
  escalationCount: number;
  methodCount: number;
  pauseCount: number;
  criticalRiskCases: number;
  openSupportTickets: number;
}

export interface PendingQueueDescriptor {
  id: string;
  viewId: string;
  count: number;
}

/**
 * Returns the exact list of Pending Tasks Hub queues with their live counts.
 * Both `PendingTasksPage` and the live sidebar badge synchronizer derive
 * `pending-tasks` from this single list so the sidebar count and hub total
 * can never disagree.
 */
export function buildPendingTaskQueueCounts(
  input: PendingQueueCountInput,
): PendingQueueDescriptor[] {
  return [
    { id: "evaluation-queue", viewId: "evaluation-queue", count: input.pendingEvaluations },
    { id: "open-breaches", viewId: "breaches", count: input.openBreaches },
    { id: "phase-1", viewId: "challenges-passed", count: input.phase1Passed },
    { id: "phase-2", viewId: "challenges-passed", count: input.phase2Passed },
    { id: "kyc-reviews", viewId: "kyc-reviews", count: input.kycReviews },
    { id: "pending-withdrawals", viewId: "payouts-pending", count: input.pendingWithdrawals },
    { id: "affiliate-payouts", viewId: "affiliates-commissions", count: input.affiliatePayouts },
    { id: "pending-purchases", viewId: "purchase-queue", count: input.purchaseCount },
    { id: "provisioning-queues", viewId: "provisioning-queue", count: input.provisioningCount },
    { id: "payout-escalations", viewId: "payout-detail", count: input.escalationCount },
    { id: "method-changes", viewId: "payout-methods-review", count: input.methodCount },
    { id: "account-pauses", viewId: "account-pauses", count: input.pauseCount },
  ];
}

/**
 * Computes the exact live badge map for the Prop Firm Admin sidebar,
 * strictly scoped to the active tenant and the operator's permitted queues.
 */
export function computeSidebarBadgeMap(
  input: PendingQueueCountInput,
  canAccessView: (viewId: string) => boolean,
): Record<string, number> {
  const queues = buildPendingTaskQueueCounts(input);
  const totalPendingTasks = queues.reduce(
    (sum, q) => sum + (canAccessView(q.viewId) ? Math.max(0, q.count) : 0),
    0,
  );

  return {
    // Clear legacy overview keys so badges only sit on actionable queue rows
    kyc: 0,
    risk: 0,
    support: 0,
    // Actionable queue badges (tenant-scoped & permission-scoped)
    "pending-tasks": totalPendingTasks,
    "evaluation-queue": canAccessView("evaluation-queue") ? input.pendingEvaluations : 0,
    "payouts-pending": canAccessView("payouts-pending") ? input.pendingWithdrawals : 0,
    "kyc-reviews": canAccessView("kyc-reviews") ? input.kycReviews : 0,
    "risk-cases": canAccessView("risk-cases") ? input.criticalRiskCases : 0,
    breaches: canAccessView("breaches") ? input.openBreaches : 0,
    "support-tickets": canAccessView("support-tickets") ? input.openSupportTickets : 0,
  };
}
