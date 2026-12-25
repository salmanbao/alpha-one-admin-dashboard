"use client";

/**
 * Treasury & Billing Approval Bridge handlers (`plans.*`, `dunning.*`, `vamp.*`,
 * `vendor_ap.*`, `payout.*`).
 */

import type { ApprovalRequest } from "@/lib/platform/console-store";
import type { AppliedOutcome } from "@/lib/platform/approval-apply";
import { updatePlan, type Plan } from "@/lib/platform/plan-catalog-store";
import { updateTenant } from "@/lib/platform/tenant-store";
import { suspendTenant, escalateDunning } from "@/lib/platform/dunning-store";
import {
  adjustTenantRollingReserve,
  toggleVampCardThrottle,
  updateVendorPayableStatus,
} from "@/lib/platform/enterprise-fleet-store";
import {
  approvePayout,
  rejectPayout,
  releaseComplianceHoldWithEvidence,
  runPayoutOperation,
  type PayoutOperationAction,
} from "@/lib/platform/payout-store";

export function applyPlansApproval(request: ApprovalRequest): AppliedOutcome | void {
  const payload = (request.payload ?? {}) as Record<string, unknown>;
  const actor = request.approver?.name ?? "Two-operator approval";
  if (request.actionKey === "plans.price_update" && payload.plan) {
    const plan = payload.plan as Plan;
    updatePlan(plan, actor);
    return {
      title: "Plan updated",
      description: `${plan.name} ($${plan.priceMonthly}/mo) updated after peer approval.`,
    };
  }
  if (request.actionKey === "plans.transition_apply") {
    const tenantId = typeof payload.tenantId === "string" ? payload.tenantId : request.tenantId;
    const planId = typeof payload.targetPlanId === "string" ? payload.targetPlanId : undefined;
    const enabledModules = Array.isArray(payload.enabledModules) ? (payload.enabledModules as string[]) : undefined;
    if (!tenantId || !planId) return;
    updateTenant(tenantId, {
      plan: planId as "starter" | "growth" | "scale" | "enterprise",
      scheduledPlan: undefined,
      ...(enabledModules ? { enabledModules } : {}),
    });
    return {
      title: "Plan transition applied",
      description: `Tenant ${tenantId} migrated to ${planId.toUpperCase()} after peer approval.`,
    };
  }
}

export function applyDunningApproval(request: ApprovalRequest): AppliedOutcome | void {
  const payload = (request.payload ?? {}) as Record<string, unknown>;
  const actor = request.approver?.name ?? "Two-operator approval";
  const recordId = typeof payload.recordId === "string" ? payload.recordId : undefined;
  const reason = typeof payload.reason === "string" ? payload.reason : request.detail ?? "Approved via maker-checker";
  if (!recordId) return;
  if (request.actionKey === "dunning.suspend") {
    const res = suspendTenant(recordId, reason, actor);
    return { title: res.title, description: res.description };
  }
  if (request.actionKey === "dunning.escalate") {
    const res = escalateDunning(recordId, actor);
    return { title: res.title, description: res.description };
  }
}

export function applyVampApproval(request: ApprovalRequest): AppliedOutcome | void {
  const payload = (request.payload ?? {}) as Record<string, unknown>;
  const actor = request.approver?.name ?? "Two-operator approval";
  const vampId = typeof payload.vampId === "string" ? payload.vampId : undefined;
  if (!vampId) return;
  if (request.actionKey === "vamp.card_throttle") {
    toggleVampCardThrottle(vampId, actor);
    return { title: "Card rail throttle updated", description: request.actionLabel };
  }
  if (request.actionKey === "vamp.reserve_adjust") {
    const deltaUsd = typeof payload.deltaUsd === "number" ? payload.deltaUsd : 0;
    const ratePct = typeof payload.ratePct === "number" ? payload.ratePct : 10;
    const actual = adjustTenantRollingReserve(vampId, deltaUsd, ratePct, actor);
    return {
      title: "Rolling reserve adjusted",
      description: `${actual >= 0 ? "Held" : "Released"} $${Math.abs(actual).toLocaleString()} after peer approval.`,
    };
  }
}

export function applyVendorApApproval(request: ApprovalRequest): AppliedOutcome | void {
  const payload = (request.payload ?? {}) as Record<string, unknown>;
  const actor = request.approver?.name ?? "Two-operator approval";
  const apId = typeof payload.apId === "string" ? payload.apId : undefined;
  const nextStatus = payload.status === "paid" ? "paid" : "approved";
  if (!apId) return;
  updateVendorPayableStatus(apId, nextStatus, actor);
  return {
    title: nextStatus === "paid" ? "Vendor AP paid" : "Vendor AP approved",
    description: `${request.actionLabel} executed by ${actor}.`,
  };
}

export function applyPayoutApproval(request: ApprovalRequest): AppliedOutcome | void {
  const payload = (request.payload ?? {}) as Record<string, unknown>;
  const actor = request.approver?.name ?? "Two-operator approval";
  const payoutId = typeof payload.payoutId === "string" ? payload.payoutId : undefined;
  const reason = typeof payload.reason === "string" ? payload.reason : request.detail ?? "Approved via maker-checker";
  if (!payoutId) return;
  if (request.actionKey === "payout.approve") {
    const res = approvePayout(payoutId, actor, reason);
    if (res.ok) return { title: "Payout approved", description: `${res.payout?.reference ?? payoutId} approved.` };
  } else if (request.actionKey === "payout.reject") {
    const res = rejectPayout(payoutId, actor, reason);
    if (res.ok) return { title: "Payout rejected", description: `${res.payout?.reference ?? payoutId} rejected.` };
  } else if (request.actionKey === "payout.compliance_release") {
    const res = releaseComplianceHoldWithEvidence(payoutId, actor, reason);
    if (res.ok) return { title: "Compliance hold released", description: `${res.payout?.reference ?? payoutId} returned to queue.` };
  } else if (typeof payload.action === "string") {
    const res = runPayoutOperation(payload.action as PayoutOperationAction, payoutId, actor, reason);
    if (res.ok) return { title: "Payout updated", description: `${res.payout?.reference ?? payoutId} updated.` };
  }
}
