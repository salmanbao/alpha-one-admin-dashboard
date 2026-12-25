"use client";

import { updateTenant, readTenants } from "@/lib/platform/tenant-store";
import { updateTenantRiskProfile } from "@/lib/platform/tenant-risk-store";
import { recordAudit, type ApprovalRequest } from "@/lib/platform/console-store";
import type { TenantContext } from "@/lib/platform/types";
import type { AppliedOutcome } from "@/lib/platform/approval-apply";

/**
 * applyTenantApproval handles the staged mutation payloads that the
 * approval bridge applies when a second operator approves a `tenant.*`
 * request. Each case receives the `request` (which carries the payload
 * and/or before/after diff state) and applies the exact mutation,
 * recording a matching audit entry so state, audit trail and toast all
 * tell the same story.
 */
export function applyTenantApproval(request: ApprovalRequest): AppliedOutcome | void {
  const payload = (request.payload ?? {}) as Record<string, unknown>;
  const afterState = (request.afterState ?? {}) as Record<string, unknown>;
  const { actionKey, actionLabel, detail } = request;
  const approverName = request.approver?.name ?? "Two-operator approval";

  // Handle fleet-wide bulk suspend before requiring a single tenantId.
  if (actionKey === "tenant.bulk_suspend") {
    const rawIds = Array.isArray(payload.tenantIds) ? payload.tenantIds : [];
    const tenantIds = rawIds.filter((v): v is string => typeof v === "string" && v.length > 0);
    if (tenantIds.length === 0) return;

    const tenants = readTenants();
    const now = new Date().toISOString();
    const reason =
      typeof payload.reason === "string"
        ? payload.reason
        : detail ?? "Bulk suspended via two-operator approval";
    let applied = 0;

    for (const id of tenantIds) {
      const target = tenants.find((t) => t.id === id);
      if (!target || target.status === "suspended" || target.status === "terminated") continue;
      updateTenant(id, {
        status: "suspended",
        suspendedAt: now,
        suspensionReason: reason,
        statusHistory: [
          ...(target.statusHistory ?? []),
          { status: "suspended", at: now, by: approverName, reason },
        ],
      });
      recordAudit({
        actor: approverName,
        action: "tenant.suspended",
        target: id,
        tenantId: id,
        severity: "warning",
        detail: `Bulk-suspended ${target.name} after two-operator approval. Reason: ${reason}`,
      });
      applied += 1;
    }

    if (applied === 0) return;
    return {
      title: `Suspended ${applied} tenant${applied === 1 ? "" : "s"}`,
      description: `${actionLabel} — executed after two-operator approval.`,
    };
  }

  const suffixTenantId = actionKey.startsWith("tenant.offboard.")
    ? actionKey.slice("tenant.offboard.".length)
    : undefined;
  const resolvedTenantId =
    request.tenantId ||
    (typeof payload.tenantId === "string" ? payload.tenantId : undefined) ||
    suffixTenantId;

  if (!resolvedTenantId) return;

  const tenants = readTenants();
  const tenant = tenants.find((t) => t.id === resolvedTenantId);
  if (!tenant) return;

  // Handle both exact `tenant.offboard` and scoped `tenant.offboard.<tenantId>`
  if (actionKey === "tenant.offboard" || actionKey.startsWith("tenant.offboard.")) {
    const retention =
      typeof payload.retention === "string" ? payload.retention : "preserve";
    const gracePeriodDays =
      typeof payload.gracePeriodDays === "number" ? payload.gracePeriodDays : 30;
    const scheduledFor =
      typeof payload.scheduledFor === "string"
        ? payload.scheduledFor
        : new Date(Date.now() + gracePeriodDays * 86_400_000).toISOString();
    const reason =
      typeof payload.reason === "string"
        ? payload.reason
        : detail ?? "Approved offboarding workflow";

    const offboardStatus: TenantContext["status"] =
      retention === "purge" && actionKey === "tenant.offboard"
        ? "terminated"
        : "offboarding";

    updateTenant(resolvedTenantId, {
      status: offboardStatus,
      purgeScheduledFor: retention === "purge" ? scheduledFor : tenant.purgeScheduledFor,
      statusHistory: [
        ...(tenant.statusHistory ?? []),
        {
          status: offboardStatus,
          at: new Date().toISOString(),
          by: approverName,
          reason,
        },
      ],
    });
    recordAudit({
      actor: approverName,
      action: "tenant.offboarding_approved",
      target: resolvedTenantId,
      tenantId: resolvedTenantId,
      severity: "critical",
      detail: `Offboarding applied for ${tenant.name} (status=${offboardStatus}, retention=${retention}, grace=${gracePeriodDays}d)`,
    });
    return {
      title: offboardStatus === "offboarding" ? "Tenant offboarding active" : "Tenant terminated",
      description: `${actionLabel} — retention=${retention}, scheduled ${scheduledFor.slice(0, 10)}`,
    };
  }

  switch (actionKey) {
    case "tenant.purge": {
      const retentionDays =
        typeof payload.retentionDays === "number" ? payload.retentionDays : 30;
      const reason =
        typeof payload.reason === "string"
          ? payload.reason
          : detail?.split("· reason:").pop()?.trim() || "Purge scheduled";

      updateTenant(resolvedTenantId, {
        purgeScheduledFor: new Date(
          Date.now() + retentionDays * 24 * 60 * 60 * 1000,
        ).toISOString(),
        statusHistory: [
          ...(tenant.statusHistory ?? []),
          { status: tenant.status, at: new Date().toISOString(), by: approverName, reason },
        ],
      });
      recordAudit({
        actor: approverName,
        action: "tenant.purge_scheduled",
        target: resolvedTenantId,
        tenantId: resolvedTenantId,
        severity: "critical",
        detail: `Purge scheduled for ${tenant.name} in ${retentionDays} days after two-operator approval. Reason: ${reason}.`,
      });
      return {
        title: "Purge scheduled",
        description: `${actionLabel} — purge scheduled in ${retentionDays} days`,
      };
    }

    case "tenant.restore": {
      const fromStatus =
        (payload.fromStatus as TenantContext["status"] | undefined) ?? "active";

      updateTenant(resolvedTenantId, {
        status: fromStatus,
        purgeScheduledFor: undefined,
        statusHistory: [
          ...(tenant.statusHistory ?? []),
          { status: fromStatus, at: new Date().toISOString(), by: approverName, reason: "Restore from purge window" },
        ],
      });
      return {
        title: "Tenant restored",
        description: `${actionLabel} — restored from purge window`,
      };
    }

    case "tenant.suspend": {
      const targetStatus =
        (payload.targetStatus as TenantContext["status"] | undefined) ??
        (afterState.status as TenantContext["status"] | undefined) ??
        "suspended";

      updateTenant(resolvedTenantId, {
        status: targetStatus,
        suspendedAt: new Date().toISOString(),
        suspensionReason: detail ?? "Suspended via two-operator approval",
        statusHistory: [
          ...(tenant.statusHistory ?? []),
          { status: targetStatus, at: new Date().toISOString(), by: approverName, reason: detail ?? "Suspended via two-operator approval" },
        ],
      });
      return {
        title: "Tenant suspended",
        description: `${actionLabel}`,
      };
    }

    case "tenant.terminate": {
      const targetStatus =
        (payload.targetStatus as TenantContext["status"] | undefined) ??
        (afterState.status as TenantContext["status"] | undefined) ??
        "terminated";

      updateTenant(resolvedTenantId, {
        status: targetStatus,
        terminatedAt: new Date().toISOString(),
        statusHistory: [
          ...(tenant.statusHistory ?? []),
          { status: targetStatus, at: new Date().toISOString(), by: approverName, reason: detail ?? "Terminated via two-operator approval" },
        ],
      });
      return {
        title: "Tenant terminated",
        description: `${actionLabel}`,
      };
    }

    case "tenant.reactivate": {
      updateTenant(resolvedTenantId, {
        status: "active",
        suspendedAt: undefined,
        suspensionReason: undefined,
        terminatedAt: undefined,
        purgeScheduledFor: undefined,
        statusHistory: [
          ...(tenant.statusHistory ?? []),
          { status: "active", at: new Date().toISOString(), by: approverName, reason: detail ?? "Reactivated via two-operator approval" },
        ],
      });
      return {
        title: "Tenant reactivated",
        description: `${actionLabel}`,
      };
    }

    case "tenant.contract_override": {
      const validPlans = new Set<TenantContext["plan"]>(["starter", "growth", "scale", "enterprise"]);
      const candidatePlan = (payload.plan ?? afterState.plan) as TenantContext["plan"] | undefined;
      const nextPlan = candidatePlan && validPlans.has(candidatePlan) ? candidatePlan : tenant.plan;
      const rawPrice =
        payload.priceOverride ??
        payload.monthlyPriceOverrideUsd ??
        afterState.priceOverride ??
        afterState.monthlyPriceOverrideUsd;
      const nextPriceOverride =
        typeof rawPrice === "number" && Number.isFinite(rawPrice) ? rawPrice : tenant.priceOverride;
      const rawDiscount = payload.discountPct ?? afterState.discountPct;
      const nextDiscountPct =
        typeof rawDiscount === "number" && Number.isFinite(rawDiscount) ? rawDiscount : tenant.discountPct;

      const patch: Partial<TenantContext> = {
        plan: nextPlan,
        priceOverride: nextPriceOverride,
        discountPct: nextDiscountPct,
        contract: {
          ...tenant.contract,
          startedAt: tenant.contract?.startedAt ?? new Date().toISOString().slice(0, 10),
          term:
            typeof payload.term === "string"
              ? payload.term
              : tenant.contract?.term ?? "12 months (Custom MSA)",
        },
      };

      updateTenant(resolvedTenantId, patch);
      recordAudit({
        actor: approverName,
        action: "tenant.contract_override_applied",
        target: resolvedTenantId,
        tenantId: resolvedTenantId,
        severity: "warning",
        detail: `Applied contract override for ${tenant.name}: plan=${nextPlan}, priceOverride=${nextPriceOverride ?? "catalog"}, discount=${nextDiscountPct ?? 0}%`,
      });
      return {
        title: "Contract override applied",
        description: `${tenant.name} updated to ${nextPlan.toUpperCase()} (${nextPriceOverride ? `$${nextPriceOverride.toLocaleString()}/mo` : "catalog rate"}, ${nextDiscountPct ?? 0}% discount).`,
      };
    }

    default:
      return;
  }
}

/**
 * Handles approved `control.*` escalation requests (such as `control.custom_escalation`)
 * so two-operator escalations execute cleanly and record an audit trail instead of
 * terminating as `unappliable`.
 */
export function applyControlApproval(request: ApprovalRequest): AppliedOutcome {
  const approverName = request.approver?.name ?? "Two-operator approval";
  recordAudit({
    actor: approverName,
    action: "console.control_escalation_executed",
    target: request.actionKey,
    tenantId: request.tenantId,
    severity: "critical",
    detail: `Executed approved control escalation "${request.actionLabel}" (${request.actionKey})${request.detail ? ` — ${request.detail}` : ""}`,
  });
  return {
    title: "Control escalation executed",
    description: `${request.actionLabel} approved by ${approverName} and logged to Platform Audit.`,
  };
}

/**
 * Handles approved `risk.*` maker-checker actions (halt/resume evaluations).
 */
export function applyRiskApproval(request: ApprovalRequest): AppliedOutcome | void {
  const payload = (request.payload ?? {}) as Record<string, unknown>;
  const approverName = request.approver?.name ?? "Two-operator approval";
  const tenantId =
    request.tenantId || (typeof payload.tenantId === "string" ? payload.tenantId : undefined);
  if (!tenantId) return;
  const tenant = readTenants().find((t) => t.id === tenantId);
  if (!tenant) return;

  if (request.actionKey === "risk.evaluations_halted") {
    const features = tenant.enabledFeatures.includes("evaluations.halted")
      ? tenant.enabledFeatures
      : [...tenant.enabledFeatures, "evaluations.halted"];
    updateTenant(tenantId, { enabledFeatures: features });
    updateTenantRiskProfile(tenantId, { status: "Frozen" }, approverName);
    recordAudit({
      actor: approverName,
      action: "risk.evaluations_halted",
      target: tenant.name,
      tenantId,
      severity: "critical",
      detail: `Halted new evaluations for ${tenant.name} after two-operator approval.${request.detail ? ` ${request.detail}` : ""}`,
    });
    return {
      title: "New evaluations halted",
      description: `${tenant.name} is now Frozen and blocked from issuing new challenges.`,
    };
  }

  if (request.actionKey === "risk.evaluations_resumed") {
    const features = tenant.enabledFeatures.filter((f) => f !== "evaluations.halted");
    updateTenant(tenantId, { enabledFeatures: features });
    updateTenantRiskProfile(tenantId, { status: "Normal" }, approverName);
    recordAudit({
      actor: approverName,
      action: "risk.evaluations_resumed",
      target: tenant.name,
      tenantId,
      severity: "info",
      detail: `Resumed new evaluations for ${tenant.name} after two-operator approval.`,
    });
    return {
      title: "New evaluations resumed",
      description: `${tenant.name} restored to Active evaluation intake.`,
    };
  }
}
